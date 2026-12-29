import assert from 'node:assert/strict'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { idsToKeep } from '../src/calc/cleanup.ts'
import { parseWish, problemWithRoom, withFolder, type StorageSettings } from '../src/calc/storage.ts'
import { createStore, loadSettings, saveSettings } from '../src/io/store.ts'
import { createStorage } from '../src/storage.ts'
import { emptyRecord, temporaryFolder } from './helpers.ts'

const gb = 1e9
const older = { ...emptyRecord, id: '2026-12-27T10-00-00' }

test('a folder is cleaned up the way people paste it', () => {
  for (const [typed, folder] of [
    ['D:\\LoL', 'D:\\LoL'], [' "D:\\LoL videos" ', 'D:\\LoL videos'], ['d:/lol/games/', 'd:\\lol\\games'], ['D:\\a\\..\\b', 'D:\\b'], ['D:\\', 'D:\\'], ['D:\\Vídeos', 'D:\\Vídeos'],
  ] as const) assert.deepEqual(parseWish({ folder: typed, limitGb: 200 }), { folder, limitBytes: 200 * gb, onlyEvents: false, allObjectives: false }, typed)
})

test('a folder that is not on a drive of this PC is refused', () => {
  for (const folder of ['', 'LoL', '\\\\nas\\videos', 'D:LoL', 'D:\\a?b', 'D:\\a:b', 'D:\\a\u0000b', '..\\x', 7, null, undefined]) {
    assert.match((parseWish({ folder, limitGb: 200 }) as { problem: string }).problem, /folder/i, String(folder))
  }
})

test('a maximum below 10 GB or without a number is refused', () => {
  for (const limitGb of [9.9, 0, -5, NaN, Infinity, '200', null, undefined]) {
    assert.match((parseWish({ folder: 'D:\\LoL', limitGb }) as { problem: string }).problem, /at least 10 GB/, String(limitGb))
  }
  assert.deepEqual(parseWish({ folder: 'D:\\LoL', limitGb: 10 }), { folder: 'D:\\LoL', limitBytes: 10 * gb, onlyEvents: false, allObjectives: false })
  for (const nothing of [null, undefined, 'x', []]) assert.ok('problem' in parseWish(nothing))
})

test('only a clear yes leaves only the events, because the rest of a match is lost', () => {
  for (const [value, expected] of [[true, true], [false, false], ['true', false], [1, false], [undefined, false]]) {
    assert.deepEqual(parseWish({ folder: 'D:\\LoL', limitGb: 20, onlyEvents: value, allObjectives: value }), { folder: 'D:\\LoL', limitBytes: 20 * gb, onlyEvents: expected, allObjectives: expected })
  }
})

test('the newest folder comes first and each folder is there once', () => {
  assert.deepEqual(withFolder(['E:\\games'], 'D:\\LoL'), ['D:\\LoL', 'E:\\games'])
  assert.deepEqual(withFolder(['D:\\LoL', 'E:\\games'], 'e:\\GAMES'), ['e:\\GAMES', 'D:\\LoL'])
  assert.deepEqual(withFolder(['E:\\games'], 'E:\\games'), ['E:\\games'])
})

test('a maximum that does not fit on the drive is refused with the size that fits', () => {
  assert.equal(problemWithRoom('D:\\LoL', 280 * gb, 287.9 * gb), null)
  assert.match(problemWithRoom('D:\\LoL', 300 * gb, 287.9 * gb)!, /287 GB.*D:/)
  assert.match(problemWithRoom('D:\\LoL', 300 * gb, -3 * gb)!, /no room.*D:/i)
})

test('starred games, unreadable games and the new game keep their videos', () => {
  const records = [{ id: 'a', starred: true }, { id: 'b', starred: false }, { id: 'c', starred: false }]
  const videos = ['a', 'b', 'c', 'unreadable'].map(id => ({ id }))
  assert.deepEqual([...idsToKeep(records, videos, 'c')], ['a', 'c', 'unreadable'])
  assert.deepEqual([...idsToKeep(records, videos)], ['a', 'unreadable'])
})

test('games of all folders are listed, new games go to the first folder', async t => {
  const [data, second] = [await temporaryFolder(t), await temporaryFolder(t)]
  let folders: readonly string[] = [join(data, 'games')]
  const store = createStore(data, () => folders)
  await store.createRecord(older)
  await writeFile(join(store.folder(older.id), 'video-1.mp4'), 'abc')
  folders = [second, ...folders]
  await store.createRecord(emptyRecord)
  await writeFile(join(store.folder(emptyRecord.id), 'video-1.mp4'), 'abcd')
  assert.equal(store.folder(older.id), join(data, 'games', older.id))
  assert.equal(store.folder(emptyRecord.id), join(second, emptyRecord.id))
  assert.deepEqual((await store.readRecords()).map(record => record.id), [emptyRecord.id, older.id])
  assert.deepEqual((await store.listVideos()).map(({ id, bytes }) => [id, bytes]), [[older.id, 3], [emptyRecord.id, 4]])
  await store.updateRecord(older.id, record => ({ ...record, starred: true }))
  await store.deleteVideo(older.id, 'video-1.mp4')
  assert.deepEqual(await readdir(join(data, 'games', older.id)), ['game.json'])
})

