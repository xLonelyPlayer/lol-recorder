import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isRecordId, isVideoName, toRecordId, videoName, withNextPart, withProgress } from '../src/calc/record.ts'
import { parseSnapshot } from '../src/calc/snapshot.ts'
import { emptyRecord } from './helpers.ts'
import { rankedGame } from './ranked-game.ts'

test('a record ID is the local start time', () =>
  assert.equal(toRecordId(Date.parse('2026-12-29T00:04:33Z'), 180), '2026-12-28T21-04-33'))

test('only exact record IDs are accepted', () => {
  assert.ok(isRecordId('2026-12-28T21-04-33'))
  for (const bad of ['', '..', '../2026-12-28T21-04-33', '2026-12-28T21-04-33/..', '2026-12-28T21-04-33\n', '2026-12-28']) assert.equal(isRecordId(bad), false, bad)
})

test('video names', () => {
  assert.equal(videoName(2), 'video-2.mp4')
  assert.ok(isVideoName('video-12.mp4'))
  for (const bad of ['video-1.mp4.exe', 'video-.mp4', 'my-video-1.mp4', 'game.json']) assert.equal(isVideoName(bad), false, bad)
})

test('the next part continues the numbering, and reuses a number that never got video', () => {
  const first = withNextPart({ ...emptyRecord, finished: true })
  assert.deepEqual(first.parts, [{ part: 1, durationMs: 0 }])
  assert.equal(first.finished, false)
  assert.deepEqual(withNextPart(first).parts, [{ part: 1, durationMs: 0 }])
  assert.deepEqual(withNextPart({ ...first, parts: [{ part: 1, durationMs: 5000 }] }).parts, [{ part: 1, durationMs: 5000 }, { part: 2, durationMs: 0 }])
})

test('progress adds a clock sample only while OBS records', () => {
  const snapshot = parseSnapshot(rankedGame.at(-1)!.body)!
  const record = withNextPart(emptyRecord)
  const recorded = withProgress(record, snapshot, 5000)
  assert.deepEqual(recorded.parts, [{ part: 1, durationMs: 5000 }])
  assert.deepEqual(recorded.clock, [{ part: 1, gameTimeSeconds: snapshot.gameTimeSeconds, videoMs: 5000 }])
  assert.equal(recorded.events.length, 88)
  const withoutObs = withProgress(record, snapshot, null)
  assert.deepEqual(withoutObs.clock, [])
  assert.equal(withoutObs.events.length, 88)
  assert.deepEqual(record.clock, [])
})

test('an answer without my player keeps the last known champion and scores', () => {
  const snapshot = parseSnapshot(rankedGame.at(-1)!.body)!
  const known = withProgress(withNextPart(emptyRecord), snapshot, 5000)
  const next = withProgress(known, { ...snapshot, championAlias: '', scores: { kills: 0, deaths: 0, assists: 0, cs: 0 } }, 6000)
  assert.equal(next.championAlias, 'Jinx')
  assert.equal(next.scores.kills, 8)
})

test('a record that began with an unknown answer gets its names from the first readable one', () => {
  const snapshot = parseSnapshot(rankedGame.at(-1)!.body)!
  const filled = withProgress({ ...withNextPart(emptyRecord), myNames: [], gameMode: '' }, snapshot, 5000)
  assert.deepEqual(filled.myNames, snapshot.myNames)
  assert.equal(filled.gameMode, 'CLASSIC')
})

test('keeps the champions of all players, also when one answer has none', () => {
  const snapshot = { ...parseSnapshot(rankedGame.at(-1)!.body)!, playerChampions: { Other: 'Zed' } }
  const known = withProgress(withNextPart(emptyRecord), snapshot, 5000)
  assert.deepEqual(known.playerChampions, { Other: 'Zed' })
  assert.deepEqual(withProgress(known, { ...snapshot, playerChampions: {} }, 6000).playerChampions, { Other: 'Zed' })
})
