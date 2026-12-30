import assert from 'node:assert/strict'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { calculateBookmarks } from '../src/calc/bookmarks.ts'
import { cutLength } from '../src/calc/clips.ts'
import { defaults, type Settings } from '../src/data/defaults.ts'
import type { Obs, ObsStatus } from '../src/io/obs.ts'
import { createStore } from '../src/io/store.ts'
import { createRecorder } from '../src/recorder.ts'
import { temporaryFolder } from './helpers.ts'
import { mp4File } from './mp4-file.ts'
import { rankedGame } from './ranked-game.ts'

const start = Date.parse('2026-12-28T14:29:57-03:00')
const picture = (brightness: number) => { const file = Buffer.alloc(58, brightness); file.write('BM', 0, 'latin1'); file.writeUInt32LE(54, 10); file.writeInt32LE(1, 18); file.writeInt32LE(1, 22); file.writeUInt16LE(24, 28); return file }

/** Replays polls through a real recorder and a real data folder. Only League, OBS and the clock are fake. */
const setUp = async (t: TestContext, changes: Partial<Settings> = {}) => {
  const dataDir = await temporaryFolder(t)
  const settings: Settings = { ...defaults, dataDir, recordingsDirs: [join(dataDir, 'games')], obsDir: '', obsPassword: '', ...changes }
  const store = createStore(dataDir, () => world.folders)
  const world = { folders: settings.recordingsDirs, limitBytes: settings.cleanupLimitBytes, onlyEvents: settings.onlyEvents, now: start, answer: { answers: false, body: null as unknown }, gameId: 42 as number | null, obs: 'down' as ObsStatus['state'], obsBroken: false, startPartFails: 0, finishPartFails: 0, driveMissing: false, saveFails: false, champSelect: null as unknown, partStartedAt: 0, brightness: 90, started: [] as number[], freeBytes: 500e9 }
  const obs: Obs = {
    start: async () => { if (!world.obsBroken && world.obs === 'down') world.obs = 'ready' },
    stop: async () => { world.obs = 'down' },
    status: async () => ({ state: world.obs, videoMs: world.obs === 'recording' ? world.now - world.partStartedAt : 0 }),
    startPart: async (_, part) => {
      if (world.startPartFails-- > 0) throw new Error('OBS: encoder busy')
      world.obs = 'recording'; world.partStartedAt = world.now; world.started.push(part)
    },
    finishPart: async () => { if (world.finishPartFails-- > 0) throw new Error('OBS: busy'); if (world.obs !== 'recording') throw new Error('OBS: not recording'); world.obs = 'ready' },
    picture: async () => picture(world.brightness),
  }
  const create = () => createRecorder({
    game: { read: async () => world.answer }, client: { isUp: async () => true, gameId: async () => world.gameId, get: async path => path === '/lol-champ-select/v1/session' ? world.champSelect : null, getFile: async () => null },
    obs, store: { ...store, updateRecord: async (id, change) => { if (world.saveFails) throw new Error('ENOSPC: disk full'); return store.updateRecord(id, change) }, freeBytes: async () => { if (world.driveMissing) throw new Error('ENOENT: no such drive'); return world.freeBytes } }, settings, cleanupLimitBytes: () => world.limitBytes, onlyEvents: () => world.onlyEvents, now: () => world.now,
  })
  const app = { recorder: create() }
  const tick = async (seconds = 1) => { world.now += seconds * 1000; await app.recorder.tick() }
  const play = async (polls: typeof rankedGame, change: (index: number) => void | Promise<void> = () => undefined) => {
    const base = world.now - polls[0]!.atMs
    for (const [index, poll] of polls.entries()) {
      world.now = base + poll.atMs
      world.answer = { answers: poll.status === 200, body: poll.status === 200 ? poll.body : null }
      await change(index)
      await app.recorder.tick()
    }
  }
  const silence = async (seconds: number) => { world.answer = { answers: false, body: null }; for (let i = 0; i < seconds; i++) await tick() }
  return { world, store, settings, dataDir, app, create, play, silence, tick }
}
const short = rankedGame.slice(0, 200)