test('a drive that is gone hides only its own games, and a game in two folders is listed once', async t => {
  const [data, copy] = [await temporaryFolder(t), await temporaryFolder(t)]
  for (const folder of [data, copy]) await createStore(folder, () => [folder]).createRecord(emptyRecord)
  const store = createStore(data, () => [copy, join(data, 'not-there'), data])
  assert.equal((await store.readRecords()).length, 1)
  assert.equal(store.folder(emptyRecord.id), join(copy, emptyRecord.id))
})

test('saved settings keep everything else in config.json', async t => {
  const project = await temporaryFolder(t)
  await writeFile(join(project, 'config.json'), JSON.stringify({ obsPassword: 'kept', dataDir: 'X:\\data', fight: { beforeMs: 20000 } }))
  assert.deepEqual((await loadSettings(project)).recordingsDirs, ['X:\\data\\games'])
  await saveSettings(project, { recordingsDirs: ['D:\\LoL', 'X:\\data\\games'], cleanupLimitBytes: 50 * gb, onlyEvents: true, allObjectives: true })
  assert.deepEqual(JSON.parse(await readFile(join(project, 'config.json'), 'utf8')),
    { obsPassword: 'kept', dataDir: 'X:\\data', fight: { beforeMs: 20000 }, recordingsDirs: ['D:\\LoL', 'X:\\data\\games'], cleanupLimitBytes: 50 * gb, onlyEvents: true, allObjectives: true })
  const loaded = await loadSettings(project)
  assert.deepEqual([loaded.recordingsDirs, loaded.cleanupLimitBytes, loaded.onlyEvents, loaded.allObjectives], [['D:\\LoL', 'X:\\data\\games'], 50 * gb, true, true])
  assert.deepEqual(await readdir(project), ['config.json'])
})

/** Real folders, but the videos only claim to be large. */
const setUp = async (t: TestContext, videoGb: readonly number[] = []) => {
  const data = await temporaryFolder(t)
  let current: StorageSettings = { recordingsDirs: [join(data, 'games')], cleanupLimitBytes: 300 * gb, onlyEvents: false, allObjectives: false }
  const saved: StorageSettings[] = []
  const store = createStore(data, () => current.recordingsDirs)
  const ids = videoGb.map((_, index) => `2026-12-${String(index + 10)}T10-00-00`)
  for (const id of ids) await store.createRecord({ ...emptyRecord, id })
  const listVideos = async () => ids.map((id, index) => ({ id, file: 'video-1.mp4', bytes: videoGb[index]! * gb }))
  const storage = createStorage({ store: { ...store, listVideos }, minFreeBytes: 0, current: () => current, save: async next => { saved.push(next); current = next } })
  return { data, storage, store, saved, ids }
}

test('a new folder is created, saved and used at once', async t => {
  const { data, storage, store, saved } = await setUp(t)
  const folder = join(data, 'new', 'place')
  const answer = await storage.change({ folder, limitGb: 20, onlyEvents: true, allObjectives: true })
  assert.deepEqual(saved, [{ recordingsDirs: [folder, join(data, 'games')], cleanupLimitBytes: 20 * gb, onlyEvents: true, allObjectives: true }])
  assert.ok('saved' in answer)
  assert.deepEqual(await readdir(folder), [])
  await store.createRecord(emptyRecord)
  assert.deepEqual(await readdir(folder), [emptyRecord.id])
  const { freeBytes, ...view } = await storage.describe()
  assert.deepEqual(view, { folder, limitGb: 20, onlyEvents: true, allObjectives: true, videos: 0, usedBytes: 0 })
  assert.ok(freeBytes! > 0)
})

test('nothing is saved when the folder cannot be used or the maximum does not fit', async t => {
  const { data, storage, saved } = await setUp(t)
  await writeFile(join(data, 'file'), '')
  assert.match((await storage.change({ folder: join(data, 'file', 'x'), limitGb: 20 }) as { problem: string }).problem, /cannot write/)
  assert.match((await storage.change({ folder: data, limitGb: 1e6 }) as { problem: string }).problem, /GB/)
  assert.match((await storage.change({ folder: 'x', limitGb: 20 }) as { problem: string }).problem, /folder/i)
  assert.deepEqual(saved, [])
})

test('a lower maximum asks before it costs videos', async t => {
  const { data, storage, store, saved, ids } = await setUp(t, [5, 6, 7])
  const wish = { folder: join(data, 'games'), limitGb: 12 }
  assert.deepEqual(await storage.change(wish), { deletes: { videos: 2, bytes: 11 * gb } })
  await store.updateRecord(ids[0]!, record => ({ ...record, starred: true }))
  assert.deepEqual(await storage.change({ ...wish, confirmed: 'yes' }), { deletes: { videos: 1, bytes: 6 * gb } })
  assert.deepEqual(saved, [])
  assert.ok('saved' in await storage.change({ ...wish, confirmed: true }))
  assert.equal(saved.length, 1)
  assert.ok('saved' in await storage.change({ ...wish, limitGb: 18 }))
})
