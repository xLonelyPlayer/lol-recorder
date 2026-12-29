import { randomBytes } from 'node:crypto'
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { isRecordId, isVideoName } from '../calc/record.ts'
import { withDefaults } from '../calc/settings.ts'
import type { StoredMatch } from '../calc/history.ts'
import { defaults, type Settings } from '../data/defaults.ts'
import type { GameRecord } from '../data/types.ts'

export type StoredVideo = { readonly id: string; readonly file: string; readonly bytes: number }

export type Store = {
  folder(id: string): string
  createRecord(record: GameRecord): Promise<void>
  updateRecord(id: string, change: (record: GameRecord) => GameRecord): Promise<GameRecord>
  readRecords(): Promise<readonly GameRecord[]>
  saveFile(id: string, name: string, content: Uint8Array | string): Promise<void>
  listVideos(): Promise<readonly StoredVideo[]>
  deleteVideo(id: string, file: string): Promise<void>
  freeBytes(): Promise<number>
  readMatches(): Promise<readonly StoredMatch[]>
  saveMatch(gameId: number, stored: StoredMatch): Promise<void>
  /** What each player had at each minute, exactly as the League client sent it. Null when it is not there yet. */
  readTimeline(gameId: number): Promise<unknown | null>
  saveTimeline(gameId: number, timeline: unknown): Promise<void>
  listTimelines(): Promise<ReadonlySet<number>>
  /** Names and pictures from the League client. Null when it is not there yet. */
  readAsset(name: string): Promise<Buffer | null>
  saveAsset(name: string, content: Uint8Array): Promise<void>
  log(message: string): Promise<void>
}

const maxLogBytes = 5e6

const errorCode = (error: unknown): string | undefined => (error as NodeJS.ErrnoException | undefined)?.code

/** Windows refuses to replace a file while another handle reads it. */
const withRetry = async <T>(action: () => Promise<T>, attemptsLeft = 5): Promise<T> => {
  try {
    return await action()
  } catch (error) {
    if (attemptsLeft <= 1 || !['EPERM', 'EBUSY', 'EACCES'].includes(errorCode(error) ?? '')) throw error
    await sleep(50)
    return withRetry(action, attemptsLeft - 1)
  }
}

/** A crash can leave an old file or a new file, never half of one. */
const replaceFile = async (path: string, content: string | Uint8Array): Promise<void> => {
  await writeFile(`${path}.tmp`, content)
  await withRetry(() => rename(`${path}.tmp`, path))
}

const listFolder = async (path: string): Promise<readonly string[]> => {
  try {
    return await readdir(path)
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return []
    throw error
  }
}

