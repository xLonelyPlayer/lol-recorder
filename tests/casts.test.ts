import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findCasts, findKnown, readCooldown } from '../web/casts.js'

type Color = readonly [red: number, green: number, blue: number]
/** An icon of 100 pixels. The rest is dark gray. The colors are from recordings. */
const icon = (...parts: readonly (readonly [count: number, color: Color])[]) => {
  const colors = parts.flatMap(([count, color]) => Array.from({ length: count }, () => color))
  return Uint8ClampedArray.from(Array.from({ length: 100 }, (_, i) => [...(colors[i] ?? [40, 40, 40]), 255]).flat())
}
const cooldown: Color = [15, 72, 113]
const ghost: Color = [25, 125, 192]
const flash: Color = [190, 170, 60]
const taliyahR: Color = [200, 110, 50]
const blocked: Color = [150, 10, 12]

test('a cooldown is the part of the icon with its dark blue', () => {
  assert.equal(readCooldown(icon([65, cooldown], [20, [255, 255, 255]])), 0.65)
  for (const ready of [ghost, flash, taliyahR]) assert.equal(readCooldown(icon([100, ready])), 0, String(ready))
})

test('a black picture and the red of a blocked spell say nothing', () => {
  assert.equal(readCooldown(icon([100, [5, 5, 5]])), null)
  assert.equal(readCooldown(icon([12, blocked], [60, cooldown])), null)
})

/** One sample each second for one spell, the other two are ready. */
const samples = (slot: 'D' | 'F' | 'R', ...values: readonly (number | null)[]) => values.map((value, i) => ({ atMs: i * 1000, D: 0, F: 0, R: 0, [slot]: value }))
const timesOf = (...values: readonly (number | null)[]) => findCasts(samples('R', ...values)).map(({ atMs }: { atMs: number }) => atMs)

test('a cast is a cooldown that starts and stays', () => {
  assert.deepEqual(findCasts(samples('D', 0, 0, 0.67, 0.68, 0.66, 0.67, 0.65)), [{ slot: 'D', atMs: 1000 }])
  assert.deepEqual(timesOf(0.12, 0.64, 0.61), [0]) // Ghost, at the end of a fight
  assert.deepEqual(timesOf(0, 0, 0), [])
  assert.deepEqual(timesOf(0.6, 0.59, 0.58, 0.57), []) // cast before the fight
  assert.deepEqual(timesOf(0.03, 0, 0, 0), []) // ready again
  assert.deepEqual(timesOf(), [])
})

test('a lockout of a few seconds is not a cast, also when it starts again', () => {
  assert.deepEqual(timesOf(0, 0.73, 0.6, 0.49, 0.35, 0, 0), [])
  assert.deepEqual(timesOf(0, 0.71, 0.7, 0.72, 0.71, 0.56), [])
})

test('a spell that was blocked is a cast only when it was ready before', () => {
  assert.deepEqual(timesOf(0, null, null, 0.61, 0.6), [0])
  assert.deepEqual(timesOf(0.62, null, 0.61, 0.6), [])
})

test('casts of all spells are in order', () => {
  const both = samples('F', 0, 0, 0.63, 0.62).map((sample, i) => ({ ...sample, R: [0, 0.6, 0.6, 0.6][i]! }))
  assert.deepEqual(findCasts(both), [{ slot: 'R', atMs: 0 }, { slot: 'F', atMs: 1000 }])
})

test('casts that were read before are found by their range, whatever other ranges there are now', () => {
  const [first, third] = [[{ slot: 'R', atMs: 15000 }], [{ slot: 'D', atMs: 95000 }]]
  const known = { ranges: [{ startMs: 10000, endMs: 20000 }, { startMs: 40000, endMs: 60000 }, { startMs: 90000, endMs: 99000.5 }], casts: [first, [], third] }
  const find = (startMs: number, endMs: number) => findKnown(known, { startMs, endMs })
  assert.deepEqual([find(90000, 99000.5), find(10000, 20000), find(40000, 60000)], [third, first, []])
  for (const [startMs, endMs] of [[10000, 21000], [9000, 20000], [70000, 80000]] as const) assert.equal(find(startMs, endMs), undefined, String(startMs))
})
