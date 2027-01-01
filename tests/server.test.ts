import assert from 'node:assert/strict'
import { appendFile, cp, readFile, writeFile } from 'node:fs/promises'
import { request, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { defaults } from '../src/data/defaults.ts'
import { createStore } from '../src/io/store.ts'
import { createPageServer } from '../src/server.ts'
import type { StorageSettings } from '../src/calc/storage.ts'
import { createStorage } from '../src/storage.ts'
import { emptyRecord, temporaryFolder } from './helpers.ts'

const { id } = emptyRecord
type Options = { readonly method?: string; readonly headers?: Record<string, string>; readonly body?: string }
type Answer = { readonly status: number; readonly headers: IncomingHttpHeaders; readonly body: Buffer }

const setUp = async (t: TestContext, webDir?: string, game: Partial<Pick<Parameters<typeof createPageServer>[0], 'live' | 'fetchIcon'>> = {}) => {
  const dataDir = await temporaryFolder(t)
  let current: StorageSettings = { recordingsDirs: [join(dataDir, 'games')], cleanupLimitBytes: 20e9, onlyEvents: false, allObjectives: false }
  const store = createStore(dataDir, () => current.recordingsDirs)
  const storage = createStorage({ store, minFreeBytes: 0, current: () => current, save: async next => { current = next } })
  await store.createRecord({ ...emptyRecord, parts: [{ part: 1, durationMs: 60000 }, { part: 2, durationMs: 5000 }], clock: [{ part: 1, gameTimeSeconds: 40, videoMs: 40000 }],
    events: [{ EventID: 1, EventName: 'ChampionKill', EventTime: 30, KillerName: 'Tester', VictimName: 'Ahri' }] })
  const video = join(store.folder(id), 'video-1.mp4')
  await writeFile(video, Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256)))
  const stops: string[] = []
  const server = createPageServer({ ...game, webDir, stop: () => { stops.push('stop') }, store, storage, settings: { ...defaults, dataDir, recordingsDirs: current.recordingsDirs, obsDir: '', obsPassword: 'secret' }, status: () => ({ phase: 'idle', warnings: ['a warning'] }), allObjectives: () => current.allObjectives })
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready))
  t.after(() => { server.closeAllConnections(); server.close() })
  const { port } = server.address() as AddressInfo
  const ask = (path: string, { method = 'GET', headers = {}, body }: Options = {}): Promise<Answer> => new Promise((resolve, reject) => {
    const outgoing = request({ host: '127.0.0.1', port, path, method, headers }, response => {
      const chunks: Buffer[] = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode!, headers: response.headers, body: Buffer.concat(chunks) }))
    })
    outgoing.on('error', reject)
    outgoing.end(body)
  })
  const json = async (path: string) => JSON.parse((await ask(path)).body.toString())
  return { dataDir, store, video, ask, json, stops, origin: `http://127.0.0.1:${port}` }
}

test('page files are served, nothing else', async t => {
  const { ask } = await setUp(t)
  for (const [path, type] of [['/', 'text/html'], ['/app.js', 'text/javascript'], ['/tabs.js', 'text/javascript'], ['/live.js', 'text/javascript'], ['/games.js', 'text/javascript'], ['/profile.js', 'text/javascript'], ['/style.css', 'text/css'], ['/icon.ico', 'image/x-icon']] as const) {
    const answer = await ask(path)
    assert.equal(answer.status, 200, path)
    assert.ok(answer.headers['content-type']?.startsWith(type), path)
    assert.match(String(answer.headers['content-security-policy']), /default-src 'self'/)
  }
  for (const path of ['/config.json', '/../config.json', '/..%2fconfig.json', '/src/main.ts', '/x']) assert.equal((await ask(path)).status, 404, path)
})

test('the running game, and null without one', async t => {
  assert.equal(await (await setUp(t)).json('/api/live'), null)
  const body = { activePlayer: { riotId: 'Tester#TAG' }, allPlayers: [{ riotId: 'Tester#TAG', team: 'ORDER', level: 3 }], gameData: { gameMode: 'CLASSIC', gameTime: 61 } }
  const live = await (await setUp(t, undefined, { live: () => body })).json('/api/live')
  assert.deepEqual([live.gameTimeSeconds, live.teams[0].players[0].level], [61, 3])
})

