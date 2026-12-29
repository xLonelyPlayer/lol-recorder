import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { boxesIn } from '../src/calc/mp4.ts'
import { defaults, type Settings } from '../src/data/defaults.ts'
import { createCapture } from '../src/io/capture.ts'
import { temporaryFolder } from './helpers.ts'
import { piecesFile } from './mp4-file.ts'

const settings: Settings = { ...defaults, recordingsDirs: [], obsDir: '', obsPassword: '' }
let pipes = 0
const newPipe = () => `lol-recorder-test-${process.pid}-${++pipes}`

/** Plays the recording program: one line in, one line out. */
const setUp = async (t: TestContext, answer: (words: readonly string[]) => string | null) => {
  const [pipe, folder] = [newPipe(), await temporaryFolder(t)]
  const asked: string[] = []
  const logged: string[] = []
  const server = createServer(socket => socket.on('error', () => undefined).setEncoding('utf8').on('data', line => {
    asked.push(String(line).trimEnd())
    const reply = answer(asked.at(-1)!.split('\t'))
    if (reply !== null) socket.end(`${reply}\n`)
  }))
  await once(server.listen(`\\\\.\\pipe\\${pipe}`), 'listening')
  t.after(() => server.close())
  const video = join(folder, 'video-1.mp4')
  await writeFile(video, piecesFile({ seconds: 3 }))
  const capture = createCapture(settings, async message => { logged.push(message) }, { pipe, limits: { answerMs: 300, startMs: 500, closeMs: 500 } })
  const isComplete = async () => boxesIn(await readFile(video)).at(-1)!.type === 'moov'
  return { capture, asked, logged, folder, video, isComplete }
}

test('a recording is started, followed and completed', async t => {
  let state = 'ready'
  const { capture, asked, folder, video, isComplete } = await setUp(t, ([word, path]) => {
    if (word === 'status') return state
    state = word === 'start' ? 'recording\t1234' : 'ready'
    return word === 'finish' ? `ok\t${video}` : `ok\t${path ?? ''}`
  })
  assert.deepEqual(await capture.status(), { state: 'ready', videoMs: 0 })
  await capture.start() // it runs already
  await capture.startPart(folder, 1)
  assert.deepEqual(await capture.status(), { state: 'recording', videoMs: 1234 })
  assert.equal(await isComplete(), false)
  await capture.finishPart()
  assert.equal(await isComplete(), true)
  assert.deepEqual(asked.filter(line => line !== 'status'), [`start\t${video}`, 'finish'])
})

test('a recording that broke off is completed and reported once, and the next one can start', async t => {
  let failed = true
  const { capture, logged, video, isComplete } = await setUp(t, () => { const now = failed; failed = false; return now ? `failed\t${video}\tThe encoder failed` : 'ready' })
  assert.deepEqual(await capture.status(), { state: 'ready', videoMs: 0 })
  assert.equal(await isComplete(), true)
  await capture.status()
  assert.deepEqual(logged, ['The recording broke off: The encoder failed'])
})

test('a program that does not answer counts as down', { timeout: 10000 }, async t => {
  const { capture } = await setUp(t, () => null)
  assert.deepEqual(await capture.status(), { state: 'down', videoMs: 0 })
  const nobody = createCapture(settings, async () => undefined, { pipe: newPipe() })
  assert.deepEqual(await nobody.status(), { state: 'down', videoMs: 0 })
})

test('a problem of the program is an error with its words', async t => {
  const { capture, folder } = await setUp(t, () => 'error\tThe game has no window')
  await assert.rejects(capture.startPart(folder, 1), /^Error: The game has no window$/)
})

test('a picture arrives as a file', async t => {
  const { capture, asked } = await setUp(t, () => `ok\t${Buffer.from('BM picture').toString('base64')}`)
  assert.equal(Buffer.from(await capture.picture({ width: 32, height: 18 }, 'bmp')).toString(), 'BM picture')
  assert.deepEqual(asked, ['picture\t32\t18\tbmp'])
})

test('the real program compiles, says that there is no game, and ends', { timeout: 60000 }, async t => {
  const folder = await temporaryFolder(t)
  const capture = createCapture(settings, async () => undefined, { pipe: newPipe(), windowClass: 'NoSuchWindow' })
  t.after(() => capture.stop())
  assert.equal((await capture.status()).state, 'down')
  await capture.start()
  assert.equal((await capture.status()).state, 'ready')
  await assert.rejects(capture.startPart(folder, 1), /The game has no window/)
  assert.equal((await capture.status()).state, 'ready')
  await capture.stop()
  assert.equal((await capture.status()).state, 'down')
})