test('a whole ranked game becomes one record with every bookmark', async t => {
  const { store, settings, world, app, play, silence } = await setUp(t)
  await play(rankedGame)
  assert.equal(app.recorder.status().phase, 'recording')
  await silence(12)
  assert.equal(app.recorder.status().phase, 'clientOpen')
  assert.deepEqual(app.recorder.status().warnings, [])
  assert.equal(world.obs, 'ready')
  const records = await store.readRecords()
  assert.equal(records.length, 1)
  const record = records[0]!
  assert.equal(record.finished, true)
  assert.equal(record.gameId, 42)
  assert.equal(record.championAlias, 'Jinx')
  assert.deepEqual(record.scores, { kills: 8, deaths: 3, assists: 6, cs: 280 })
  assert.deepEqual(record.parts.map(p => p.part), [1])
  assert.ok(record.parts[0]!.durationMs > 1750e3)
  const kinds = Object.groupBy(calculateBookmarks(record, settings).flatMap(b => b.tags), tag => tag.kind)
  assert.deepEqual(Object.fromEntries(Object.entries(kinds).map(([kind, tags]) => [kind, tags!.length])),
    { kill: 8, death: 3, assist: 6, dragon: 4, turret: 6, inhibitor: 3 })
  assert.deepEqual((await readdir(store.folder(record.id))).toSorted(), ['game.json', 'hud.jpg'])
})

test('champion select is saved with the ID of its game, also when that game starts right after the last pick', async t => {
  const { store, world, app, play, tick } = await setUp(t)
  const session = JSON.parse(await readFile(new URL('./fixtures/champion-select.json', import.meta.url), 'utf8'))
  await tick()
  await tick()
  assert.equal(await store.readDraft(5000), null)
  world.champSelect = { ...session, actions: session.actions.slice(0, 1) }
  await tick()
  assert.equal((await store.readDraft(5000))?.turns.length, 10)
  world.champSelect = session
  await tick()
  world.champSelect = null
  await play(short.slice(0, 30))
  assert.equal((await store.readDraft(5000))?.turns.length, 20)
  assert.deepEqual(app.recorder.status().warnings, [])
})

test('OBS crashes for 5 polls: the game continues as part 2', async t => {
  const { store, world, play, silence } = await setUp(t)
  await play(short, index => {
    if (index === 100) { world.obs = 'down'; world.obsBroken = true }
    if (index === 105) world.obsBroken = false
  })
  await silence(12)
  const records = await store.readRecords()
  assert.equal(records.length, 1)
  assert.deepEqual(records[0]!.parts.map(p => p.part), [1, 2])
  assert.deepEqual([...new Set(records[0]!.clock.map(c => c.part))], [1, 2])
})

test('the app restarts while OBS records: same record, same part', async t => {
  const { store, app, create, world, play, silence } = await setUp(t)
  await play(short, index => { if (index === 100) app.recorder = create() })
  await silence(12)
  const records = await store.readRecords()
  assert.equal(records.length, 1)
  assert.deepEqual(world.started, [1])
  assert.deepEqual(records[0]!.parts.map(p => p.part), [1])
  assert.equal(records[0]!.finished, true)
})

test('an answer in an unknown shape does not stop the recording, and is kept', async t => {
  const { store, world, play, silence } = await setUp(t)
  await play(short, index => { if (index >= 100 && index < 130) world.answer = { answers: true, body: { changed: 'by a patch' } } })
  await silence(12)
  const [record] = await store.readRecords()
  assert.deepEqual(world.started, [1])
  assert.ok((await readdir(store.folder(record!.id))).includes('unexpected.json'))
})

test('a reconnect continues the same game, but only with a known game ID', async t => {
  for (const [gameId, expected] of [[42, [[1, 2]]], [null, [[1], [1]]]] as const) {
    const { store, world, play, silence } = await setUp(t)
    world.gameId = gameId
    await play(short.slice(0, 100))
    await silence(15)
    await play(short.slice(100))
    await silence(12)
    assert.deepEqual((await store.readRecords()).map(r => r.parts.map(p => p.part)), expected)
  }
})

test('a star set during the game survives', async t => {
  const { store, play, silence } = await setUp(t)
  await play(short, async index => {
    if (index === 100) await store.updateRecord((await store.readRecords())[0]!.id, r => ({ ...r, starred: true }))
  })
  await silence(12)
  assert.equal((await store.readRecords())[0]!.starred, true)
})