test('a picture that is not stored is asked for once more', async t => {
  const asked: string[] = []
  const { ask } = await setUp(t, undefined, { fetchIcon: async (kind, id) => { asked.push(`${kind} ${id}`); return id === 7 ? Buffer.from('png') : null } })
  assert.equal((await ask('/assets/item/7.png')).body.toString(), 'png')
  assert.equal((await ask('/assets/item/8.png')).status, 404)
  assert.deepEqual(asked, ['item 7', 'item 8'])
})

test('status, list and one game', async t => {
  const { json } = await setUp(t)
  assert.deepEqual(await json('/api/status'), { phase: 'idle', warnings: ['a warning'] })
  const rows = await json('/api/games')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].hasVideo, true)
  const game = await json(`/api/games/${id}`)
  assert.deepEqual(game.row, rows[0])
  assert.deepEqual(game.parts, [{ part: 1, durationMs: 60000, bytes: 1000 }])
  assert.equal(game.finished, false)
  assert.equal(game.match, null)
  assert.deepEqual(game.bookmarks, [{ part: 1, startMs: 15000, endMs: 38000, tags: [{ kind: 'kill', label: 'Killed Ahri', startMs: 15000, atMs: 30000 }] }])
})

test('a video that was cut to its events has its new length and its marks in the new places', async t => {
  const { json, store } = await setUp(t)
  await store.updateRecord(id, record => ({ ...record, parts: [{ part: 1, durationMs: 60000, clips: [{ startMs: 14500, endMs: 38500 }] }] }))
  const game = await json(`/api/games/${id}`)
  assert.deepEqual(game.parts, [{ part: 1, durationMs: 24000, bytes: 1000 }])
  assert.deepEqual(game.bookmarks, [{ part: 1, startMs: 500, endMs: 23500, tags: [{ kind: 'kill', label: 'Killed Ahri', startMs: 500, atMs: 15500 }] }])
})

test('video: whole, range, impossible range, and a file that grows', async t => {
  const { ask, video } = await setUp(t)
  const whole = await ask(`/video/${id}/1`)
  assert.equal(whole.status, 200)
  assert.equal(whole.headers['content-type'], 'video/mp4')
  assert.equal(whole.headers['accept-ranges'], 'bytes')
  assert.equal(whole.body.length, 1000)
  const part = await ask(`/video/${id}/1`, { headers: { Range: 'bytes=10-19' } })
  assert.equal(part.status, 206)
  assert.equal(part.headers['content-range'], 'bytes 10-19/1000')
  assert.deepEqual([...part.body], [10, 11, 12, 13, 14, 15, 16, 17, 18, 19])
  const impossible = await ask(`/video/${id}/1`, { headers: { Range: 'bytes=1000-' } })
  assert.equal(impossible.status, 416)
  assert.equal(impossible.headers['content-range'], 'bytes */1000')
  await appendFile(video, 'more')
  assert.equal((await ask(`/video/${id}/1`, { headers: { Range: 'bytes=1000-' } })).body.toString(), 'more')
  assert.equal((await ask(`/video/${id}/2`)).status, 404)
})

test('other sites cannot read or change anything', async t => {
  const { ask, store, origin } = await setUp(t)
  assert.equal((await ask('/api/games', { headers: { Host: 'evil.test' } })).status, 403)
  const star = { method: 'POST', body: '{"starred":true}' }
  assert.equal((await ask(`/api/games/${id}/star`, star)).status, 403)
  assert.equal((await ask(`/api/games/${id}/star`, { ...star, headers: { Origin: 'http://evil.test' } })).status, 403)
  assert.equal((await store.readRecords())[0]!.starred, false)
  assert.equal((await ask(`/api/games/${id}/star`, { ...star, headers: { Origin: origin } })).status, 200)
})

test('a star survives a restart of the app', async t => {
  const { ask, json, dataDir, origin } = await setUp(t)
  await ask(`/api/games/${id}/star`, { method: 'POST', body: '{"starred":true}', headers: { Origin: origin } })
  assert.equal((await createStore(dataDir).readRecords())[0]!.starred, true)
  assert.equal((await json('/api/games'))[0].starred, true)
})

