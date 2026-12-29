// Calculations for the list of games: which ones to show, and in which groups. A day is a calendar day of this PC.

const dayStart = (ms, days = 0) => {
  const day = new Date(ms)
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days).getTime()
}
/** A week starts on Monday. */
const weekStart = (ms, weeks = 0) => dayStart(ms, weeks * 7 - (new Date(ms).getDay() + 6) % 7)
const monthStart = ms => new Date(new Date(ms).getFullYear(), new Date(ms).getMonth()).getTime()

const periodStarts = { all: () => -Infinity, today: now => dayStart(now), week: now => dayStart(now, -6), month: now => dayStart(now, -29) }

/** Start and end of what the list shows. Chosen dates look like 2026-12-29, and an empty one means no limit. */
export const rangeOf = ({ period, from, to }, now) => period === 'dates'
  ? { from: from ? new Date(`${from}T00:00`).getTime() : -Infinity, to: to ? dayStart(new Date(`${to}T00:00`).getTime(), 1) : Infinity }
  : { from: periodStarts[period](now), to: Infinity }

export const gamesBetween = (games, { from, to }) => games.filter(({ startedAt }) => startedAt >= from && startedAt < to)

const toDay = ms => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const groupings = {
  day: {
    startOf: dayStart,
    toTitle: (start, now) => start === dayStart(now) ? 'Today' : start === dayStart(now, -1) ? 'Yesterday'
      : new Date(start).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
  },
  week: {
    startOf: weekStart,
    toTitle: (start, now) => start === weekStart(now) ? 'This week' : start === weekStart(now, -1) ? 'Last week' : `${toDay(start)} to ${toDay(dayStart(start, 6))}`,
  },
  month: { startOf: monthStart, toTitle: start => new Date(start).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) },
  none: { startOf: () => 0, toTitle: () => '' },
}

/** Groups in the order of the games. */
export const groupGames = (games, grouping, now) => {
  const { startOf, toTitle } = groupings[grouping]
  return [...Map.groupBy(games, game => startOf(game.startedAt))].map(([start, games]) => ({ title: toTitle(start, now), games }))
}

const countOf = (count, one, many) => `${count} ${count === 1 ? one : many}`

export const toTotals = games => {
  const wins = games.filter(({ result }) => result === 'win').length
  const losses = games.filter(({ result }) => result === 'loss').length
  return { games: games.length, wins, losses, seconds: games.reduce((sum, game) => sum + game.durationSeconds, 0), text: `${countOf(wins, 'win', 'wins')}, ${countOf(losses, 'loss', 'losses')}` }
}

export const toHours = seconds => {
  const minutes = Math.round(seconds / 60)
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}
