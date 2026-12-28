import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, type TestContext } from 'node:test'
import { createHistory } from '../src/history.ts'
import type { Client } from '../src/io/client.ts'
import { createStore } from '../src/io/store.ts'
import { emptyRecord, temporaryFolder } from './helpers.ts'

const detail = JSON.parse(readFileSync(new URL('./fixtures/match-detail.json', import.meta.url), 'utf8'))
const summoner = { puuid: 'puuid-0' }

/** A fake League client: path to answer. Waiting is recorded instead of done. */
const setUp = async (t: TestContext) => {
  const store = createStore(await temporaryFolder(t))
  const world = { ids: [5000], up: true, asked: [] as string[], waits: [] as number[], onWait: (_count: number) => undefined as void }
  const answer = (path: string): unknown => {
    world.asked.push(path)
    if (!world.up) return null
    if (path === '/lol-summoner/v1/current-summoner') return summoner
    if (path.startsWith('/lol-match-history/v1/products/lol/current-summoner/matches')) return { games: { games: world.ids.map(gameId => ({ gameId })) } }
    if (path.startsWith('/lol-match-history/v1/games/')) return { ...detail, gameId: Number(path.split('/').at(-1)) }
    if (path === '/lol-game-data/assets/v1/champion-summary.json') return [{ id: 163, name: 'Taliyah', alias: 'Taliyah' }]
    if (path === '/lol-game-queues/v1/queues') return [{ id: 420, name: 'Ranked' }]
    if (path === '/lol-game-data/assets/v1/champion-icons/163.png') return 'icon'
    return null
  }
  const client: Client = { isUp: async () => world.up, gameId: async () => null, get: async path => answer(path),
    getFile: async path => { const value = answer(path); return value === null ? null : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)) } }
  const history = createHistory({ client, store, wait: async ms => { world.waits.push(ms); world.onWait(world.waits.length) } })
  return { store, world, history }
}
const details = (asked: readonly string[]) => asked.filter(path => path.startsWith('/lol-match-history/v1/games/')).length

test('stores each new match once, with names and icons', async t => {
  const { store, world, history } = await setUp(t)
  world.ids = [5000, 5001]
  await history.sync(null)
  assert.deepEqual((await store.readMatches()).map(m => [(m.match as { gameId: number }).gameId, m.puuid]), [[5000, 'puuid-0'], [5001, 'puuid-0']])
  assert.equal((await store.readAsset('champion-163.png'))?.toString(), 'icon')
  assert.ok(await store.readAsset('champion-summary.json'))
  assert.ok(await store.readAsset('queues.json'))
  const before = world.asked.length
  await history.sync(null)
  assert.equal(details(world.asked), 2)
  assert.deepEqual(world.asked.slice(before).filter(path => path.includes('game-data') || path.includes('queues')), [])
})

test('after a game, waits 30 s and asks again until the match is there', async t => {
  const { store, world, history } = await setUp(t)
  world.onWait = count => { if (count === 4) world.ids = [6000, 5000] }
  await history.syncAfterGame(6000)
  assert.deepEqual(world.waits, [30000, 60000, 60000, 60000])
  assert.equal((await store.readMatches()).length, 2)
})

test('gives up after 10 tries, for example after a practice game', async t => {
  const { world, history } = await setUp(t)
  await history.syncAfterGame(6000)
  assert.equal(world.waits.length, 10)
})

test('a client that is still starting is asked again', async t => {
  const { store, world, history } = await setUp(t)
  world.up = false
  world.onWait = () => { world.up = true }
  await history.sync(null)
  assert.equal(world.waits.length, 1)
  assert.equal((await store.readMatches()).length, 1)
})

test('a newer sync ends the older one', async t => {
  const { world, history } = await setUp(t)
  world.onWait = count => { if (count === 3) void history.sync(null) }
  await history.syncAfterGame(6000)
  assert.equal(world.waits.length, 3)
})

test('icons of recorded champions are fetched too, and a failure never throws', async t => {
  const { store, world, history } = await setUp(t)
  world.ids = []
  await store.createRecord({ ...emptyRecord, championAlias: 'Taliyah' })
  await history.sync(null)
  assert.ok(await store.readAsset('champion-163.png'))
  await createHistory({ client: { get: async () => { throw new Error('boom') } } as unknown as Client, store, wait: async () => undefined }).sync(null)
})
