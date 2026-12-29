import assert from 'node:assert/strict'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test, type TestContext } from 'node:test'
import { createRiot } from '../src/io/riot.ts'

/** A server in place of Riot. */
const setUp = async (t: TestContext, status: number, body: string) => {
  const asked: IncomingMessage[] = []
  const server = createServer((request, response) => { asked.push(request); response.writeHead(status).end(body) })
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready))
  t.after(() => { server.closeAllConnections(); server.close() })
  return { asked, server, address: () => `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

test('sends the key in a header, never in the address', async t => {
  const { asked, address } = await setUp(t, 200, '{"info":1}')
  assert.deepEqual(await createRiot(async () => ' RGAPI-test\n', address).get('americas', '/lol/x'), { status: 200, body: { info: 1 } })
  assert.equal(asked[0]!.url, '/lol/x')
  assert.equal(asked[0]!.headers['x-riot-token'], 'RGAPI-test')
})

test('without a key nothing is sent', async t => {
  const { asked, address } = await setUp(t, 200, '{}')
  assert.equal(await createRiot(async () => ' ', address).get('americas', '/lol/x'), null)
  assert.equal(asked.length, 0)
})

test('a new key counts from the next request on', async t => {
  const { asked, address } = await setUp(t, 200, '{}')
  let key = 'first'
  const riot = createRiot(async () => key, address)
  await riot.get('americas', '/')
  key = 'second'
  await riot.get('americas', '/')
  assert.deepEqual(asked.map(({ headers }) => headers['x-riot-token']), ['first', 'second'])
})

test('a refusal keeps its status, and what is not JSON has no body', async t => {
  const refused = await setUp(t, 403, '{"status":{}}')
  assert.equal((await createRiot(async () => 'key', refused.address).get('americas', '/'))?.status, 403)
  const odd = await setUp(t, 200, '<html>')
  assert.deepEqual(await createRiot(async () => 'key', odd.address).get('americas', '/'), { status: 200, body: null })
})

test('no connection and a key with odd characters give status 0 instead of an error', async t => {
  const { address, server } = await setUp(t, 200, '{}')
  assert.deepEqual(await createRiot(async () => 'a\nb', address).get('americas', '/'), { status: 0, body: null })
  const closed = address()
  await new Promise(done => { server.close(done); server.closeAllConnections() })
  assert.deepEqual(await createRiot(async () => 'key', () => closed).get('americas', '/'), { status: 0, body: null })
})

test('settings that cannot be read give status 0, because the error could show the key', async () =>
  assert.deepEqual(await createRiot(async () => { throw new Error('... "riotApiKey": "RGAPI') }).get('americas', '/'), { status: 0, body: null }))
