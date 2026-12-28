import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextSession, recordToAdopt, recordToContinue, type Observation, type SessionState } from '../src/calc/session.ts'
import { emptyRecord } from './helpers.ts'

const now = 1_000_000
const limits = { minFreeBytes: 10e9 }
const quiet: Observation = { now, clientUp: true, gameAnswers: false, recordable: false, obs: 'ready', freeBytes: 500e9 }
const game = { gameAnswers: true, recordable: true }
const idle: SessionState = { phase: 'idle' }
const open: SessionState = { phase: 'clientOpen', clientGoneSince: null, obsStartedAt: now - 60000 }
const recording: SessionState = { phase: 'recording', lastAnswerAt: now - 1000 }
const finishing: SessionState = { phase: 'finishing' }

const rows: readonly [string, SessionState, Partial<Observation>, SessionState['phase'], readonly string[]][] = [
  ['idle, nothing happens', idle, { clientUp: false, obs: 'down' }, 'idle', []],
  ['idle, client opens', idle, { obs: 'down' }, 'clientOpen', ['startObs']],
  ['idle, game already runs without a client', idle, { clientUp: false, obs: 'down', ...game }, 'clientOpen', ['startObs']],
  ['idle, OBS still records from before an app crash', idle, { clientUp: false, obs: 'recording' }, 'recording', ['adoptRecording']],
  ['open, OBS down, 9 s after its last start', { ...open, obsStartedAt: now - 9000 }, { obs: 'down' }, 'clientOpen', []],
  ['open, OBS down, 10 s after its last start', { ...open, obsStartedAt: now - 10000 }, { obs: 'down' }, 'clientOpen', ['startObs']],
  ['open, game starts', open, game, 'recording', ['startRecording']],
  ['open, game runs and OBS already records', open, { ...game, obs: 'recording' }, 'recording', ['adoptRecording']],
  ['open, OBS records but the game is over', open, { obs: 'recording' }, 'recording', ['adoptRecording']],
  ['open, game starts, 9 GB free', open, { ...game, freeBytes: 9e9 }, 'clientOpen', []],
  ['open, spectated game', open, { gameAnswers: true }, 'clientOpen', []],
  ['open, client gone for 29 s', { ...open, clientGoneSince: now - 29000 }, { clientUp: false }, 'clientOpen', []],
  ['open, client gone for 30 s', { ...open, clientGoneSince: now - 30000 }, { clientUp: false }, 'idle', ['stopObs']],
  ['recording, all well', recording, { ...game, obs: 'recording' }, 'recording', []],
  ['recording, answer in an unknown shape', recording, { gameAnswers: true, obs: 'recording' }, 'recording', []],
  ['recording, silent for 9 s', { ...recording, lastAnswerAt: now - 9000 }, { obs: 'recording' }, 'recording', []],
  ['recording, silent for 10 s', { ...recording, lastAnswerAt: now - 10000 }, { obs: 'recording' }, 'finishing', ['finishRecording']],
  ['recording, OBS crashed', recording, { ...game, obs: 'down' }, 'recording', ['startObs']],
  ['recording, OBS is back', recording, { ...game, obs: 'ready' }, 'recording', ['startNextPart']],
  ['recording, OBS crashed and the game is silent', recording, { obs: 'down' }, 'recording', []],
  ['finishing, OBS has stopped', finishing, { obs: 'ready' }, 'clientOpen', []],
  ['finishing, OBS is gone', finishing, { obs: 'down' }, 'clientOpen', []],
  ['finishing, OBS still records', finishing, { obs: 'recording' }, 'finishing', ['finishRecording']],
]
for (const [name, state, seen, phase, commands] of rows) test(name, () => {
  const next = nextSession(state, { ...quiet, ...seen }, limits)
  assert.equal(next.state.phase, phase)
  assert.deepEqual(next.commands, commands)
})

test('any answer resets the silence timer, readable or not', () =>
  assert.deepEqual(nextSession(recording, { ...quiet, gameAnswers: true, obs: 'recording' }, limits).state, { phase: 'recording', lastAnswerAt: now }))

test('low disk space gives a warning, except when a recording already runs', () => {
  assert.deepEqual(nextSession(open, { ...quiet, ...game, freeBytes: 9e9 }, limits).warnings, ['lowDisk'])
  assert.deepEqual(nextSession(open, { ...quiet, ...game }, limits).warnings, [])
  assert.deepEqual(nextSession(open, { ...quiet, ...game, obs: 'recording', freeBytes: 9e9 }, limits).commands, ['adoptRecording'])
})

test('the client-gone timer starts once and is cleared when the client returns', () => {
  const gone = nextSession(open, { ...quiet, clientUp: false }, limits).state
  assert.deepEqual(gone, { ...open, clientGoneSince: now })
  assert.deepEqual(nextSession(gone, { ...quiet, now: now + 5000, clientUp: false }, limits).state, gone)
  assert.deepEqual(nextSession(gone, { ...quiet, now: now + 5000 }, limits).state, open)
})

test('continues only a record with the same known game ID', () => {
  const records = [{ ...emptyRecord, id: 'b', gameId: 7 }, { ...emptyRecord, id: 'a', gameId: null }]
  assert.equal(recordToContinue(records, 7), 'b')
  assert.equal(recordToContinue(records, 8), null)
  assert.equal(recordToContinue(records, null), null)
})

test('adopts the newest unfinished record, but not one of another game', () => {
  const records = [{ ...emptyRecord, id: 'c', finished: true }, { ...emptyRecord, id: 'b', gameId: 7 }, { ...emptyRecord, id: 'a', gameId: 8 }]
  assert.equal(recordToAdopt(records, 7), 'b')
  assert.equal(recordToAdopt(records, null), 'b')
  assert.equal(recordToAdopt([{ ...emptyRecord, id: 'b', gameId: null }], 7), 'b')
  assert.equal(recordToAdopt(records, 8), null)
  assert.equal(recordToAdopt([], 7), null)
})
