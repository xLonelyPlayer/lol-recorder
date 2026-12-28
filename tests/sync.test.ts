import assert from 'node:assert/strict'
import { test } from 'node:test'
import { locate } from '../src/calc/sync.ts'

const at = (gameTimeSeconds: number, videoMs: number, part = 1) => ({ part, gameTimeSeconds, videoMs })
const clock = [at(10, 4000), at(10.5, 5000), at(10.5, 64000), at(11, 64500)] // paused at 10.5 for 59 s
const rounded = (eventTime: number, samples = clock) => { const place = locate(eventTime, samples); return place && { ...place, videoMs: Math.round(place.videoMs) } }

test('event before a pause', () => assert.deepEqual(rounded(10.4), { part: 1, videoMs: 4900 }))
test('event after a pause', () => assert.deepEqual(rounded(10.8), { part: 1, videoMs: 64300 }))
test('no later sample gives null', () => assert.equal(locate(12, clock), null))
test('no samples give null', () => assert.equal(locate(1, []), null))
test('an event during a gap belongs to the next part, before its start', () =>
  assert.deepEqual(rounded(20, [at(11, 64500), at(30, 500, 2)]), { part: 2, videoMs: -9500 }))