test('a failed start of recording is reported and tried again', async t => {
  const { store, world, app, play, silence } = await setUp(t)
  world.startPartFails = 1
  const seen = new Set<string>()
  await play(short, () => { app.recorder.status().warnings.forEach(w => seen.add(w)) })
  await silence(12)
  assert.ok([...seen].some(w => w.includes('encoder busy')))
  assert.equal(world.started.length, 1)
  assert.equal((await store.readRecords()).length, 1)
  assert.deepEqual(app.recorder.status().warnings, [])
})

test('with too little disk space nothing is recorded and a warning shows', async t => {
  const { store, world, app, play } = await setUp(t)
  world.freeBytes = 9e9
  await play(short.slice(0, 30))
  assert.deepEqual(await store.readRecords(), [])
  assert.deepEqual(app.recorder.status().warnings, ['Less than 10 GB free on the drive. Games are not recorded.'])
})

test('a black game picture gives a warning after 90 seconds, and it goes away', async t => {
  const { world, app, play } = await setUp(t)
  world.brightness = 0
  await play(short.slice(0, 85))
  assert.deepEqual(app.recorder.status().warnings, [])
  await play(short.slice(85, 110))
  assert.deepEqual(app.recorder.status().warnings, ['Game picture is black. Set League to borderless mode.'])
  world.brightness = 90
  await play(short.slice(110, 150))
  assert.deepEqual(app.recorder.status().warnings, [])
})

test('cleanup after a game deletes the oldest video, never a starred one or the new one', async t => {
  const { store, app, play, silence } = await setUp(t, { cleanupLimitBytes: 12 })
  const { emptyRecord } = await import('./helpers.ts')
  for (const [id, starred] of [['2026-12-01T10-00-00', true], ['2026-12-02T10-00-00', false], ['2026-12-03T10-00-00', false]] as const) {
    await store.createRecord({ ...emptyRecord, id, gameId: null, starred, finished: true })
    await writeFile(join(store.folder(id), 'video-1.mp4'), '12345')
  }
  await play(short, async index => { if (index === 100) { const [newest] = await store.readRecords(); await writeFile(join(store.folder(newest!.id), 'video-1.mp4'), '12345') } })
  await silence(12)
  assert.deepEqual((await store.listVideos()).map(v => v.id), ['2026-12-01T10-00-00', (await store.readRecords())[0]!.id])
  assert.equal((await store.readRecords()).length, 4)
  assert.deepEqual(app.recorder.status().warnings, [])
})

test('the app was down while a new game began: the new game gets its own record', async t => {
  const { store, app, create, world, play, silence } = await setUp(t)
  await play(short.slice(0, 100))
  world.gameId = 43
  app.recorder = create()
  await play(short)
  await silence(12)
  const records = await store.readRecords()
  assert.deepEqual(records.map(r => r.gameId), [43, 42])
  assert.deepEqual(records.map(r => r.parts.map(p => p.part)), [[1], [1]])
})

test('OBS fails to stop: the record is still finished, and stopping is tried again', async t => {
  const { store, world, app, play, silence } = await setUp(t)
  await play(short)
  world.finishPartFails = 1
  await silence(10)
  assert.equal((await store.readRecords())[0]!.finished, true)
  assert.equal(world.obs, 'recording')
  await silence(3)
  assert.equal(world.obs, 'ready')
  assert.equal(app.recorder.status().phase, 'clientOpen')
  assert.deepEqual(app.recorder.status().warnings, [])
})

test('cleanup never deletes a video whose game.json cannot be read, because it may be starred', async t => {
  const { store, play, silence } = await setUp(t, { cleanupLimitBytes: 1 })
  const { emptyRecord } = await import('./helpers.ts')
  await store.createRecord({ ...emptyRecord, id: '2026-12-01T10-00-00', gameId: null })
  await writeFile(join(store.folder('2026-12-01T10-00-00'), 'game.json'), '{ broken')
  await writeFile(join(store.folder('2026-12-01T10-00-00'), 'video-1.mp4'), '12345')
  await play(short)
  await silence(12)
  assert.equal((await store.listVideos()).length, 1)
})

