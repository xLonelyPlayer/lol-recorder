import { setTimeout as sleep } from 'node:timers/promises'
import { gameIdsOf, isReadable, listRows, newMatchIds, parseNames, type Names, type Row } from './calc/history.ts'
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
const championFile = 'champion-summary.json'
const queueFile = 'queues.json'

export const iconFile = (championId: number): string => `champion-${championId}.png`

export const readNames = async (store: Store): Promise<Names> => {
  const readJson = async (name: string): Promise<unknown> => JSON.parse((await store.readAsset(name))?.toString() ?? 'null')
  return parseNames(await readJson(championFile), await readJson(queueFile))
}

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
    ])
    hasNames = saved.every(Boolean)
  }

  const fetchIcons = async (): Promise<void> => {
    const championIds = new Set((await readRows(store)).map(row => row.championId).filter(id => id !== null))
    for (const id of championIds) {
      if (!await store.readAsset(iconFile(id))) await saveFromClient(`/lol-game-data/assets/v1/champion-icons/${id}.png`, iconFile(id))
    }
  }

  /** False when the client did not answer. It offers only the 20 newest matches. */
  const fetchMatches = async (): Promise<boolean> => {
    const { puuid } = (await client.get('/lol-summoner/v1/current-summoner') ?? {}) as { readonly puuid?: string }
    const page = await client.get('/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19')
    if (!puuid || !page) return false
    for (const gameId of newMatchIds(page, gameIdsOf(await store.readMatches()))) {
      const stored = { puuid, match: await client.get(`/lol-match-history/v1/games/${gameId}`) }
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
      if (firstWaitMs > 0) await wait(firstWaitMs)
      for (let attempt = 1; attempt <= tries && thisRun === latestRun; attempt++) {
        hasAnswer = await fetchMatches()
        if (hasAnswer) {
          await fetchNames()
          await fetchIcons()
          if (expectedGameId === null || gameIdsOf(await store.readMatches()).has(expectedGameId)) return
        }
        if (attempt < tries) await wait(betweenTriesMs)
      }
      // Only the open client knows results. After a game it needs over a minute, and closing it earlier is normal.
      if (thisRun === latestRun) {
        await store.log(hasAnswer
          ? `Match history: gave up after ${tries} tries, game ${expectedGameId} is not in the list`
          : `Match history: the League client did not answer. New results${expectedGameId === null ? '' : `, such as game ${expectedGameId},`} come when it opens again`)
      }
    } catch (error) {
      await store.log(`Match history failed: ${error instanceof Error ? error.message : error}`).catch(() => undefined)
    }
  }

  return { sync: () => run(0), syncAfterGame: () => run(afterGameMs) }
}
