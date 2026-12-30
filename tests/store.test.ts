import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { releaseDefaults } from '../src/calc/settings.ts'
import { createStore, loadSettings } from '../src/io/store.ts'
import { emptyRecord, temporaryFolder } from './helpers.ts'

test('two updates at the same time both survive', async t => {
  const store = createStore(await temporaryFolder(t))
  await store.createRecord(emptyRecord)
  await Promise.all([
    store.updateRecord(emptyRecord.id, r => ({ ...r, starred: true })),
    store.updateRecord(emptyRecord.id, r => ({ ...r, gameTimeSeconds: 99 })),
  ])
  const [saved] = await store.readRecords()
  assert.equal(saved?.starred, true)
  assert.equal(saved?.gameTimeSeconds, 99)
})

test('updates survive while the file is being read', async t => {
  const store = createStore(await temporaryFolder(t))
  await store.createRecord(emptyRecord)
  const writes = Array.from({ length: 40 }, () => store.updateRecord(emptyRecord.id, r => ({ ...r, gameTimeSeconds: r.gameTimeSeconds + 1 })))
  const reads = Array.from({ length: 200 }, () => store.readRecords())
  await Promise.all([...writes, ...reads])
  assert.equal((await store.readRecords())[0]?.gameTimeSeconds, 40)
})

test('a failed update does not block the next one', async t => {
  const store = createStore(await temporaryFolder(t))
  await store.createRecord(emptyRecord)
  await assert.rejects(store.updateRecord(emptyRecord.id, () => { throw new Error('broken change') }), /broken change/)
  assert.equal((await store.updateRecord(emptyRecord.id, r => ({ ...r, starred: true }))).starred, true)
})

test('records come newest first, and a broken game.json is skipped', async t => {
  const folder = await temporaryFolder(t)
  const store = createStore(folder)
  await store.createRecord({ ...emptyRecord, id: '2026-12-27T10-00-00' })
  await store.createRecord(emptyRecord)
  await mkdir(join(folder, 'games', '2026-12-29T10-00-00'), { recursive: true })
  await writeFile(join(folder, 'games', '2026-12-29T10-00-00', 'game.json'), '{')
  assert.deepEqual((await store.readRecords()).map(r => r.id), ['2026-12-28T21-04-33', '2026-12-27T10-00-00'])
})

test('an empty data folder has no records and no videos', async t => {
  const store = createStore(join(await temporaryFolder(t), 'not-there-yet'))
  assert.deepEqual(await store.readRecords(), [])
  assert.deepEqual(await store.listVideos(), [])
  assert.ok(await store.freeBytes() > 0)
})

test('listVideos sees only video-<n>.mp4, and deleteVideo refuses anything else', async t => {
  const store = createStore(await temporaryFolder(t))
  await store.createRecord(emptyRecord)
  await writeFile(join(store.folder(emptyRecord.id), 'video-1.mp4'), 'abc')
  await writeFile(join(store.folder(emptyRecord.id), 'holiday.mp4'), 'abc')
  assert.deepEqual(await store.listVideos(), [{ id: emptyRecord.id, file: 'video-1.mp4', bytes: 3 }])
  await assert.rejects(store.deleteVideo(emptyRecord.id, 'game.json'))
  await assert.rejects(store.deleteVideo(emptyRecord.id, 'holiday.mp4'))
  await assert.rejects(store.deleteVideo(emptyRecord.id, '..\\x\\video-1.mp4'))
  await assert.rejects(store.deleteVideo('..', 'video-1.mp4'))
  await store.deleteVideo(emptyRecord.id, 'video-1.mp4')
  assert.deepEqual(await store.listVideos(), [])
  assert.equal((await store.readRecords()).length, 1)
})

test('loadSettings creates a password once and fills in defaults', async t => {
  const folder = await temporaryFolder(t)
  const first = await loadSettings(folder)
  assert.match(first.obsPassword, /^[0-9a-f]{32}$/)
  assert.equal((await loadSettings(folder)).obsPassword, first.obsPassword)
  assert.equal(first.obsDir, join(folder, 'vendor', 'obs'))
  await writeFile(join(folder, 'config.json'), JSON.stringify({ obsPassword: 'kept', dataDir: 'X:\\games', fight: { beforeMs: 20000 } }))
  const changed = await loadSettings(folder)
  assert.equal(changed.obsPassword, 'kept')
  assert.equal(changed.dataDir, 'X:\\games')
  assert.deepEqual(changed.fight, { beforeMs: 20000, afterMs: 8000 })
  assert.equal(changed.pagePort, 4747)
  assert.equal(changed.riotApiKey, '')
})

test('a mistake in config.json is an error that names the file', async t => {
  const folder = await temporaryFolder(t)
  await writeFile(join(folder, 'config.json'), '{ "pagePort": 4799, ')
  await assert.rejects(loadSettings(folder), error => (error as Error).message.startsWith(`${join(folder, 'config.json')} is not valid JSON: `))
})

test('a release keeps settings and videos outside the program, and config.json still wins', async t => {
  const folder = await temporaryFolder(t)
  const release = releaseDefaults(folder, 'V:\\Videos\\LoL recorder')
  const first = await loadSettings(folder, release)
  assert.deepEqual([first.dataDir, first.recordingsDirs, first.recorder], [folder, ['V:\\Videos\\LoL recorder'], 'own'])
  assert.equal((await loadSettings(folder, release)).obsPassword, first.obsPassword)
  await writeFile(join(folder, 'config.json'), JSON.stringify({ obsPassword: 'kept', recorder: 'obs', recordingsDirs: ['D:\\LoL'] }))
  const changed = await loadSettings(folder, release)
  assert.deepEqual([changed.dataDir, changed.recordingsDirs, changed.recorder], [folder, ['D:\\LoL'], 'obs'])
})

test('log lines are appended with a time', async t => {
  const folder = await temporaryFolder(t)
  const store = createStore(folder)
  await store.log('first')
  await store.log('second')
  const lines = (await readFile(join(folder, 'log.txt'), 'utf8')).trim().split('\n')
  assert.equal(lines.length, 2)
  assert.match(lines[1]!, /^\d{4}-\d\d-\d\dT.* second$/)
})

test('keeps the profile, and a broken file counts as none', async t => {
  const dataDir = await temporaryFolder(t)
  const store = createStore(dataDir)
  assert.equal(await store.readProfile(), null)
  const profile = { savedAt: 1, summoner: { gameName: 'Tester' }, look: null, ranked: {}, mastery: [] }
  await store.saveProfile(profile)
  assert.deepEqual(await store.readProfile(), profile)
  await writeFile(join(dataDir, 'profile.json'), '{ broken')
  assert.equal(await store.readProfile(), null)
})