test('a drive that disappears is reported, and the loop goes on', async t => {
  const { world, app, play } = await setUp(t)
  world.driveMissing = true
  await play(short.slice(0, 10))
  assert.deepEqual(app.recorder.status().warnings, ['ENOENT: no such drive'])
  world.driveMissing = false
  await play(short.slice(10, 20))
  assert.deepEqual(app.recorder.status().warnings, [])
  assert.equal(app.recorder.status().phase, 'recording')
})

test('the last save of a game fails: the next game still gets its own record', async t => {
  const { store, world, play, silence } = await setUp(t)
  await play(short.slice(0, 100))
  world.saveFails = true
  await silence(12)
  world.saveFails = false
  world.gameId = 43
  await play(short)
  await silence(12)
  assert.deepEqual((await store.readRecords()).map(r => [r.gameId, r.parts.map(p => p.part)]), [[43, [1]], [42, [1]]])
})

const unknownWarning = 'The game answers in an unknown way. The video is recorded, but marks may be missing.'

test('answers in an unknown shape from the first poll on: the game is still recorded, with a warning', async t => {
  const { store, world, app, play, silence } = await setUp(t)
  await play(short, () => { if (world.answer.answers) world.answer = { answers: true, body: { changed: 'by a patch' } } })
  assert.equal(app.recorder.status().phase, 'recording')
  assert.deepEqual(app.recorder.status().warnings, [unknownWarning])
  await silence(12)
  const records = await store.readRecords()
  assert.deepEqual(records.map(r => [r.gameId, r.finished, r.parts.map(p => p.part)]), [[42, true, [1]]])
  assert.ok(records[0]!.parts[0]!.durationMs > 180e3)
  assert.ok((await readdir(store.folder(records[0]!.id))).includes('unexpected.json'))
})

test('one unknown answer at the start does no harm', async t => {
  const { store, world, app, play, silence } = await setUp(t)
  let isFirst = true
  await play(rankedGame.slice(0, 700), () => { if (world.answer.answers && isFirst) { isFirst = false; world.answer = { answers: true, body: null } } })
  assert.deepEqual(app.recorder.status().warnings, [])
  await silence(12)
  const [record] = await store.readRecords()
  assert.equal(record!.championAlias, 'Jinx')
  assert.ok(record!.myNames.includes('Tester'))
})

test('a spectated game is not recorded', async t => {
  const { store, world, play } = await setUp(t)
  await play(short, () => { if (world.answer.answers) world.answer = { answers: true, body: { ...(world.answer.body as object), activePlayer: { error: 'Spectator mode' } } } })
  assert.deepEqual(await store.readRecords(), [])
  assert.deepEqual(world.started, [])
})

test('stopping the app during a game finishes the recording and closes OBS', async t => {
  const { store, world, app, play } = await setUp(t)
  await play(short)
  await app.recorder.stop()
  const [record] = await store.readRecords()
  assert.equal(record!.finished, true)
  assert.ok(record!.parts[0]!.durationMs > 180e3)
  assert.equal(world.obs, 'down')
})

test('stopping the app closes OBS, also when OBS refuses to end the recording or nothing is recorded', async t => {
  const { store, world, app, play, silence } = await setUp(t)
  await play(short)
  world.finishPartFails = 1
  await app.recorder.stop()
  assert.equal(world.obs, 'down')
  assert.equal((await store.readRecords())[0]!.finished, true)
  const idle = await setUp(t)
  await idle.silence(3)
  assert.equal(idle.world.obs, 'ready')
  await idle.app.recorder.stop()
  assert.equal(idle.world.obs, 'down')
})

test('folder and maximum change during a game: this game stays where it is, the next one goes to the new folder', async t => {
  const { store, world, app, dataDir, play, silence } = await setUp(t)
  const second = join(dataDir, 'second')
  await play(short, index => { if (index === 100) { world.folders = [second, ...world.folders]; world.limitBytes = 7 } })
  const [first] = await store.readRecords()
  await writeFile(join(store.folder(first!.id), 'video-1.mp4'), '12345')
  await silence(12)
  assert.deepEqual((await store.readRecords()).map(record => record.finished), [true])
  assert.equal(store.folder(first!.id), join(dataDir, 'games', first!.id))
  world.gameId = 43
  await play(short, async index => { if (index === 100) { const [newest] = await store.readRecords(); await writeFile(join(store.folder(newest!.id), 'video-1.mp4'), '12345') } })
  await silence(12)
  const [next] = await store.readRecords()
  assert.deepEqual(await readdir(second), [next!.id])
  // Ten bytes in two folders are above the maximum, so the older video goes, and only the video.
  assert.deepEqual((await store.listVideos()).map(video => video.id), [next!.id])
  assert.deepEqual((await store.readRecords()).length, 2)
  assert.deepEqual(app.recorder.status().warnings, [])
})

