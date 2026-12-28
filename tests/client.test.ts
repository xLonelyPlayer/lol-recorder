import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:https'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { parseGameId, parseLockfile } from '../src/calc/client-answers.ts'
import { createClient } from '../src/io/client.ts'
import { createGame } from '../src/io/game.ts'
import { getLocal } from '../src/io/local-https.ts'
import { certificate } from './certificate.ts'
import { temporaryFolder } from './helpers.ts'

type Handler = Parameters<typeof createServer>[1]
const serve = async (t: TestContext, handler: Handler): Promise<number> => {
  const server: Server = createServer(certificate, handler)
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready))
  t.after(() => { server.closeAllConnections(); server.close() })
  return (server.address() as AddressInfo).port
}

test('parseLockfile', () => {
  assert.deepEqual(parseLockfile('LeagueClient:1234:50001:secret:https'), { port: 50001, password: 'secret' })
  for (const bad of ['', 'LeagueClient:1234', 'LeagueClient:1234:port:secret:https', 'LeagueClient:1234:50001::https']) assert.equal(parseLockfile(bad), null, bad)
})

test('the game ID counts only during a game, because the client keeps the old one', () => {
  const session = (phase: string, gameId: unknown = 7) => ({ phase, gameData: { gameId } })
  for (const phase of ['GameStart', 'InProgress', 'Reconnect']) assert.equal(parseGameId(session(phase)), 7)
  for (const phase of ['Lobby', 'Matchmaking', 'ChampSelect', 'EndOfGame', 'None']) assert.equal(parseGameId(session(phase)), null)
  for (const bad of [null, {}, session('InProgress', 0), session('InProgress', '7')]) assert.equal(parseGameId(bad), null)
})

test('getLocal returns status and body, and sends the login', async t => {
  const port = await serve(t, (request, response) => { response.statusCode = 404; response.end(request.headers.authorization) })
  const answer = await getLocal(port, '/x', 'riot:secret')
  assert.equal(answer?.status, 404)
  assert.equal(answer?.body.toString(), `Basic ${Buffer.from('riot:secret').toString('base64')}`)
})

test('getLocal gives null after 2 s without an answer', async t => {
  const port = await serve(t, () => undefined)
  const from = Date.now()
  assert.equal(await getLocal(port, '/'), null)
  assert.ok(Date.now() - from < 3000)
})

test('getLocal gives null when an answer stops half way', async t => {
  const port = await serve(t, (_, response) => { response.writeHead(200, { 'content-length': '100' }); response.write('half') })
  assert.equal(await getLocal(port, '/'), null)
})

test('game: 200 counts as an answer even with invalid JSON, 404 does not', async t => {
  let status = 200
  const port = await serve(t, (_, response) => { response.statusCode = status; response.end('{ broken') })
  assert.deepEqual(await createGame(port).read(), { answers: true, body: null })
  status = 404
  assert.deepEqual(await createGame(port).read(), { answers: false, body: null })
})

test('client: a leftover lockfile without a running client counts as closed', async t => {
  const folder = await temporaryFolder(t)
  const client = createClient(folder)
  assert.equal(await client.isUp(), false)
  const port = await serve(t, (request, response) => {
    if (request.headers.authorization !== `Basic ${Buffer.from('riot:secret').toString('base64')}`) response.statusCode = 401
    response.end(request.url === '/lol-gameflow/v1/session' ? JSON.stringify({ phase: 'InProgress', gameData: { gameId: 42 } }) : '"Lobby"')
  })
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'lockfile'), `LeagueClient:1:${port}:secret:https`)
  assert.equal(await client.isUp(), true)
  assert.equal(await client.gameId(), 42)
  await writeFile(join(folder, 'lockfile'), `LeagueClient:1:${port}:wrong:https`)
  assert.equal(await client.isUp(), false)
  assert.equal(await client.get('/lol-gameflow/v1/session'), null)
  await writeFile(join(folder, 'lockfile'), 'LeagueClient:1:1:secret:https')
  assert.equal(await client.isUp(), false)
  assert.equal(await client.gameId(), null)
})
