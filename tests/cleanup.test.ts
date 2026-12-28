import assert from 'node:assert/strict'
import { test } from 'node:test'
import { videosToDelete } from '../src/calc/cleanup.ts'

const video = (id: string, bytes: number, file = 'video-1.mp4') => ({ id, file, bytes })
const none = new Set<string>()

test('exactly at the limit nothing is deleted', () =>
  assert.deepEqual(videosToDelete([video('a', 200), video('b', 100)], none, 300), { remove: [], overLimit: false }))

test('the oldest go first, until the rest fits', () =>
  assert.deepEqual(videosToDelete([video('c', 100), video('a', 100), video('b', 100), video('d', 100)], none, 250),
    { remove: [{ id: 'a', file: 'video-1.mp4' }, { id: 'b', file: 'video-1.mp4' }], overLimit: false }))

test('kept games are skipped', () =>
  assert.deepEqual(videosToDelete([video('a', 100), video('b', 100), video('c', 100)], new Set(['a', 'c']), 200),
    { remove: [{ id: 'b', file: 'video-1.mp4' }], overLimit: false }))

test('when kept games alone are too large, the rest is deleted and it says so', () =>
  assert.deepEqual(videosToDelete([video('a', 200), video('b', 10)], new Set(['a']), 100),
    { remove: [{ id: 'b', file: 'video-1.mp4' }], overLimit: true }))
