import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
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
    const obs = createObs({ ...defaults, obsDir, obsPort: 1, obsPassword: 'x' }, { startMs: 500, closeMs: 500 })
    await assert.rejects(obs.start(), /OBS: start took longer/)
    assert.notEqual(hung.exitCode ?? hung.signalCode, null, 'the hung process is still running')
  } finally {
    hung.kill()
    await ended // Windows cannot delete the folder while the program runs
  }
})
