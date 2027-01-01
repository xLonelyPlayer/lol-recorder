import assert from 'node:assert/strict'
import { test } from 'node:test'
import { afterClosing, noTabs, parseTabs, toShownTabs, withoutTab, withPlace, withTab } from '../web/tabs.js'

const rows = [{ key: 'a', champion: 'Taliyah', result: 'win' }, { key: 'b', champion: 'Senna', result: 'unknown' }]
const empty = (key: string) => ({ key, playerId: null, seconds: {} })
const tabs = { hasHistory: true, matches: [empty('a'), empty('b')] }

test('opens each tab once, a new match at the right end', () => {
  assert.deepEqual(withTab(withTab(noTabs, 'a'), 'a'), { hasHistory: false, matches: [empty('a')] })
  assert.deepEqual(withTab(tabs, 'c').matches.map(({ key }: { key: string }) => key), ['a', 'b', 'c'])
  assert.deepEqual(withTab(noTabs, 'history'), { hasHistory: true, matches: [] })
  assert.deepEqual(withTab(noTabs, ''), noTabs)
  assert.deepEqual(noTabs, { hasHistory: false, matches: [] })
})

test('closing shows the right neighbour, else the left one', () => {
  const shown = toShownTabs(tabs, rows, 'a')
  assert.equal(afterClosing(shown, 'a'), 'b')
  assert.equal(afterClosing(shown, 'b'), 'a')
  assert.equal(afterClosing(shown, 'history'), 'a')
  assert.equal(afterClosing(toShownTabs({ hasHistory: true, matches: [] }, [], 'history'), 'history'), '')
})

test('closing never shows a tab that is hidden, because its game is not in the list', () => {
  const withHidden = { hasHistory: true, matches: [empty('gone'), empty('b')] }
  assert.equal(afterClosing(toShownTabs(withHidden, rows, 'b'), 'b'), 'history')
})

test('closes a match and the match history, never the profile', () => {
  assert.deepEqual(withoutTab(tabs, 'a'), { hasHistory: true, matches: [empty('b')] })
  assert.deepEqual(withoutTab(tabs, 'history'), { hasHistory: false, matches: tabs.matches })
  assert.deepEqual(withoutTab(tabs, ''), tabs)
})

test('remembers the player and the position of each video in a match', () => {
  const place = { playerId: 4, seconds: { 1: 90.5, 2: 0 } }
  assert.deepEqual(withPlace(tabs, 'b', place), { hasHistory: true, matches: [empty('a'), { key: 'b', ...place }] })
  assert.deepEqual(withPlace(tabs, 'x', place), tabs)
})

test('the running game has a tab while it runs and while it is open, and never a tab of a match', () => {
  const addresses = (address: string, isLive?: boolean) => toShownTabs(noTabs, rows, address, isLive).map((tab: { address: string }) => tab.address)
  assert.deepEqual(addresses('', true), ['', 'live'])
  assert.deepEqual(addresses('live'), ['', 'live'])
  assert.deepEqual(addresses(''), [''])
  assert.equal(withTab(noTabs, 'live'), noTabs)
})

test('titles, and what can be closed', () => assert.deepEqual(toShownTabs(tabs, rows, ''), [
  { address: '', title: 'Profile', canClose: false },
  { address: 'history', title: 'Match history', canClose: true },
  { address: 'a', title: 'Taliyah, Win', canClose: true },
  { address: 'b', title: 'Senna', canClose: true },
]))

test('a game that is not in the list has no tab, unless it is the open one', () => {
  const addresses = (address: string) => toShownTabs(tabs, [], address).map((tab: { address: string }) => tab.address)
  assert.deepEqual(addresses(''), ['', 'history'])
  assert.deepEqual(addresses('b'), ['', 'history', 'b'])
  assert.equal(toShownTabs(tabs, [], 'b').at(-1).title, 'Match')
})

test('the stored tabs come back, and what cannot be read is left out', () => {
  assert.deepEqual(parseTabs(JSON.stringify(withPlace(tabs, 'a', { playerId: 4, seconds: { 1: 90 } }))), withPlace(tabs, 'a', { playerId: 4, seconds: { 1: 90 } }))
  for (const bad of [null, '', 'x', 'null', '[]', '{"matches":5}']) assert.deepEqual(parseTabs(bad), noTabs, String(bad))
  assert.deepEqual(parseTabs('{"hasHistory":true,"matches":[null,{"key":5},{"key":""},{"key":"a"},{"key":"b","playerId":"x","seconds":{"1":"y","2":3}}]}'),
    { hasHistory: true, matches: [empty('a'), { key: 'b', playerId: null, seconds: { 2: 3 } }] })
})
