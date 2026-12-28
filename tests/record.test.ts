import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isRecordId, isVideoName, toRecordId, videoName } from '../src/calc/record.ts'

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
