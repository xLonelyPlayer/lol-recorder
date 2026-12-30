import { $, createPicture, element, fetchJson, resultTexts, toClock, toDate } from './elements.js'
import { gamesBetween, groupGames, rangeOf, toHours, toTotals } from './periods.js'

// The match history: which games it shows, and one line for each of them. The profile uses the same lines.

// --- Calculations ---

const toGold = gold => gold == null ? 'No gold data' : `${gold.toLocaleString()} gold`
const toCs = ({ scores: { cs }, durationSeconds }) => {
  const perMinute = durationSeconds > 0 ? cs / durationSeconds * 60 : 0
  return `${cs} CS, ${perMinute.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} per minute`
}
/** All of a line, because a narrow window leaves out some of it. Shown when the mouse rests on a game. */
const toDetails = row => [resultTexts[row.result], toCs(row), toGold(row.gold), row.queue, toDate(row.startedAt)].join(', ')
const toCount = count => `${count} ${count === 1 ? 'game' : 'games'}`

const viewFields = ['period', 'grouping', 'from', 'to']

// --- Actions ---

const createStarButton = row => {
  const button = element('button', {
    id: `star-${row.key}`, type: 'button', className: 'star', title: 'Kept videos are never deleted to make room',
    ariaPressed: String(row.starred), ariaLabel: `Keep the video of ${row.champion}, ${toDate(row.startedAt)}`,
    onclick: async () => {
      const { starred } = await fetchJson(`/api/games/${row.recordId}/star`, { method: 'POST', body: JSON.stringify({ starred: button.ariaPressed !== 'true' }) })
      button.ariaPressed = String(starred)
      button.textContent = starred ? 'Kept' : 'Keep'
    },
  }, row.starred ? 'Kept' : 'Keep')
  return button
}

/** One line of a list. Its IDs contain the key of the game, so a page can show each game only once. */
export const createGame = row => {
  const { kills, deaths, assists } = row.scores
  const link = element('a', { id: `open-${row.key}`, className: 'game', href: `#${row.key}`, title: toDetails(row) },
    // The name stands next to the picture, so the picture itself needs no text.
    createPicture('champion', { id: row.championId }),
    element('span', { className: 'champion-name' }, row.champion),
    element('span', { className: 'result' }, resultTexts[row.result]),
    element('span', { className: 'kda' }, `${kills}/${deaths}/${assists}`),
    element('span', { className: 'cs' }, toCs(row)),
    element('span', { className: 'gold' }, toGold(row.gold)),
    element('span', { className: 'duration' }, toClock(row.durationSeconds * 1000)),
    element('span', { className: 'queue' }, row.queue),
    element('span', { className: 'time-of-game' }, toDate(row.startedAt)))
  link.dataset.result = link.querySelector('.result').dataset.result = row.result
  return element('li', { className: 'game-line' }, link, ...(row.hasVideo ? [createStarButton(row)] : []))
}

const createGroup = ({ title, games }) => {
  const list = element('ul', {}, ...games.map(createGame))
  if (!title) return list
  const { text, seconds } = toTotals(games)
  return element('section', {}, element('h2', { title: `${toCount(games.length)}, ${toHours(seconds)}` }, title, element('span', { className: 'quiet' }, text)), list)
}

const readView = () => Object.fromEntries(viewFields.map(id => [id, $(id).value]))

let games = []
let shownGames = ''

/** Draws the list, unless it already shows the same. */
export const showGames = rows => {
  games = rows
  const view = readView()
  const now = Date.now()
  // The date is part of it, because "Today" is another day after midnight.
  const next = JSON.stringify([games, view, new Date(now).toDateString()])
  if (next === shownGames) return
  shownGames = next
  const shownHere = gamesBetween(games, rangeOf(view, now))
  const { wins, losses, text } = toTotals(shownHere)
  $('dates').hidden = view.period !== 'dates'
  $('totals').textContent = shownHere.length > 0
    ? `${toCount(shownHere.length)}: ${text}${wins + losses > 0 ? ` (${Math.round(wins / (wins + losses) * 100)}%)` : ''}`
    : games.length > 0 ? 'No games in this period.' : 'No games yet. Leave this running and play a game of League. It is recorded from start to end.'
  const focusedId = document.activeElement?.id
  $('games').replaceChildren(...groupGames(shownHere, view.grouping, now).map(createGroup))
  if (focusedId) $(focusedId)?.focus()
}

export const clearGames = () => {
  shownGames = ''
  $('games').replaceChildren()
}

/** The chosen filters stay after a restart. A stored value that no longer exists leaves the first option. */
export const startFilters = () => {
  const saved = JSON.parse(localStorage.getItem('view') ?? '{}')
  for (const id of viewFields) {
    const before = $(id).value
    $(id).value = saved[id] ?? before
    if ($(id).value === '') $(id).value = before
  }
  $('view').oninput = () => {
    localStorage.setItem('view', JSON.stringify(readView()))
    showGames(games)
  }
}
