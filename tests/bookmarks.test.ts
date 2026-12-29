import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateBookmarks } from '../src/calc/bookmarks.ts'
import { mergeEvents, parseSnapshot } from '../src/calc/snapshot.ts'
import { defaults } from '../src/data/defaults.ts'
import type { ClockSample, GameEvent, GameRecord } from '../src/data/types.ts'
import { emptyRecord } from './helpers.ts'
import { rankedGame } from './ranked-game.ts'

const rules = defaults
/** Video position equals game time here, so positions are easy to read. */
const clock = (part: number, from: number, to: number, offsetSeconds = 0): readonly ClockSample[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ part, gameTimeSeconds: from + i, videoMs: (from + i - offsetSeconds) * 1000 }))
const record = (events: readonly Partial<GameEvent>[], changes: Partial<GameRecord> = {}): GameRecord => ({
  ...emptyRecord, parts: [{ part: 1, durationMs: 300000 }], clock: clock(1, 0, 300),
  events: events.map((event, EventID) => ({ EventID, EventName: 'ChampionKill', EventTime: 0, ...event })), ...changes,
})
const kill = (EventTime: number, VictimName = 'Ahri') => ({ EventTime, KillerName: 'Tester', VictimName, Assisters: [] })
const ranges = (r: GameRecord) => calculateBookmarks(r, rules).map(b => [b.part, b.startMs, b.endMs, b.tags.length])
const labels = (r: GameRecord) => calculateBookmarks(r, rules).flatMap(b => b.tags.map(t => t.label))

test('a kill gives 15 s before and 8 s after', () =>
  assert.deepEqual(calculateBookmarks(record([kill(60)]), rules), [
    { part: 1, startMs: 45000, endMs: 68000, tags: [{ kind: 'kill', label: 'Killed Ahri', startMs: 45000, endMs: 68000, atMs: 60000 }] }]))

test('death and assist', () => {
  assert.deepEqual(labels(record([{ EventTime: 60, KillerName: 'Zed', VictimName: 'Tester', Assisters: ['x'] }])), ['Died to Zed'])
  assert.deepEqual(labels(record([{ EventTime: 60, KillerName: 'Zed', VictimName: 'Ahri', Assisters: ['x', 'Tester#TEST'] }])), ['Assist on Ahri'])
  assert.deepEqual(labels(record([{ EventTime: 60, KillerName: 'Zed', VictimName: 'Ahri', Assisters: ['x'] }])), [])
})

test('overlapping and touching ranges merge, with tags in time order', () => {
  assert.deepEqual(ranges(record([kill(83), kill(60)])), [[1, 45000, 91000, 2]])
  assert.deepEqual(labels(record([kill(83, 'Second'), kill(60, 'First')])), ['Killed First', 'Killed Second'])
  assert.deepEqual(ranges(record([kill(60), kill(84)])), [[1, 45000, 68000, 1], [1, 69000, 92000, 1]])
})

test('every event of a merged range keeps its own start and end', () =>
  assert.deepEqual(calculateBookmarks(record([kill(10), kill(20), kill(295)]), rules).flatMap(b => b.tags.map(t => [t.startMs, t.endMs])), [[0, 18000], [5000, 28000], [280000, 300000]]))

test('a short range inside a longer merged one does not shorten it', () =>
  assert.deepEqual(ranges(record([kill(60), kill(61), kill(60.5)])), [[1, 45000, 69000, 3]]))

test('ranges in different parts never merge', () => {
  const parts = [{ part: 1, durationMs: 60000 }, { part: 2, durationMs: 200000 }]
  assert.deepEqual(ranges(record([kill(58), kill(62)], { parts, clock: [...clock(1, 0, 60), ...clock(2, 61, 200, 61)] })),
    [[1, 43000, 60000, 1], [2, 0, 9000, 1]])
})

test('an event before the video starts is cut or dropped', () => {
  const late = { clock: clock(1, 100, 300, 100), parts: [{ part: 1, durationMs: 200000 }] }
  assert.deepEqual(ranges(record([kill(97)], late)), [[1, 0, 5000, 1]])
  assert.deepEqual(ranges(record([kill(80)], late)), [])
})

const objectives = [
  { EventName: 'DragonKill', EventTime: 30, DragonType: 'Elder', KillerName: 'Tester', Assisters: [] },
  { EventName: 'HeraldKill', EventTime: 60, KillerName: 'Friend', Assisters: ['x', 'Tester'] },
  { EventName: 'BaronKill', EventTime: 90, KillerName: 'Friend', Assisters: ['x'] },
  { EventName: 'HordeKill', EventTime: 120, KillerName: 'Enemy', Assisters: [] },
  { EventName: 'AtakhanKill', EventTime: 150, KillerName: 'Enemy' },
  { EventName: 'TurretKilled', EventTime: 180, KillerName: 'Minion_T100L2S33N0206', Assisters: [] },
  { EventName: 'InhibKilled', EventTime: 210, KillerName: 'Friend', Assisters: ['Tester'] },
]

