import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { isRecordId, isVideoName } from '../calc/record.ts'
import { withDefaults } from '../calc/settings.ts'
import type { StorageSettings } from '../calc/storage.ts'
import type { Draft } from '../calc/draft.ts'
import type { StoredMatch } from '../calc/history.ts'
import type { SavedProfile } from '../calc/profile.ts'
import { defaults, type Settings } from '../data/defaults.ts'
import type { Clip, GameRecord } from '../data/types.ts'
import { cutVideo } from './cut.ts'

export type StoredVideo = { readonly id: string; readonly file: string; readonly bytes: number }

export type Store = {
  folder(id: string): string
  createRecord(record: GameRecord): Promise<void>
  updateRecord(id: string, change: (record: GameRecord) => GameRecord): Promise<GameRecord>
  readRecords(): Promise<readonly GameRecord[]>
  saveFile(id: string, name: string, content: Uint8Array | string): Promise<void>
  listVideos(): Promise<readonly StoredVideo[]>
  deleteVideo(id: string, file: string): Promise<void>
  /** Leaves only these moments in a video and returns what is left. The whole video stays when this fails. */
  cutVideo(id: string, file: string, ranges: readonly Clip[]): Promise<readonly Clip[]>
  /** Room on the drive that gets the next recording. */
  freeBytes(): Promise<number>
  /** Creates a folder for recordings, makes sure that files can be written there, and tells how much room it has. */
  prepareFolder(path: string): Promise<number>
  readMatches(): Promise<readonly StoredMatch[]>
  saveMatch(gameId: number, stored: StoredMatch): Promise<void>
  /** What each player had at each minute, exactly as the League client sent it. Null when it is not there yet. */
  readTimeline(gameId: number): Promise<unknown | null>
  saveTimeline(gameId: number, timeline: unknown): Promise<void>
  listTimelines(): Promise<ReadonlySet<number>>
  /** Riot's own timeline of a match, which has the damage behind each kill. Null when it is not there. */
  readDamage(gameId: number): Promise<unknown | null>
  saveDamage(gameId: number, timeline: unknown): Promise<void>
  listDamage(): Promise<ReadonlySet<number>>
  /** Bans and picks of the champion select before a game. Null when it was not recorded. */
  readDraft(gameId: number): Promise<Draft | null>
  saveDraft(draft: Draft): Promise<void>
  /** What the League client said about the account that was signed in last. Null when it is not there yet. */
  readProfile(): Promise<SavedProfile | null>
  saveProfile(profile: SavedProfile): Promise<void>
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

/** A folder with one JSON file for each match. */
const createGameFiles = (path: string) => ({
  read: (gameId: number): Promise<unknown | null> => readFile(join(path, `${gameId}.json`), 'utf8').then(JSON.parse).catch(() => null),
  save: async (gameId: number, content: unknown): Promise<void> => {
    await mkdir(path, { recursive: true })
    await replaceFile(join(path, `${gameId}.json`), JSON.stringify(content))
  },
  list: async (): Promise<ReadonlySet<number>> => new Set((await listFolder(path)).filter(file => /^\d+\.json$/.test(file)).map(file => parseInt(file))),
})

const freeBytesAt = async (path: string): Promise<number> => {
  await mkdir(path, { recursive: true })
  const disk = await statfs(path)
  return disk.bavail * disk.bsize
}

/** New games go to the first of the recording folders, earlier games are found in all of them. */
export const createStore = (dataDir: string, recordingsDirs: () => readonly string[] = () => [join(dataDir, 'games')]): Store => {
  const matchesDir = join(dataDir, 'matches')
  const timelines = createGameFiles(join(dataDir, 'timelines'))
  const damage = createGameFiles(join(dataDir, 'damage'))
  const drafts = createGameFiles(join(dataDir, 'drafts'))
  const assetsDir = join(dataDir, 'assets')
  const profileFile = join(dataDir, 'profile.json')
  const queues = new Map<string, Promise<unknown>>()
  /** A match never changes, so each file is read once. */
  const matchCache = new Map<string, StoredMatch>()

  const folder = (id: string): string => {
    if (!isRecordId(id)) throw new Error(`Not a record ID: ${id}`)
    const [newest, ...earlier] = recordingsDirs().map(path => join(path, id))
    return [newest!, ...earlier].find(existsSync) ?? newest!
  }
  const recordFile = (id: string) => join(folder(id), 'game.json')
  const readRecord = async (id: string) => JSON.parse(await readFile(recordFile(id), 'utf8')) as GameRecord

  /** Runs one action after the other for the same game, also when an earlier one failed. */
  const enqueue = <T>(id: string, action: () => Promise<T>): Promise<T> => {
    const next = (queues.get(id) ?? Promise.resolve()).catch(() => undefined).then(action)
    queues.set(id, next)
    return next
  }

  /** A drive that is not connected has no games. */
  const listIds = async (): Promise<readonly string[]> =>
    [...new Set((await Promise.all(recordingsDirs().map(listFolder))).flat().filter(isRecordId))].toSorted()

  const log = async (message: string): Promise<void> => {
    await mkdir(dataDir, { recursive: true })
    const path = join(dataDir, 'log.txt')
    const size = await stat(path).then(info => info.size, () => 0)
    if (size > maxLogBytes) await withRetry(() => rename(path, `${path}.old`))
    await appendFile(path, `${new Date().toISOString()} ${message}\n`)
  }

  // ponytail: reads every game on each call. Add an index file when the list gets slow.
  const readRecords = async (): Promise<readonly GameRecord[]> => {
    const ids = (await listIds()).toReversed()
    const records = await Promise.all(ids.map(id => readRecord(id).catch(() => null)))
    return records.filter(record => record !== null)
  }

  const listVideos = async (): Promise<readonly StoredVideo[]> => {
    const ids = await listIds()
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
    cutVideo: (id, file, ranges) => cutVideo(join(folder(id), file), ranges),
    readMatches: async () => {
      const files = (await listFolder(matchesDir)).filter(file => /^\d+\.json$/.test(file)).toSorted()
      return (await Promise.all(files.map(readMatch))).filter(stored => stored !== null)
    },
    saveMatch: async (gameId, stored) => {
      await mkdir(matchesDir, { recursive: true })
      await replaceFile(join(matchesDir, `${gameId}.json`), JSON.stringify(stored))
    },
    readTimeline: timelines.read,
    saveTimeline: timelines.save,
    listTimelines: timelines.list,
    readDamage: damage.read,
    saveDamage: damage.save,
    listDamage: damage.list,
    readDraft: async gameId => await drafts.read(gameId) as Draft | null,
    saveDraft: draft => drafts.save(draft.gameId, draft),
    readProfile: () => readFile(profileFile, 'utf8').then(JSON.parse).catch(() => null),
    saveProfile: async profile => {
      await mkdir(dataDir, { recursive: true })
      await replaceFile(profileFile, JSON.stringify(profile))
    },
    readAsset: name => readFile(join(assetsDir, name)).catch(error => {
      if (errorCode(error) === 'ENOENT') return null
      throw error
    }),
    saveAsset: async (name, content) => {
      await mkdir(assetsDir, { recursive: true })
      await replaceFile(join(assetsDir, name), content)
    },
    freeBytes: () => freeBytesAt(recordingsDirs()[0]!),
    prepareFolder: async path => {
      const free = await freeBytesAt(path)
      const testFile = join(path, `lol-recorder-${process.pid}.tmp`)
      await writeFile(testFile, 'test')
      await rm(testFile)
      return free
    },
  }
}

const configFile = (projectDir: string): string => join(projectDir, 'config.json')
const readConfig = async (projectDir: string): Promise<Partial<Settings>> => {
  const text = await readFile(configFile(projectDir), 'utf8').catch(error => {
    if (errorCode(error) === 'ENOENT') return '{}'
    throw error
  })
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`${configFile(projectDir)} is not valid JSON: ${(error as Error).message}`)
  }
}
const writeConfig = (projectDir: string, config: Partial<Settings>): Promise<void> => replaceFile(configFile(projectDir), `${JSON.stringify(config, null, 2)}\n`)

/** Changes only these settings. What the user wrote into config.json stays. */
export const saveSettings = async (projectDir: string, change: StorageSettings): Promise<void> => {
  const { recordingsDirs, cleanupLimitBytes, onlyEvents, allObjectives } = change
  await writeConfig(projectDir, { ...await readConfig(projectDir), recordingsDirs, cleanupLimitBytes, onlyEvents, allObjectives })
}

/** `changed` are defaults that this start replaces. What the user wrote into config.json counts before both. */
export const loadSettings = async (projectDir: string, changed: Partial<Settings> = {}): Promise<Settings> => {
  const saved = await readConfig(projectDir)
  const obsPassword = saved.obsPassword || randomBytes(16).toString('hex')
  if (!saved.obsPassword) await writeConfig(projectDir, { ...saved, obsPassword })
  const recordingsDirs = [join(saved.dataDir ?? defaults.dataDir, 'games')]
  return withDefaults<Settings>({ ...defaults, recordingsDirs, obsDir: join(projectDir, 'vendor', 'obs'), obsPassword, ...changed }, { ...saved, obsPassword })
}
