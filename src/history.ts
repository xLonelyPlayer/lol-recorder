import { setTimeout as sleep } from 'node:timers/promises'
import { isRiotTimeline } from './calc/fights.ts'
import { gameIdsOf, isReadable, listRows, newMatchIds, parseNames, riotMatchesOf, type Names, type Row } from './calc/history.ts'
import { hasFrames, iconPathOf, iconsOf, parseThings, type Icon, type Things } from './calc/match.ts'
import { picturesOf, skinPathOf, type SavedProfile } from './calc/profile.ts'
import type { Client } from './io/client.ts'
import type { Riot } from './io/riot.ts'
import type { Store } from './io/store.ts'

export type History = {
  /** Fetches new matches now, and tries for a while until the last finished recording has its result. Never throws. */
  sync(): Promise<void>
  /** The client needs a moment after a game until the match is in its list. */
  syncAfterGame(): Promise<void>
  warnings(): readonly string[]
}

const tries = 10
const betweenTriesMs = 60000
const afterGameMs = 30000
/** The client fetches matches from a server first. That took more than 9 seconds once. */
const serverAnswerMs = 20000
// ponytail: the server for matches of the Americas only. Choose it by platform when an account plays elsewhere.
const riotMatchServer = 'americas'
const keyWarning = 'The Riot API key does not work any more. Put a new one from developer.riotgames.com into config.json to see damage in fights.'
const championFile = 'champion-summary.json'
const queueFile = 'queues.json'
const itemFile = 'items.json'
const spellFile = 'summoner-spells.json'
const runeFile = 'perks.json'

export const iconFile = (kind: Icon['kind'], id: number): string => `${kind}-${id}.png`
/** The client has these two only as JPEG. */
export const profilePictures = ['profile-icon', 'profile-background'] as const
export const profilePictureFile = (kind: typeof profilePictures[number], id: number): string => `${kind}-${id}.jpg`

const readJson = async (store: Store, name: string): Promise<unknown> => JSON.parse((await store.readAsset(name))?.toString() ?? 'null')

export const readNames = async (store: Store): Promise<Names> => parseNames(await readJson(store, championFile), await readJson(store, queueFile))

export const readThings = async (store: Store): Promise<Things> => parseThings(await readJson(store, itemFile), await readJson(store, spellFile), await readJson(store, runeFile))

/** Everything the list of games shows. */
export const readRows = async (store: Store): Promise<readonly Row[]> => {
  const [matches, records, videos, names] = await Promise.all([store.readMatches(), store.readRecords(), store.listVideos(), readNames(store)])
  return listRows(matches, records, names, new Set(videos.map(video => video.id)))
}

/** A running game shows champions and items that no stored match has, so the page asks for their pictures one by one. Null when the client does not have it. */
export const fetchIcon = async (client: Client, store: Store, kind: Icon['kind'], id: number): Promise<Uint8Array | null> => {
  const path = iconPathOf(kind, id, await readThings(store))
  const content = path ? await client.getFile(path) : null
  if (content) await store.saveAsset(iconFile(kind, id), content)
  return content
}

type Deps = { readonly client: Client; readonly riot: Riot; readonly store: Store; readonly wait?: (ms: number) => Promise<unknown>; readonly now?: () => number }