test('an objective counts only when I destroyed it or assisted', () =>
  assert.deepEqual(labels(record(objectives)), ['Elder dragon', 'Herald', 'Inhibitor']))

test('all objectives: the ones without me have a flag', () =>
  assert.deepEqual(calculateBookmarks(record(objectives), { ...rules, allObjectives: true }).flatMap(b => b.tags.map(t => [t.label, t.notAssisted])), [
    ['Elder dragon', undefined], ['Herald', undefined], ['Baron', true], ['Void grubs', true], ['Atakhan', true], ['Turret', true], ['Inhibitor', undefined]]))

test('a hidden objective does not make the fight beside it longer', () => {
  const game = record([kill(60), { EventName: 'DragonKill', EventTime: 70, KillerName: 'Enemy', Assisters: [] }])
  assert.deepEqual(ranges(game), [[1, 45000, 68000, 1]])
  assert.deepEqual(calculateBookmarks(game, { ...rules, allObjectives: true }).map(b => [b.startMs, b.endMs, b.tags.length]), [[45000, 78000, 2]])
})

test('missing Assisters or KillerName gives no bookmark and no error', () =>
  assert.deepEqual(labels(record([{ EventName: 'TurretKilled', EventTime: 30 }, { EventName: 'ChampionKill', EventTime: 40 }, { EventName: 'InhibKilled', EventTime: 50, Assisters: 'x' }])), []))

test('unknown event names are ignored', () =>
  assert.deepEqual(labels(record([{ EventName: 'SomethingNew', EventTime: 30, KillerName: 'Tester' }, { EventName: 'constructor', EventTime: 40, KillerName: 'Tester' }])), []))

test('the saved ranked game gives every kill, death, assist and objective', () => {
  const snapshots = rankedGame.flatMap(poll => { const s = parseSnapshot(poll.body); return s ? [{ ...s, atMs: poll.atMs }] : [] })
  const start = snapshots[0]!.atMs
  const game = record([], {
    myNames: snapshots[0]!.myNames, parts: [{ part: 1, durationMs: snapshots.at(-1)!.atMs - start }],
    events: snapshots.reduce<readonly GameEvent[]>((events, s) => mergeEvents(events, s.events), []),
    clock: snapshots.map(s => ({ part: 1, gameTimeSeconds: s.gameTimeSeconds, videoMs: s.atMs - start })),
  })
  const count = (allObjectives: boolean) => Object.fromEntries(Object.entries(Object.groupBy(calculateBookmarks(game, { ...rules, allObjectives }).flatMap(b => b.tags), tag => tag.kind)).map(([kind, tags]) => [kind, tags!.length]))
  assert.deepEqual(count(false), { kill: 8, death: 3, assist: 6, dragon: 4, turret: 6, inhibitor: 3 })
  assert.deepEqual(count(true), { kill: 8, death: 3, assist: 6, dragon: 4, grubs: 3, herald: 1, baron: 1, turret: 13, inhibitor: 4 })
})

test('labels show champions instead of player names', () => {
  const champions = new Map([['Enemy1', 'Ahri'], ['Enemy2', 'Zed']])
  const game = record([kill(30, 'Enemy1'), { EventTime: 80, KillerName: 'Enemy2', VictimName: 'Tester' }, { EventTime: 130, KillerName: 'x', VictimName: 'Enemy2', Assisters: ['Tester'] }, kill(180, 'constructor')])
  assert.deepEqual(calculateBookmarks(game, rules, champions).flatMap(b => b.tags.map(t => t.label)), ['Killed Ahri', 'Died to Zed', 'Assist on Zed', 'Killed constructor'])
})

test('a kill without a name still has a readable label', () =>
  assert.deepEqual(labels(record([{ EventTime: 30, KillerName: 'Tester' }, { EventTime: 80, VictimName: 'Tester' }])), ['Killed an unknown player', 'Died to an unknown player']))

test('a kill has the fight behind it, other events and unknown kills have none', () => {
  const side = { championId: 1, name: 'Ahri', isMe: false }
  const fight = { atMs: 60020, victim: side, victimNames: ['Ahri'], isDuel: true, received: [], dealt: [] }
  const events = [kill(60), kill(200), { EventName: 'DragonKill', EventTime: 60, KillerName: 'Tester' }]
  const tags = calculateBookmarks(record(events), rules, new Map(), [fight]).flatMap(bookmark => bookmark.tags)
  assert.deepEqual(tags.map(tag => [tag.kind, tag.atMs, tag.fight?.atMs]), [['kill', 60000, 60020], ['dragon', 60000, undefined], ['kill', 200000, undefined]])
})