test('wrong requests get a clear status', async t => {
  const { ask, origin } = await setUp(t)
  for (const bad of ['..%2f..%2fconfig', '2026-12-28', '2020-01-01T00-00-00']) {
    assert.equal((await ask(`/api/games/${bad}`)).status, 404, bad)
    assert.equal((await ask(`/video/${bad}/1`)).status, 404, bad)
    assert.equal((await ask(`/api/games/${bad}/star`, { method: 'POST', body: '{"starred":true}', headers: { Origin: origin } })).status, 404, bad)
  }
  assert.equal((await ask(`/video/${id}/..%2fgame.json`)).status, 404)
  for (const body of ['', '{', '{"starred":"yes"}', 'null', `{"starred":true,"x":"${'x'.repeat(5000)}"}`]) {
    assert.equal((await ask(`/api/games/${id}/star`, { method: 'POST', body, headers: { Origin: origin } })).status, 400, body.slice(0, 30))
  }
  assert.equal((await ask('/api/games', { method: 'DELETE' })).status, 404)
})

test('the list joins matches and recordings', async t => {
  const { json, store } = await setUp(t)
  const match = (gameId: number, championId: number) => ({ puuid: 'me', match: { gameId, gameCreation: emptyRecord.startedAt - gameId * 60000, gameDuration: 100, queueId: 420,
    participantIdentities: [{ participantId: 1, player: { puuid: 'me' } }], participants: [{ participantId: 1, championId, stats: { win: true } }] } })
  await store.saveMatch(1, match(1, 222))
  await store.saveMatch(50, match(50, 163))
  await store.saveAsset('champion-summary.json', Buffer.from('[{"id":222,"alias":"Jinx","name":"Jinx"},{"id":163,"alias":"Taliyah","name":"Taliyah"}]'))
  const rows = await json('/api/games')
  assert.deepEqual(rows.map((row: any) => [row.key, row.champion, row.result, row.hasVideo]), [[id, 'Jinx', 'win', true], ['50', 'Taliyah', 'win', false]])
  assert.equal((await json(`/api/games/${id}`)).row.result, 'win')
})

test('champion icons come from the cache only', async t => {
  const { ask, store } = await setUp(t)
  await store.saveAsset('champion-222.png', Buffer.from('icon'))
  const icon = await ask('/assets/champion/222.png')
  assert.deepEqual([icon.status, icon.headers['content-type'], icon.body.toString()], [200, 'image/png', 'icon'])
  for (const path of ['/assets/champion/1.png', '/assets/champion/x.png', '/assets/champion/..%2fqueues.json', '/assets/champion/222', '/assets/queues.json']) assert.equal((await ask(path)).status, 404, path)
})

test('marks name the champion, not the player', async t => {
  const { json, store } = await setUp(t)
  await store.saveAsset('champion-summary.json', Buffer.from('[{"id":62,"alias":"MonkeyKing","name":"Wukong"}]'))
  await store.updateRecord(id, record => ({ ...record, playerChampions: { Ahri: 'MonkeyKing' } }))
  assert.equal((await json(`/api/games/${id}`)).bookmarks[0].tags[0].label, 'Killed Wukong')
})

test('only the page itself can stop the app', async t => {
  const { ask, stops, origin } = await setUp(t)
  assert.equal((await ask('/api/stop', { method: 'POST' })).status, 403)
  assert.equal((await ask('/api/stop', { method: 'POST', headers: { Origin: 'http://evil.test' } })).status, 403)
  assert.equal((await ask('/api/stop')).status, 404)
  assert.deepEqual(stops, [])
  assert.equal((await ask('/api/stop', { method: 'POST', headers: { Origin: origin } })).status, 200)
  assert.deepEqual(stops, ['stop'])
})

test('a video keeps the size the page asked for while the file grows', async t => {
  const { ask, video } = await setUp(t)
  const sizeOf = async (query: string) => (await ask(`/video/${id}/1${query}`, { headers: { Range: 'bytes=0-9' } })).headers['content-range']
  await appendFile(video, 'more')
  assert.equal(await sizeOf('?bytes=1000'), 'bytes 0-9/1000')
  assert.equal((await ask(`/video/${id}/1?bytes=1000`, { headers: { Range: 'bytes=990-' } })).body.length, 10)
  assert.equal((await ask(`/video/${id}/1?bytes=1000`)).body.length, 1000)
  for (const query of ['', '?bytes=2000', '?bytes=undefined', '?bytes=-5']) assert.equal(await sizeOf(query), 'bytes 0-9/1004', query)
})

