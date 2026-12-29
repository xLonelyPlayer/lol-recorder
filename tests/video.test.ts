import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toNewTime } from '../web/video.js'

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
