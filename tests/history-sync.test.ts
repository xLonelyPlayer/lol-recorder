import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { createHistory } from '../src/history.ts'
import type { Client } from '../src/io/client.ts'
import type { Riot } from '../src/io/riot.ts'
import { createStore } from '../src/io/store.ts'
import { emptyRecord, temporaryFolder } from './helpers.ts'

const detail = JSON.parse(readFileSync(new URL('./fixtures/match-detail.json', import.meta.url), 'utf8'))
const summoner = { puuid: 'puuid-0' }
const { summoner: mySummoner, look, ranked, mastery } = JSON.parse(readFileSync(new URL('./fixtures/profile.json', import.meta.url), 'utf8'))
const profileAnswers: Readonly<Record<string, unknown>> = {
  '/lol-summoner/v1/current-summoner': mySummoner,
  '/lol-summoner/v1/current-summoner/summoner-profile': look,
  '/lol-ranked/v1/current-ranked-stats': ranked,
  '/lol-champion-mastery/v1/local-player/champion-mastery': mastery,
  '/lol-game-data/assets/v1/champions/254.json': { id: 254, skins: [{ id: 254048, splashPath: '/lol-game-data/assets/vi.jpg' }] },
  '/lol-game-data/assets/v1/profile-icons/505.jpg': 'icon of the account',
  '/lol-game-data/assets/vi.jpg': 'skin',
}

/** A fake League client: path to answer. Waiting is recorded instead of done. */
const setUp = async (t: TestContext) => {
  const dataDir = await temporaryFolder(t)
  const store = createStore(dataDir)
  const world = { ids: [5000], up: true, asked: [] as string[], limits: new Map<string, number | undefined>(), noTimeline: [] as number[], waits: [] as number[], onWait: (_count: number) => undefined as void,
    /** Status of Riot's answers: for a game, and for the question whether the key works. */
    /** Path to answer, for what only the profile needs. */
    profile: {} as Readonly<Record<string, unknown>>,
    riotAsked: [] as string[], hasKey: true, riotStatus: (_gameId: number) => 200, keyStatus: 200 }
  const answer = (path: string): unknown => {
    world.asked.push(path)
    if (!world.up) return null
    if (path in world.profile) return world.profile[path]
    if (path === '/lol-summoner/v1/current-summoner') return summoner
    if (path.startsWith('/lol-match-history/v1/products/lol/current-summoner/matches')) return { games: { games: world.ids.map(gameId => ({ gameId })) } }
    if (path.startsWith('/lol-match-history/v1/game-timelines/')) return world.noTimeline.includes(Number(path.split('/').at(-1))) ? null : { frames: [{ timestamp: 0, participantFrames: {} }] }
    if (path === '/lol-game-data/assets/v1/items.json') return [{ id: 3340, name: 'Ward', iconPath: '/lol-game-data/ward.png' }]
    if (path === '/lol-game-data/assets/v1/summoner-spells.json') return [{ id: 4, name: 'Flash', iconPath: '/lol-game-data/flash.png' }]
    if (path === '/lol-game-data/assets/v1/perks.json') return [{ id: detail.participants[0].stats.perk0, name: 'Rune', iconPath: '/lol-game-data/rune.png', endOfGameStatDescs: [] }]
    if (path.startsWith('/lol-match-history/v1/games/')) return { ...detail, gameId: Number(path.split('/').at(-1)) }
    if (path === '/lol-game-data/assets/v1/champion-summary.json') return [{ id: 163, name: 'Taliyah', alias: 'Taliyah' }]
    if (path === '/lol-game-queues/v1/queues') return [{ id: 420, name: 'Ranked' }]
    if (path.startsWith('/lol-game-data/') && path.endsWith('.png')) return 'icon'
    return null
  }
  const client: Client = { isUp: async () => world.up, gameId: async () => null, get: async (path, answerMs) => { world.limits.set(path, answerMs); return answer(path) },
    getFile: async path => { const value = answer(path); return value === null ? null : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)) } }
  const riot: Riot = { get: async (server, path) => {
    if (!world.hasKey) return null
    world.riotAsked.push(`${server} ${path}`)
    const gameId = Number(/_(\d+)\/timeline$/.exec(path)?.[1])
    const status = gameId ? world.riotStatus(gameId) : world.keyStatus
    return { status, body: status === 200 ? { info: { frames: [{ events: [] }] } } : null }
  } }
  const history = createHistory({ client, riot, store, now: () => 1000, wait: async ms => { world.waits.push(ms); world.onWait(world.waits.length) } })
  const record = (gameId: number, finished = true) => store.createRecord({ ...emptyRecord, id: `2026-12-28T21-04-${finished ? 10 : 20}`, gameId, finished })
  return { store, world, history, record, readLog: () => readFileSync(join(dataDir, 'log.txt'), 'utf8') }
}
const details = (asked: readonly string[]) => asked.filter(path => path.startsWith('/lol-match-history/v1/games/')).length
const timelines = (asked: readonly string[]) => asked.filter(path => path.includes('/game-timelines/')).map(path => Number(path.split('/').at(-1)))

