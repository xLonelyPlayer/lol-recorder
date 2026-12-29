import { setTimeout as sleep } from 'node:timers/promises'
import { gameIdsOf, isReadable, listRows, newMatchIds, parseNames, type Names, type Row } from './calc/history.ts'
import { hasFrames, iconsOf, parseThings, type Icon, type Things } from './calc/match.ts'
import type { Client } from './io/client.ts'
import type { Store } from './io/store.ts'

export type History = {
  /** Fetches new matches now, and tries for a while until the last finished recording has its result. Never throws. */
  sync(): Promise<void>
  /** The client needs a moment after a game until the match is in its list. */
  syncAfterGame(): Promise<void>
}

const tries = 10
const betweenTriesMs = 60000
const afterGameMs = 30000
/** The client fetches matches from a server first. That took more than 9 seconds once. */
const serverAnswerMs = 20000
const championFile = 'champion-summary.json'
const queueFile = 'queues.json'
const itemFile = 'items.json'
const spellFile = 'summoner-spells.json'
const runeFile = 'perks.json'

export const iconFile = (kind: Icon['kind'], id: number): string => `${kind}-${id}.png`

const readJson = async (store: Store, name: string): Promise<unknown> => JSON.parse((await store.readAsset(name))?.toString() ?? 'null')

export const readNames = async (store: Store): Promise<Names> => parseNames(await readJson(store, championFile), await readJson(store, queueFile))

export const readThings = async (store: Store): Promise<Things> => parseThings(await readJson(store, itemFile), await readJson(store, spellFile), await readJson(store, runeFile))

/** Everything the list of games shows. */
export const readRows = async (store: Store): Promise<readonly Row[]> => {
  const [matches, records, videos, names] = await Promise.all([store.readMatches(), store.readRecords(), store.listVideos(), readNames(store)])
  return listRows(matches, records, names, new Set(videos.map(video => video.id)))
}

export const createHistory = ({ client, store, wait = sleep }: { readonly client: Client; readonly store: Store; readonly wait?: (ms: number) => Promise<unknown> }): History => {
  let latestRun = 0
  let hasNames = false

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

  const fetchIcons = async (): Promise<void> => {
    const championIds = (await readRows(store)).map(row => row.championId).filter(id => id !== null)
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

  /** What the client still has to send about a game. Null when everything is stored. */
  const findGap = async (gameId: number): Promise<string | null> => {
    if (!gameIdsOf(await store.readMatches()).has(gameId)) return 'is not in the list'
    return (await store.listTimelines()).has(gameId) ? null : 'has no timeline'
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
          await fetchIcons()
          await fetchTimelines(() => thisRun === latestRun)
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

  return { sync: () => run(0), syncAfterGame: () => run(afterGameMs) }
}