export const createHistory = ({ client, riot, store, wait = sleep, now = Date.now }: Deps): History => {
  let latestRun = 0
  let hasNames = false
  let hasBadKey = false
  /** Games of modes that Riot does not share. Asked once in each run of the app. */
  const refused = new Set<number>()
  /** Riot gets a match some time after the client. */
  const awaited = new Set<number>()

  const saveFromClient = async (path: string, name: string): Promise<boolean> => {
    const content = await client.getFile(path)
    if (content) await store.saveAsset(name, content)
    return content !== null
  }

  const fetchNames = async (): Promise<void> => {
    if (hasNames) return
    const saved = await Promise.all([
      saveFromClient('/lol-game-data/assets/v1/champion-summary.json', championFile),
      saveFromClient('/lol-game-queues/v1/queues', queueFile),
      saveFromClient('/lol-game-data/assets/v1/items.json', itemFile),
      saveFromClient('/lol-game-data/assets/v1/summoner-spells.json', spellFile),
      saveFromClient('/lol-game-data/assets/v1/perks.json', runeFile),
    ])
    hasNames = saved.every(Boolean)
  }

  /** Rank and level change with each game, so they are asked for each time. Null when an answer is missing. */
  const fetchProfile = async (): Promise<SavedProfile | null> => {
    const [summoner, look, ranked, mastery] = await Promise.all([
      '/lol-summoner/v1/current-summoner', '/lol-summoner/v1/current-summoner/summoner-profile', '/lol-ranked/v1/current-ranked-stats', '/lol-champion-mastery/v1/local-player/champion-mastery',
    ].map(path => client.get(path, serverAnswerMs)))
    return summoner && look && ranked && mastery ? { savedAt: now(), summoner, look, ranked, mastery } : null
  }

  const fetchProfilePictures = async (profile: SavedProfile): Promise<void> => {
    const { iconId, backgroundId } = picturesOf(profile)
    const icon = profilePictureFile('profile-icon', iconId)
    if (!await store.readAsset(icon)) await saveFromClient(`/lol-game-data/assets/v1/profile-icons/${iconId}.jpg`, icon)
    if (backgroundId === null) return
    const background = profilePictureFile('profile-background', backgroundId)
    if (await store.readAsset(background)) return
    // The number of a skin starts with that of its champion.
    const path = skinPathOf(await client.get(`/lol-game-data/assets/v1/champions/${Math.floor(backgroundId / 1000)}.json`), backgroundId)
    if (path) await saveFromClient(path, background)
  }

  const fetchIcons = async (profile: SavedProfile | null): Promise<void> => {
    const championIds = [...(await readRows(store)).map(row => row.championId).filter(id => id !== null), ...profile ? picturesOf(profile).championIds : []]
    for (const { kind, id, path } of iconsOf(await store.readMatches(), championIds, await readThings(store))) {
      if (!await store.readAsset(iconFile(kind, id))) await saveFromClient(path, iconFile(kind, id))
    }
  }

  /** One after the other, newest first. A timeline that is not there is asked again at the next sync. */
  const fetchTimelines = async (isCurrent: () => boolean): Promise<void> => {
    const known = await store.listTimelines()
    const missing = [...gameIdsOf(await store.readMatches())].filter(id => !known.has(id)).toSorted((a, b) => b - a)
    for (const id of missing) {
      if (!isCurrent()) return
      const timeline = await client.get(`/lol-match-history/v1/game-timelines/${id}`, serverAnswerMs)
      if (hasFrames(timeline)) await store.saveTimeline(id, timeline)
    }
  }

  const isRefusal = (status: number | undefined): boolean => status === 401 || status === 403

  /** One after the other, newest first. A game that Riot does not have yet is asked again at the next sync. */
  const fetchDamage = async (isCurrent: () => boolean): Promise<void> => {
    const known = await store.listDamage()
    const missing = riotMatchesOf(await store.readMatches()).filter(({ gameId }) => !known.has(gameId) && !refused.has(gameId)).toSorted((a, b) => b.gameId - a.gameId)
    awaited.clear()
    for (const { gameId, platform, matchId } of missing) {
      if (!isCurrent()) return
      const answer = await riot.get(riotMatchServer, `/lol/match/v5/matches/${matchId}/timeline`)
      // Riot refuses games of some modes with the same status as a bad key. A question that needs nothing but the key tells which it is.
      const keyStatus = isRefusal(answer?.status) ? (await riot.get(platform.toLowerCase(), '/lol/status/v4/platform-data'))?.status : undefined
      hasBadKey = isRefusal(keyStatus)
      if (!answer || hasBadKey) return
      if (keyStatus === 200) {
        refused.add(gameId)
        await store.log(`Riot does not share the damage of game ${gameId}`)
      } else if (answer.status === 200 && isRiotTimeline(answer.body)) {
        await store.saveDamage(gameId, answer.body)
      } else {
        awaited.add(gameId)
        if (answer.status === 429) return
      }
    }
  }

  /** What the client or Riot still has to send about a game. Null when everything is stored. */
  const findGap = async (gameId: number): Promise<string | null> => {
    if (!gameIdsOf(await store.readMatches()).has(gameId)) return 'is not in the list'
    if (!(await store.listTimelines()).has(gameId)) return 'has no timeline'
    return awaited.has(gameId) ? 'has no damage' : null
  }

  /** False when the client did not answer. It offers only the 20 newest matches. */
  const fetchMatches = async (): Promise<boolean> => {
    const { puuid } = (await client.get('/lol-summoner/v1/current-summoner') ?? {}) as { readonly puuid?: string }
    const page = await client.get('/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19', serverAnswerMs)
    if (!puuid || !page) return false
    for (const gameId of newMatchIds(page, gameIdsOf(await store.readMatches()))) {
      const stored = { puuid, match: await client.get(`/lol-match-history/v1/games/${gameId}`, serverAnswerMs) }
      if (isReadable(stored)) await store.saveMatch(gameId, stored)
      else await store.log(`Match ${gameId} could not be read`)
    }
    return true
  }

  /** A newer run ends the older one, so a practice game that never appears does not keep asking. */
  const run = async (firstWaitMs: number): Promise<void> => {
    const thisRun = ++latestRun
    try {
      const expectedGameId = (await store.readRecords()).find(record => record.finished)?.gameId ?? null
      let hasAnswer = false
      let gap: string | null = null
      if (firstWaitMs > 0) await wait(firstWaitMs)
      for (let attempt = 1; attempt <= tries && thisRun === latestRun; attempt++) {
        hasAnswer = await fetchMatches()
        if (hasAnswer) {
          await fetchNames()
          const profile = await fetchProfile()
          await fetchIcons(profile)
          // Saved after its pictures, because the page does not ask again for one that was missing. Without a new profile the earlier one stays.
          if (profile) {
            await fetchProfilePictures(profile)
            await store.saveProfile(profile)
          }
          await fetchTimelines(() => thisRun === latestRun)
          await fetchDamage(() => thisRun === latestRun)
          gap = expectedGameId === null ? null : await findGap(expectedGameId)
          if (gap === null) return
        }
        if (attempt < tries) await wait(betweenTriesMs)
      }
      // Only the open client knows results. After a game it needs over a minute, and closing it earlier is normal.
      if (thisRun === latestRun) {
        await store.log(hasAnswer
          ? `Match history: gave up after ${tries} tries, game ${expectedGameId} ${gap}`
          : `Match history: the League client did not answer. New results${expectedGameId === null ? '' : `, such as game ${expectedGameId},`} come when it opens again`)
      }
    } catch (error) {
      await store.log(`Match history failed: ${error instanceof Error ? error.message : error}`).catch(() => undefined)
    }
  }

  return { sync: () => run(0), syncAfterGame: () => run(afterGameMs), warnings: () => hasBadKey ? [keyWarning] : [] }
}