test('stores each new match once, with names and icons', async t => {
  const { store, world, history } = await setUp(t)
  world.ids = [5000, 5001]
  await history.sync()
  assert.deepEqual((await store.readMatches()).map(m => [(m.match as { gameId: number }).gameId, m.puuid]), [[5000, 'puuid-0'], [5001, 'puuid-0']])
  assert.equal((await store.readAsset('champion-163.png'))?.toString(), 'icon')
  assert.ok(await store.readAsset('champion-summary.json'))
  assert.ok(await store.readAsset('queues.json'))
  assert.ok(await store.readAsset('champion-86.png')) // another player
  assert.ok(await store.readAsset('item-3340.png'))
  assert.ok(await store.readAsset('spell-4.png'))
  assert.ok(await store.readAsset(`rune-${detail.participants[0].stats.perk0}.png`))
  assert.deepEqual(timelines(world.asked), [5001, 5000])
  assert.ok(await store.readTimeline(5000))
  const before = world.asked.length
  await history.sync()
  assert.equal(details(world.asked), 2)
  assert.deepEqual(world.asked.slice(before).filter(path => path.includes('game-data') || path.includes('queues') || path.includes('timelines')), [])
})

test('gives the client time for everything that it fetches from a server first', async t => {
  const { world, history } = await setUp(t)
  await history.sync()
  const limits = [...world.limits].filter(([path]) => path.startsWith('/lol-match-history/'))
  assert.equal(limits.length, 3) // list, match, timeline
  for (const [path, answerMs] of limits) assert.ok(answerMs! >= 10000, path)
})

test('a missing timeline does not stop the others and is asked again next time', async t => {
  const { store, world, history } = await setUp(t)
  world.ids = [5000, 5001, 5002]
  world.noTimeline = [5001]
  await history.sync()
  assert.deepEqual(timelines(world.asked), [5002, 5001, 5000])
  assert.equal(await store.readTimeline(5001), null)
  assert.ok(await store.readTimeline(5000))
  world.noTimeline = []
  await history.sync()
  assert.deepEqual(timelines(world.asked).slice(3), [5001])
  assert.ok(await store.readTimeline(5001))
})

test('after a game, asks again until the timeline is there too', async t => {
  const { store, world, history, record, readLog } = await setUp(t)
  await record(5000)
  world.noTimeline = [5000]
  world.onWait = count => { if (count === 3) world.noTimeline = [] }
  await history.syncAfterGame()
  assert.deepEqual(world.waits, [30000, 60000, 60000])
  assert.ok(await store.readTimeline(5000))
  await record(6000)
  world.ids = [6000]
  world.noTimeline = [6000]
  await history.syncAfterGame()
  assert.match(readLog(), /game 6000 has no timeline/)
})

test('after a game, waits 30 s and asks again until the match is there', async t => {
  const { store, world, history, record } = await setUp(t)
  await record(6000)
  world.onWait = count => { if (count === 4) world.ids = [6000, 5000] }
  await history.syncAfterGame()
  assert.deepEqual(world.waits, [30000, 60000, 60000, 60000])
  assert.equal((await store.readMatches()).length, 2)
})

test('gives up after 10 tries, for example after a practice game', async t => {
  const { world, history, record } = await setUp(t)
  await record(6000)
  await history.syncAfterGame()
  assert.equal(world.waits.length, 10)
})