type World = Awaited<ReturnType<typeof setUp>>
const matchVideo = mp4File({ seconds: 1800, fps: 2, keyEvery: 2 })

/** Plays the ranked game with a video on the drive. */
const playWithVideo = async (t: TestContext, video: Buffer, during: (game: World) => void | Promise<void> = () => undefined) => {
  const game = await setUp(t, { onlyEvents: true })
  await game.play(rankedGame, async index => {
    if (index !== 100) return
    await writeFile(join(game.store.folder((await game.store.readRecords())[0]!.id), 'video-1.mp4'), video)
    await during(game)
  })
  await game.silence(12)
  const [record] = await game.store.readRecords()
  const [stored] = await game.store.listVideos()
  return { ...game, record: record!, bytes: stored!.bytes, log: await readFile(join(game.dataDir, 'log.txt'), 'utf8') }
}

test('only events: the video is cut to the marks and every mark is still in it, also the hidden ones', async t => {
  const { record, settings, bytes, app, log } = await playWithVideo(t, matchVideo)
  const [part] = record.parts
  assert.equal(record.finished, true)
  assert.ok(part!.durationMs > 1750e3, 'the recorded length stays')
  const bookmarks = calculateBookmarks(record, { ...settings, allObjectives: true })
  assert.ok(bookmarks.length > calculateBookmarks(record, settings).length)
  for (const { startMs, endMs } of bookmarks) assert.ok(part!.clips!.some(clip => clip.startMs <= startMs && clip.endMs >= endMs), `${startMs} to ${endMs}`)
  assert.ok(cutLength(part!.clips!) < part!.durationMs / 2)
  assert.ok(bytes < matchVideo.length / 2)
  assert.deepEqual(app.recorder.status(), { phase: 'clientOpen', warnings: [] })
  assert.match(log, /only its events/)
})

test('only events: the whole video stays when the user keeps the game or turned the setting off', async t => {
  const changes: readonly ((game: World) => void | Promise<void>)[] = [
    async ({ store }) => { await store.updateRecord((await store.readRecords())[0]!.id, record => ({ ...record, starred: true })) },
    ({ world }) => { world.onlyEvents = false },
  ]
  for (const change of changes) {
    const { record, bytes } = await playWithVideo(t, matchVideo, change)
    assert.deepEqual([bytes, record.parts[0]!.clips, record.finished], [matchVideo.length, undefined, true])
  }
})

test('only events: a video that cannot be cut stays whole, with a warning', async t => {
  const { record, bytes, app } = await playWithVideo(t, Buffer.from(matchVideo.toString('latin1').replace('soun\0', 'text\0'), 'latin1'))
  assert.deepEqual([bytes, record.parts[0]!.clips, record.finished], [matchVideo.length, undefined, true])
  assert.equal(app.recorder.status().warnings.length, 1)
  assert.match(app.recorder.status().warnings[0]!, /whole video/i)
})

test('only events: a match without events keeps its whole video, without a warning', async t => {
  const { store, world, app, play, silence } = await setUp(t, { onlyEvents: true })
  await play(short, async index => { if (index === 100) await writeFile(join(store.folder((await store.readRecords())[0]!.id), 'video-1.mp4'), matchVideo) })
  await silence(12)
  assert.equal(world.obs, 'ready')
  assert.equal((await store.listVideos())[0]!.bytes, matchVideo.length)
  assert.deepEqual(app.recorder.status().warnings, [])
})

test('only events: a video that OBS could not finish is not touched', async t => {
  const { record, bytes } = await playWithVideo(t, matchVideo, ({ world }) => { world.finishPartFails = 1 })
  assert.deepEqual([bytes, record.parts[0]!.clips, record.finished], [matchVideo.length, undefined, true])
})
