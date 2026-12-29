import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gamesBetween, groupGames, rangeOf, toHours, toTotals } from '../web/periods.js'

/** Local time, because a day is a calendar day of this PC. Tuesday, December 29. */
const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).getTime()
const now = at(12, 29, 15)
const game = (startedAt: number, result = 'win') => ({ startedAt, result, durationSeconds: 1800 })
const days = (games: readonly { startedAt: number }[]) => games.map(({ startedAt }) => new Date(startedAt).getDate())
const games = [game(at(12, 29, 3)), game(at(12, 29, 0)), game(at(12, 28, 23)), game(at(12, 23, 0)), game(at(12, 22, 23)), game(at(11, 30, 0)), game(at(11, 29, 23))]
const view = { period: 'all', from: '', to: '' }

test('a period starts at midnight and includes today', () => {
  const shown = (period: string) => days(gamesBetween(games, rangeOf({ ...view, period }, now)))
  assert.deepEqual(shown('all'), [29, 29, 28, 23, 22, 30, 29])
  assert.deepEqual(shown('today'), [29, 29])
  assert.deepEqual(shown('week'), [29, 29, 28, 23])
  assert.deepEqual(shown('month'), [29, 29, 28, 23, 22, 30])
})

test('chosen dates include both days, and an empty one has no limit', () => {
  const shown = (from: string, to: string) => days(gamesBetween(games, rangeOf({ period: 'dates', from, to }, now)))
  assert.deepEqual(shown('2026-12-22', '2026-12-28'), [28, 23, 22])
  assert.deepEqual(shown('2026-12-28', ''), [29, 29, 28])
  assert.deepEqual(shown('', '2026-11-30'), [30, 29])
  assert.deepEqual(shown('', ''), days(games))
  assert.deepEqual(shown('2026-12-28', '2026-12-22'), [])
})

test('games are grouped by day, week and month, newest first', () => {
  const shown = (grouping: string) => groupGames(games, grouping, now).map(({ games }: { games: readonly { startedAt: number }[] }) => days(games))
  assert.deepEqual(shown('day'), [[29, 29], [28], [23], [22], [30], [29]])
  assert.deepEqual(shown('week'), [[29, 29, 28], [23, 22], [30], [29]]) // a week starts on Monday
  assert.deepEqual(shown('month'), [[29, 29, 28, 23, 22], [30, 29]])
  assert.deepEqual(shown('none'), [days(games)])
  assert.deepEqual(groupGames([], 'day', now), [])
})

test('near groups have a name, others their dates', () => {
  const titles = (grouping: string) => groupGames(games, grouping, now).map(({ title }: { title: string }) => title)
  assert.deepEqual(titles('day').slice(0, 2), ['Today', 'Yesterday'])
  assert.match(titles('day')[2]!, /23/)
  assert.deepEqual(titles('week').slice(0, 2), ['This week', 'Last week'])
  assert.match(titles('week')[3]!, /23.* to .*29/)
  assert.match(titles('month')[0]!, /2026/)
  assert.equal(titles('none')[0], '')
})

test('a day with a clock change is still one day', () => {
  const [first] = groupGames([game(new Date(2026, 2, 29, 23).getTime()), game(new Date(2026, 2, 29, 0).getTime())], 'day', new Date(2026, 2, 30, 1).getTime())
  assert.equal(first!.title, 'Yesterday')
  assert.equal(first!.games.length, 2)
})

test('totals count wins and losses. A remake and a game without a result count only as games', () => {
  const played = [game(now), game(now), game(now, 'loss'), game(now, 'remake'), game(now, 'unknown')]
  assert.deepEqual(toTotals(played), { games: 5, wins: 2, losses: 1, seconds: 9000, text: '2 wins, 1 loss' })
  assert.equal(toTotals([game(now), game(now, 'loss'), game(now, 'loss')]).text, '1 win, 2 losses')
  assert.equal(toTotals([]).text, '0 wins, 0 losses')
})

test('playing time is shown in hours and whole minutes', () => {
  assert.deepEqual([0, 1740, 3599, 3600, 55200].map(toHours), ['0 h 0 min', '0 h 29 min', '1 h 0 min', '1 h 0 min', '15 h 20 min'])
})