test('the log says whether the client was closed or the game is not in its list', async t => {
  const { world, history, record, readLog } = await setUp(t)
  await record(6000)
  world.up = false
  await history.syncAfterGame()
  assert.match(readLog(), /client did not answer.*game 6000/)
  assert.doesNotMatch(readLog(), /not in the list/)
  world.up = true
  await history.syncAfterGame()
  assert.match(readLog(), /game 6000 is not in the list/)
})

test('a client that opens again is asked until the result of the last recording is there', async t => {
  const { store, world, history, record } = await setUp(t)
  await record(6000)
  world.onWait = count => { if (count === 2) world.ids = [6000, 5000] }
  await history.sync()
  assert.deepEqual(world.waits, [60000, 60000])
  assert.ok((await store.readMatches()).some(m => (m.match as { gameId: number }).gameId === 6000))
  await history.sync()
  assert.equal(world.waits.length, 2)
})

test('a game that is still being recorded is not expected in the list', async t => {
  const { world, history, record } = await setUp(t)
  await record(5000)
  await record(7000, false)
  await history.sync()
  assert.deepEqual(world.waits, [])
})

test('a client that is still starting is asked again', async t => {
  const { store, world, history } = await setUp(t)
  world.up = false
  world.onWait = () => { world.up = true }
  await history.sync()
  assert.equal(world.waits.length, 1)
  assert.equal((await store.readMatches()).length, 1)
})

test('a newer sync ends the older one', async t => {
  const { world, history, record } = await setUp(t)
  await record(6000)
  world.onWait = count => { if (count === 3) { world.ids = [6000]; void history.sync() } }
  await history.syncAfterGame()
  assert.equal(world.waits.length, 3)
})

test('icons of recorded champions are fetched too, and a failure never throws', async t => {
  const { store, world, history } = await setUp(t)
  world.ids = []
  await store.createRecord({ ...emptyRecord, championAlias: 'Taliyah' })
  await history.sync()
  assert.ok(await store.readAsset('champion-163.png'))
  await createHistory({ client: { get: async () => { throw new Error('boom') } } as unknown as Client, riot: { get: async () => null }, store, wait: async () => undefined }).sync()
})

const damage = (asked: readonly string[]) => asked.flatMap(path => /_(\d+)\/timeline$/.exec(path)?.[1] ?? []).map(Number)

test('asks Riot for the damage of each match once, newest first', async t => {
  const { store, world, history } = await setUp(t)
  world.ids = [5000, 5001]
  await history.sync()
  assert.deepEqual(world.riotAsked, ['americas /lol/match/v5/matches/TEST_5001/timeline', 'americas /lol/match/v5/matches/TEST_5000/timeline'])
  assert.ok(await store.readDamage(5000))
  await history.sync()
  assert.equal(world.riotAsked.length, 2)
  assert.deepEqual(history.warnings(), [])
})

test('without a key everything else still works, without waiting or a warning', async t => {
  const { store, world, history, record } = await setUp(t)
  await record(5000)
  world.hasKey = false
  await history.sync()
  assert.ok(await store.readTimeline(5000))
  assert.equal(await store.readDamage(5000), null)
  assert.deepEqual([world.waits, history.warnings()], [[], []])
})

test('a game that Riot does not share is asked once and stops nothing', async t => {
  const { store, world, history, record, readLog } = await setUp(t)
  await record(5001)
  world.ids = [5000, 5001]
  world.riotStatus = gameId => gameId === 5001 ? 403 : 200
  await history.sync()
  assert.equal(await store.readDamage(5001), null)
  assert.ok(await store.readDamage(5000))
  await history.sync()
  assert.deepEqual(damage(world.riotAsked), [5001, 5000])
  assert.deepEqual([world.waits, history.warnings()], [[], []])
  assert.match(readLog(), /Riot does not share the damage of game 5001/)
})

test('a key that stopped working gives a warning until a new one works', async t => {
  const { store, world, history, record } = await setUp(t)
  await record(5001)
  world.ids = [5000, 5001]
  world.riotStatus = () => 403
  world.keyStatus = 403
  await history.sync()
  assert.deepEqual(damage(world.riotAsked), [5001]) // the others would be refused too
  assert.deepEqual(world.waits, [])
  assert.match(history.warnings()[0]!, /Riot API key.*config\.json/)
  world.riotStatus = () => 200
  await history.sync()
  assert.deepEqual(history.warnings(), [])
  assert.ok(await store.readDamage(5001) && await store.readDamage(5000))
})