export const createStore = (dataDir: string): Store => {
  const gamesDir = join(dataDir, 'games')
  const matchesDir = join(dataDir, 'matches')
  const timelinesDir = join(dataDir, 'timelines')
  const assetsDir = join(dataDir, 'assets')
  const queues = new Map<string, Promise<unknown>>()
  /** A match never changes, so each file is read once. */
  const matchCache = new Map<string, StoredMatch>()

  const folder = (id: string): string => {
    if (!isRecordId(id)) throw new Error(`Not a record ID: ${id}`)
    return join(gamesDir, id)
  }
  const recordFile = (id: string) => join(folder(id), 'game.json')
  const readRecord = async (id: string) => JSON.parse(await readFile(recordFile(id), 'utf8')) as GameRecord

  /** Runs one action after the other for the same game, also when an earlier one failed. */
  const enqueue = <T>(id: string, action: () => Promise<T>): Promise<T> => {
    const next = (queues.get(id) ?? Promise.resolve()).catch(() => undefined).then(action)
    queues.set(id, next)
    return next
  }

  const log = async (message: string): Promise<void> => {
    await mkdir(dataDir, { recursive: true })
    const path = join(dataDir, 'log.txt')
    const size = await stat(path).then(info => info.size, () => 0)
    if (size > maxLogBytes) await withRetry(() => rename(path, `${path}.old`))
    await appendFile(path, `${new Date().toISOString()} ${message}\n`)
  }

  // ponytail: reads every game on each call. Add an index file when the list gets slow.
  const readRecords = async (): Promise<readonly GameRecord[]> => {
    const ids = (await listFolder(gamesDir)).filter(isRecordId).toSorted().toReversed()
    const records = await Promise.all(ids.map(id => readRecord(id).catch(() => null)))
    return records.filter(record => record !== null)
  }

  const listVideos = async (): Promise<readonly StoredVideo[]> => {
    const ids = (await listFolder(gamesDir)).filter(isRecordId).toSorted()
    const perGame = await Promise.all(ids.map(async id => {
      const files = (await listFolder(folder(id))).filter(isVideoName).toSorted()
      return Promise.all(files.map(async file => ({ id, file, bytes: (await stat(join(folder(id), file))).size })))
    }))
    return perGame.flat()
  }

  const readMatch = async (file: string): Promise<StoredMatch | null> => {
    const cached = matchCache.get(file)
    if (cached) return cached
    try {
      const stored = JSON.parse(await readFile(join(matchesDir, file), 'utf8')) as StoredMatch
      matchCache.set(file, stored)
      return stored
    } catch {
      return null
    }
  }

  return {
    folder,
    log,
    readRecords,
    listVideos,
    createRecord: record => enqueue(record.id, async () => {
      await mkdir(folder(record.id), { recursive: true })
      await replaceFile(recordFile(record.id), JSON.stringify(record))
    }),
    updateRecord: (id, change) => enqueue(id, async () => {
      const changed = change(await readRecord(id))
      await replaceFile(recordFile(id), JSON.stringify(changed))
      return changed
    }),
    saveFile: async (id, name, content) => writeFile(join(folder(id), name), content),
    deleteVideo: async (id, file) => {
      if (!isVideoName(file)) throw new Error(`Not a video of this app: ${file}`)
      await rm(join(folder(id), file))
    },
    readMatches: async () => {
      const files = (await listFolder(matchesDir)).filter(file => /^\d+\.json$/.test(file)).toSorted()
      return (await Promise.all(files.map(readMatch))).filter(stored => stored !== null)
    },
    saveMatch: async (gameId, stored) => {
      await mkdir(matchesDir, { recursive: true })
      await replaceFile(join(matchesDir, `${gameId}.json`), JSON.stringify(stored))
    },
    readTimeline: gameId => readFile(join(timelinesDir, `${gameId}.json`), 'utf8').then(JSON.parse).catch(() => null),
    saveTimeline: async (gameId, timeline) => {
      await mkdir(timelinesDir, { recursive: true })
      await replaceFile(join(timelinesDir, `${gameId}.json`), JSON.stringify(timeline))
    },
    listTimelines: async () => new Set((await listFolder(timelinesDir)).filter(file => /^\d+\.json$/.test(file)).map(file => parseInt(file))),
    readAsset: name => readFile(join(assetsDir, name)).catch(error => {
      if (errorCode(error) === 'ENOENT') return null
      throw error
    }),
    saveAsset: async (name, content) => {
      await mkdir(assetsDir, { recursive: true })
      await replaceFile(join(assetsDir, name), content)
    },
    freeBytes: async () => {
      await mkdir(dataDir, { recursive: true })
      const disk = await statfs(dataDir)
      return disk.bavail * disk.bsize
    },
  }
}

export const loadSettings = async (projectDir: string): Promise<Settings> => {
  const path = join(projectDir, 'config.json')
  const text = await readFile(path, 'utf8').catch(error => {
    if (errorCode(error) === 'ENOENT') return '{}'
    throw error
  })
  const saved = JSON.parse(text) as Partial<Settings>
  const obsPassword = saved.obsPassword || randomBytes(16).toString('hex')
  if (!saved.obsPassword) await writeFile(path, `${JSON.stringify({ ...saved, obsPassword }, null, 2)}\n`)
  return withDefaults<Settings>({ ...defaults, obsDir: join(projectDir, 'vendor', 'obs'), obsPassword }, { ...saved, obsPassword })
}
