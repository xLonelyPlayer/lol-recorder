import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findCurrent, toNewTime } from '../web/video.js'

const press = (key: string, seconds: number, held: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) =>
  toNewTime({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...held }, seconds)
const frameAt = (seconds: number | null) => Math.floor(seconds! * 60)

test('the arrow keys move 5 seconds', () =>
  assert.deepEqual([press('ArrowLeft', 60), press('ArrowRight', 60)], [55, 65]))

test('with Ctrl they move one frame, from anywhere inside a frame', () => {
  for (const inside of [0, 0.3, 0.99]) {
    assert.equal(frameAt(press('ArrowRight', (600 + inside) / 60, { ctrlKey: true })), 601, `${inside}`)
    assert.equal(frameAt(press('ArrowLeft', (600 + inside) / 60, { ctrlKey: true })), 599, `${inside}`)
  }
})

test('many steps in a row skip no frame and repeat none', () => {
  // Every start of a frame, because 3.35 * 60 is a little less than 201.
  for (let frame = 1; frame < 5000; frame++) assert.equal(frameAt(press('ArrowRight', frame / 60, { ctrlKey: true })), frame + 1)
  const walk = Array.from({ length: 200 }).reduce<number>(seconds => press('ArrowRight', seconds, { ctrlKey: true })!, 3.35)
  assert.equal(frameAt(walk), 401)
})

test('other keys and other shortcuts stay with the browser', () => {
  for (const key of ['ArrowUp', ' ', 'a', 'constructor']) assert.equal(press(key, 60), null, key)
  for (const held of ['altKey', 'shiftKey', 'metaKey']) assert.equal(press('ArrowLeft', 60, { [held]: true }), null, held)
})

const event = (label: string, atMs: number) => ({ label, atMs })
/** Two kills 6 seconds apart, a long pause, then a dragon and a turret that fell at the same moment. */
const marks = [
  { startMs: 10_000, endMs: 39_000, tags: [event('first kill', 25_000), event('second kill', 31_000)] },
  { startMs: 85_000, endMs: 108_000, tags: [event('dragon', 100_000), event('turret', 100_000)] },
]
const currentAt = (ms: number) => {
  const current = findCurrent(marks, ms)
  return current && `${current.isPlaying ? 'now' : 'next'}: ${current.tag.label}`
}

test('the current event is the nearest one of the group that plays', () =>
  assert.deepEqual([10_000, 25_000, 27_999, 28_000, 38_999].map(currentAt),
    ['now: first kill', 'now: first kill', 'now: first kill', 'now: second kill', 'now: second kill']))

test('between two groups it is the next event, not playing yet', () =>
  assert.deepEqual([0, 9_999, 39_000, 84_999].map(currentAt), ['next: first kill', 'next: first kill', 'next: dragon', 'next: dragon']))

test('of two events at the same moment, the second one takes over when it happens', () =>
  assert.deepEqual([85_000, 99_999, 100_000].map(currentAt), ['now: dragon', 'now: dragon', 'now: turret']))

test('after the last group and in a video without events there is none', () => {
  assert.equal(currentAt(108_000), null)
  assert.equal(findCurrent([], 0), null)
})

test('groups without a gap, as in a video of only events, follow each other directly', () => {
  const cut = [{ startMs: 0, endMs: 23_000, tags: [event('kill', 15_000)] }, { startMs: 23_000, endMs: 46_000, tags: [event('death', 38_000)] }]
  assert.equal(findCurrent(cut, 22_999)?.tag.label, 'kill')
  assert.deepEqual([findCurrent(cut, 23_000)?.tag.label, findCurrent(cut, 23_000)?.isPlaying], ['death', true])
})
