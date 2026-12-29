import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { copyFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { defaults } from '../src/data/defaults.ts'
import { createObs } from '../src/io/obs.ts'
import { temporaryFolder } from './helpers.ts'

test('an OBS that runs but does not answer is ended before a new one starts', { timeout: 30000 }, async t => {
  const obsDir = await temporaryFolder(t)
  const programFolder = join(obsDir, 'bin', '64bit')
  await mkdir(programFolder, { recursive: true })
  // Node itself plays the hung OBS. It also ends at once when started with the options of OBS.
  await copyFile(process.execPath, join(programFolder, 'obs64.exe'))
  const hung = spawn(join(programFolder, 'obs64.exe'), ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  const ended = once(hung, 'exit')
  try {
    await once(hung, 'spawn')
    const obs = createObs({ ...defaults, recordingsDirs: [], obsDir, obsPort: 1, obsPassword: 'x' }, { startMs: 500, closeMs: 500 })
    await assert.rejects(obs.start(), /OBS: start took longer/)
    assert.notEqual(hung.exitCode ?? hung.signalCode, null, 'the hung process is still running')
  } finally {
    hung.kill()
    await ended // Windows cannot delete the folder while the program runs
  }
})

type Reply = { readonly code?: number; readonly data?: object }

/** Plays the WebSocket server of OBS. Messages of these tests are shorter than 126 bytes in, and 64 kB out. */
const startFakeObs = async (t: TestContext, reply: (requestType: string) => Reply): Promise<number> => {
  const server = createServer().on('upgrade', (request, socket) => {
    const send = (message: object) => {
      const text = Buffer.from(JSON.stringify(message))
      socket.write(Buffer.concat([Buffer.from([0x81, 126, text.length >> 8, text.length & 255]), text]))
    }
    const accept = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
    send({ op: 0, d: {} })
    socket.on('error', () => undefined).on('data', (frame: Buffer) => {
      if (frame[0] !== 0x81) return
      const { op, d } = JSON.parse(Buffer.from(frame.subarray(6, 6 + (frame[1]! & 127)).map((byte, at) => byte ^ frame[2 + at % 4]!)).toString())
      if (op === 1) return send({ op: 2, d: {} })
      const { code, data } = reply(d.requestType)
      send({ op: 7, d: { requestType: d.requestType, requestId: d.requestId, requestStatus: { result: !code, code: code ?? 100 }, responseData: data } })
    })
    t.after(() => socket.destroy())
  })
  await once(server.listen(0, '127.0.0.1'), 'listening')
  t.after(() => server.close())
  return (server.address() as AddressInfo).port
}

test('waits until OBS has loaded its scenes', { timeout: 10000 }, async t => {
  const asked: string[] = []
  const obsPort = await startFakeObs(t, requestType => {
    asked.push(requestType)
    if (asked.length <= 2) return { code: 207 } // not ready
    return { data: { scenes: [{ sceneName: 'game' }], inputs: [{ inputName: 'game-window' }, { inputName: 'game-audio' }] } }
  })
  await createObs({ ...defaults, recordingsDirs: [], obsDir: '', obsPort, obsPassword: 'x' }).start()
  assert.equal(asked.at(-1), 'SetCurrentProgramScene')
})

test('another problem of OBS is reported at once', { timeout: 10000 }, async t => {
  const obsPort = await startFakeObs(t, () => ({ code: 500 }))
  await assert.rejects(createObs({ ...defaults, recordingsDirs: [], obsDir: '', obsPort, obsPassword: 'x' }).start(), /GetSceneList failed \(500\)/)
})