test('a match without a recording opens with all players, timeline and pictures', async t => {
  const { store, json, ask } = await setUp(t)
  await store.saveMatch(5000, { puuid: 'puuid-0', match: JSON.parse(await readFile(new URL('./fixtures/match-detail.json', import.meta.url), 'utf8')) })
  await store.saveTimeline(5000, { frames: [{ timestamp: 0, participantFrames: { 1: { participantId: 1, totalGold: 500, minionsKilled: 1, jungleMinionsKilled: 2 } } }] })
  await store.saveAsset('items.json', Buffer.from(JSON.stringify([{ id: 3340, name: 'Ward', iconPath: '/x' }])))
  await store.saveAsset('item-3340.png', Buffer.from('ward'))
  await store.saveAsset('spell-4.png', Buffer.from('flash'))
  const game = await json('/api/games/5000')
  assert.deepEqual([game.row.key, game.row.recordId, game.finished, game.parts, game.bookmarks], ['5000', null, true, [], []])
  assert.deepEqual([game.match.teams.length, game.match.teams[0].players.length, game.match.teams[0].players[0].goldAt], [2, 5, [500]])
  assert.equal(game.match.teams[0].players[0].items[6].name, 'Ward')
  assert.equal((await ask('/assets/item/3340.png')).body.toString(), 'ward')
  assert.equal((await ask('/assets/spell/4.png')).body.toString(), 'flash')
  for (const bad of ['/assets/item/1.png', '/assets/items/3340.png', '/assets/item/..%2fitems.json', '/api/games/5001']) assert.equal((await ask(bad)).status, 404, bad)
})

test('a game shows its champion select, also before there is a match', async t => {
  const { store, json } = await setUp(t)
  await store.saveDraft({ gameId: 1, turns: [{ type: 'ban', championId: 0, isMyTeam: true, isMe: false }, { type: 'pick', championId: 163, isMyTeam: false, isMe: false }] })
  const game = await json(`/api/games/${id}`)
  assert.equal(game.match, null)
  assert.deepEqual(game.draft.map((turn: any) => [turn.type, turn.champion]), [['ban', null], ['pick', { id: 163, name: 'Champion 163' }]])
})

test('the page always fits the running recorder, also when its files change on disk', async t => {
  const webDir = join(await temporaryFolder(t), 'web')
  await cp(new URL('../web', import.meta.url), webDir, { recursive: true })
  const { ask } = await setUp(t, webDir)
  const before = (await ask('/app.js')).body.toString()
  await writeFile(join(webDir, 'app.js'), 'import "./new-file.js"')
  assert.equal((await ask('/app.js')).body.toString(), before)
})

test('every file that the page loads is served', async t => {
  const { ask } = await setUp(t)
  const scripts = ['app.js', 'casts.js', 'elements.js', 'fights.js', 'games.js', 'live.js', 'match.js', 'periods.js', 'profile.js', 'settings.js', 'tabs.js', 'tooltip.js', 'video.js']
  for (const script of scripts) {
    const { status, body } = await ask(`/${script}`)
    assert.equal(status, 200, script)
    for (const [, imported] of body.toString().matchAll(/from '\.\/([\w-]+\.js)'/g)) assert.ok(scripts.includes(imported!), `${script} loads ${imported}`)
  }
})

test('settings are read and changed by the page only', async t => {
  const { ask, json, dataDir, origin } = await setUp(t)
  const { freeBytes, ...view } = await json('/api/settings')
  assert.deepEqual(view, { folder: join(dataDir, 'games'), limitGb: 20, onlyEvents: false, allObjectives: false, videos: 1, usedBytes: 1000 })
  assert.ok(freeBytes > 0)
  const body = JSON.stringify({ folder: join(dataDir, 'Vídeos do LoL'), limitGb: 15, onlyEvents: true })
  assert.equal((await ask('/api/settings', { method: 'POST', body })).status, 403)
  assert.equal((await ask('/api/settings', { method: 'POST', body, headers: { Origin: 'http://evil.test' } })).status, 403)
  assert.equal((await json('/api/settings')).limitGb, 20)
  assert.equal((await ask('/api/settings', { method: 'POST', body, headers: { Origin: origin } })).status, 200)
  const changed = await json('/api/settings')
  assert.deepEqual([changed.folder, changed.limitGb, changed.onlyEvents, changed.videos], [join(dataDir, 'Vídeos do LoL'), 15, true, 1])
  assert.equal((await json('/api/games'))[0].hasVideo, true)
  assert.equal((await ask(`/video/${id}/1`)).body.length, 1000)
  for (const bad of ['', '{', 'null', '[]', '{"folder":"x","limitGb":20}', JSON.stringify({ folder: dataDir, limitGb: 1 })]) {
    const answer = await ask('/api/settings', { method: 'POST', body: bad, headers: { Origin: origin } })
    assert.equal(answer.status, 400, bad)
    assert.ok(answer.body.length > 0)
  }
  assert.ok(!JSON.stringify(await json('/api/settings')).includes('secret'))
})

