import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isOwnAddress, toPlace } from '../src/calc/window.ts'

const screen = { x: 0, y: 0, width: 1920, height: 1040 }
const saved = { x: 100, y: 50, width: 1000, height: 700, isMaximized: true }

test('opens in the middle at first and after unreadable data', () => {
  for (const bad of [null, 'x', {}, { ...saved, width: 'wide' }]) assert.deepEqual(toPlace(bad, [screen]), { width: 1360, height: 900, isMaximized: false })
})

test('opens where it was', () => assert.deepEqual(toPlace(saved, [screen]), saved))

test('keeps the size but not the place when that monitor is gone', () => {
  const second = { ...saved, x: 2500 }
  assert.deepEqual(toPlace(second, [screen, { ...screen, x: 1920 }]), second)
  assert.deepEqual(toPlace(second, [screen]), { width: 1000, height: 700, isMaximized: true })
})

test('only the page of the recorder is an own address', () => {
  const page = 'http://127.0.0.1:4747'
  assert.equal(isOwnAddress('http://127.0.0.1:4747/#history', page), true)
  for (const other of ['http://127.0.0.1:4748/', 'https://127.0.0.1:4747/', 'http://127.0.0.1:4747.example.com/', 'file:///C:/x', 'x']) assert.equal(isOwnAddress(other, page), false, other)
})