test('after a game, asks Riot again until the match is there', async t => {
  const { store, world, history, record, readLog } = await setUp(t)
  await record(5000)
  world.riotStatus = () => 404
  world.onWait = count => { if (count === 3) world.riotStatus = () => 200 }
  await history.syncAfterGame()
  assert.deepEqual(world.waits, [30000, 60000, 60000])
  assert.ok(await store.readDamage(5000))
  await record(6000)
  world.ids = [6000]
  world.riotStatus = () => 0
  await history.syncAfterGame()
  assert.match(readLog(), /game 6000 has no damage/)
})

test('stops when Riot says that there were too many requests', async t => {
  const { world, history } = await setUp(t)
  world.ids = [5000, 5001, 5002]
  world.riotStatus = () => 429
  await history.sync()
  assert.deepEqual(damage(world.riotAsked), [5002])
})

test('a key is called bad only when Riot refuses it, not when Riot has an outage', async t => {
  const { world, history } = await setUp(t)
  world.riotStatus = () => 403
  world.keyStatus = 503
  await history.sync()
  assert.deepEqual(history.warnings(), [])
  await history.sync()
  assert.deepEqual(damage(world.riotAsked), [5000, 5000]) // still unknown, so it is asked again
})

test('the warning about the key goes away when the key is removed', async t => {
  const { world, history } = await setUp(t)
  world.riotStatus = () => 401
  world.keyStatus = 401
  await history.sync()
  assert.equal(history.warnings().length, 1)
  world.hasKey = false
  await history.sync()
  assert.deepEqual(history.warnings(), [])
})

test('saves the profile with its pictures, each one once', async t => {
  const { store, world, history } = await setUp(t)
  world.profile = profileAnswers
  await history.sync()
  assert.deepEqual(await store.readProfile(), { savedAt: 1000, summoner: mySummoner, look, ranked, mastery })
  assert.equal((await store.readAsset('profile-icon-505.jpg'))?.toString(), 'icon of the account')
  assert.equal((await store.readAsset('profile-background-254048.jpg'))?.toString(), 'skin')
  for (const id of [163, 9999, 432, 9, 2]) assert.ok(await store.readAsset(`champion-${id}.png`), String(id))
  const before = world.asked.length
  await history.sync()
  assert.deepEqual(world.asked.slice(before).filter(path => path.includes('game-data')), [])
})

test('all pictures are there before the profile that shows them', async t => {
  const { store, world, history } = await setUp(t)
  world.profile = profileAnswers
  const { saveProfile } = store
  const missing: string[] = []
  // The page can ask as soon as the profile is saved, and does not ask again for a picture that it did not get.
  store.saveProfile = async profile => {
    for (const name of ['profile-icon-505.jpg', 'profile-background-254048.jpg', ...[163, 9999, 432, 9, 2].map(id => `champion-${id}.png`)]) if (!await store.readAsset(name)) missing.push(name)
    return saveProfile(profile)
  }
  await history.sync()
  assert.ok(await store.readProfile())
  assert.deepEqual(missing, [])
})

test('keeps the earlier profile when an answer is missing', async t => {
  for (const missing of ['/lol-summoner/v1/current-summoner/summoner-profile', '/lol-ranked/v1/current-ranked-stats', '/lol-champion-mastery/v1/local-player/champion-mastery']) {
    const { store, world, history } = await setUp(t)
    const earlier = { savedAt: 1, summoner: null, look: null, ranked: null, mastery: null }
    await store.saveProfile(earlier)
    world.profile = { ...profileAnswers, [missing]: null }
    await history.sync()
    assert.deepEqual(await store.readProfile(), earlier, missing)
    assert.equal((await store.readMatches()).length, 1, missing)
  }
})

test('a missing picture does not stop the sync', async t => {
  const { store, world, history } = await setUp(t)
  world.profile = { ...profileAnswers, '/lol-game-data/assets/v1/champions/254.json': null, '/lol-game-data/assets/v1/profile-icons/505.jpg': null }
  await history.sync()
  assert.ok(await store.readProfile())
  assert.ok(await store.readTimeline(5000))
  assert.equal(await store.readAsset('profile-background-254048.jpg'), null)
})