test('the setting for objectives counts at once, also for earlier games', async t => {
  const { store, json, ask, dataDir, origin } = await setUp(t)
  await store.updateRecord(id, record => ({ ...record, events: [...record.events, { EventID: 2, EventName: 'BaronKill', EventTime: 32, KillerName: 'Friend', Assisters: [] }] }))
  const tags = async () => (await json(`/api/games/${id}`)).bookmarks.flatMap((bookmark: { readonly tags: readonly { readonly label: string; readonly notAssisted?: true }[] }) => bookmark.tags.map(tag => [tag.label, tag.notAssisted]))
  assert.deepEqual(await tags(), [['Killed Ahri', undefined]])
  const body = JSON.stringify({ folder: join(dataDir, 'games'), limitGb: 20, allObjectives: true })
  assert.equal((await ask('/api/settings', { method: 'POST', body, headers: { Origin: origin } })).status, 200)
  assert.deepEqual(await tags(), [['Killed Ahri', undefined], ['Baron', true]])
})

test('a kill of a recorded match says who did which damage', async t => {
  const { store, json } = await setUp(t)
  const match = JSON.parse(await readFile(new URL('./fixtures/match-detail.json', import.meta.url), 'utf8'))
  const [me, victim] = [match.participantIdentities[0], match.participantIdentities[9]]
  await store.saveMatch(1, { puuid: me.player.puuid, match: { ...match, gameId: 1 } })
  await store.updateRecord(id, record => ({ ...record, events: [{ EventID: 1, EventName: 'ChampionKill', EventTime: 30, KillerName: 'Tester', VictimName: victim.player.gameName }] }))
  const tagOf = async () => (await json(`/api/games/${id}`)).bookmarks[0].tags[0]
  assert.equal((await tagOf()).fight, undefined)
  await store.saveDamage(1, { info: { frames: [{ events: [{ type: 'CHAMPION_KILL', timestamp: 29980, killerId: me.participantId, victimId: victim.participantId,
    victimDamageReceived: [{ basic: false, magicDamage: 70, physicalDamage: 0, trueDamage: 0, participantId: me.participantId, spellName: 'taliyahq', spellSlot: 0, type: 'OTHER' }] }] }] } })
  const { fight } = await tagOf()
  assert.deepEqual([fight.isDuel, fight.received.length, fight.received[0].isMe, fight.received[0].total, fight.received[0].spells[0].name], [true, 1, true, 70, 'Q'])
})

test('the profile, with and without what the League client says', async t => {
  const { json, store } = await setUp(t)
  const empty = await json('/api/profile')
  assert.equal(empty.account, null)
  assert.deepEqual(empty.recent, await json('/api/games'))
  await store.saveProfile({ savedAt: 1, summoner: { gameName: 'Tester' }, look: null, ranked: null, mastery: null })
  assert.equal((await json('/api/profile')).account.name, 'Tester')
})

test('the pictures of the profile, and nothing else beside them', async t => {
  const { ask, store } = await setUp(t)
  await store.saveAsset('profile-icon-505.jpg', Buffer.from('icon'))
  await store.saveAsset('profile-background-254048.jpg', Buffer.from('skin'))
  await store.saveProfile({ savedAt: 1, summoner: null, look: null, ranked: null, mastery: null })
  for (const [path, content] of [['/assets/profile-icon/505.jpg', 'icon'], ['/assets/profile-background/254048.jpg', 'skin']] as const) {
    const answer = await ask(path)
    assert.deepEqual([answer.status, answer.headers['content-type'], answer.body.toString()], [200, 'image/jpeg', content], path)
  }
  for (const path of ['/assets/profile-icon/1.jpg', '/assets/profile-icon/505.png', '/assets/profile-icon/../profile.json', '/assets/champion/505.jpg', '/profile.json']) assert.equal((await ask(path)).status, 404, path)
})
