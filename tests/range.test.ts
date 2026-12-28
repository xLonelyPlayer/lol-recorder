import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRange } from '../src/calc/range.ts'

test('ranges', () => {
  assert.equal(parseRange(undefined, 1000), 'whole')
  assert.deepEqual(parseRange('bytes=0-', 1000), { start: 0, end: 999 })
  assert.deepEqual(parseRange('bytes=-500', 1000), { start: 500, end: 999 })
  assert.deepEqual(parseRange('bytes=-5000', 1000), { start: 0, end: 999 })
  assert.deepEqual(parseRange('bytes=900-5000', 1000), { start: 900, end: 999 })
  assert.deepEqual(parseRange('bytes=5-5', 1000), { start: 5, end: 5 })
  for (const bad of ['bytes=1000-', 'bytes=5-2', 'bytes=a-b', 'bytes=0-1,5-6', 'bytes=-', 'bytes=-0', 'items=0-1', '']) assert.equal(parseRange(bad, 1000), 'invalid', bad)
  assert.equal(parseRange('bytes=0-', 0), 'invalid')
})
