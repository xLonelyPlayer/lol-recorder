import { $, createPicture, element, fetchJson, resultTexts, toClock, toDate } from './elements.js'
import { createMatch } from './match.js'
import { gamesBetween, groupGames, rangeOf, toHours, toTotals } from './periods.js'
import { openSettings } from './settings.js'
import { createRecording, moveVideo, showCasts, updateMarks } from './video.js'

// --- Calculations ---

const phaseTexts = { idle: 'Waiting for League', clientOpen: 'Ready to record', recording: 'Recording', finishing: 'Saving the recording' }

const toGold = gold => gold == null ? 'No gold data' : `${gold.toLocaleString()} gold`
/** What the list leaves out, shown when the mouse rests on a game. */
const toDetails = row => `${resultTexts[row.result]}, ${row.queue}, ${toDate(row.startedAt)}`
const toCount = count => `${count} ${count === 1 ? 'game' : 'games'}`
const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b)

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

const createGame = game => {
  const link = element('a', { id: `open-${game.key}`, className: 'game', href: `#${game.key}`, title: toDetails(game) },
    // The name stands next to the picture, so the picture itself needs no text.
    createPicture('champion', { id: game.championId }),
    element('span', { className: 'champion-name' }, game.champion),
    element('span', { className: 'duration' }, toClock(game.durationSeconds * 1000)),
    element('span', { className: 'gold' }, toGold(game.gold)))
  link.dataset.result = game.result
  return element('li', {}, link, ...(game.hasVideo ? [createStarButton(game)] : []))
}

const createGroup = ({ title, games }) => {
  const list = element('ul', {}, ...games.map(createGame))
  if (!title) return list
  const { text, seconds } = toTotals(games)
  return element('section', {}, element('h2', { title: `${toCount(games.length)}, ${toHours(seconds)}` }, title, element('span', { className: 'quiet' }, text)), list)
}

const markSelected = () => document.querySelectorAll('#games a').forEach(link => { link.ariaCurrent = link.hash === location.hash ? 'page' : null })

/** The open game, and the player in its card. Null player means me. */
let shown = null

const renderMatch = () => $('match').replaceChildren(...createMatch(shown.game, shown.playerId, playerId => {
  shown = { ...shown, playerId }
  renderMatch()
  $(`player-${playerId}`)?.focus({ preventScroll: true })
  $('card').scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}))

const showGame = async () => {
  const key = location.hash.slice(1)
  markSelected()
  if (!key) {
    shown = null
    $('recording').replaceChildren()
    $('match').replaceChildren(element('p', { className: 'empty' }, games.length > 0
      ? 'Pick a game to see its numbers and its fights.'
      : 'No games yet. Leave this running and play a game of League. It is recorded from start to end.'))
    return
  }
  try {
    const game = await fetchJson(`/api/games/${key}`)
    if (location.hash.slice(1) !== key) return // another game was picked while this one loaded
    const before = shown?.game.row.key === key ? shown : null
    if (before && isSame(before.game, game)) return
    shown = { game, playerId: before?.playerId ?? null }
    renderMatch()
    // The numbers can arrive while the video plays, so the video stays when it did not change.
    const isNewVideo = !isSame(before?.game.parts, game.parts)
    if (isNewVideo) $('recording').replaceChildren(...createRecording(game))
    // My spells need more than the marks: they are read once the game is over, and the match says which spells I had.
    else if (['finished', 'bookmarks', 'match'].some(key => !isSame(before.game[key], game[key]))) updateMarks(game)
    else return
    // Not awaited: it takes a while, and the page works without it.
    showCasts(game).catch(error => console.warn('Could not read the spells from the video', error))
  } catch (error) {
    shown = null
    $('recording').replaceChildren()
    $('match').replaceChildren(element('p', { className: 'empty' }, `Could not open this game: ${error.message}`))
  }
}

const isRunning = () => shown?.game.finished === false
const hasDamage = ({ kind, fight }) => fight || !['kill', 'death', 'assist'].includes(kind)
const isIncomplete = () => shown?.game.finished === true && !(shown.game.match?.timesMs.length && shown.game.bookmarks.every(({ tags }) => tags.every(hasDamage)))

const viewFields = ['period', 'grouping', 'from', 'to']
const readView = () => Object.fromEntries(viewFields.map(id => [id, $(id).value]))

let games = []
let shownGames = ''
const renderGames = () => {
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
    : games.length > 0 ? 'No games in this period.' : ''
  const focusedId = document.activeElement?.id
  $('games').replaceChildren(...groupGames(shownHere, view.grouping, now).map(createGroup))
  markSelected()
  if (focusedId) $(focusedId)?.focus()
}
const refreshGames = async () => {
  games = await fetchJson('/api/games')
  renderGames()
}

/** The choice stays after a restart. A stored value that no longer exists leaves the first option. */
const restoreView = () => {
  const saved = JSON.parse(localStorage.getItem('view') ?? '{}')
  for (const id of viewFields) {
    const before = $(id).value
    $(id).value = saved[id] ?? before
    if ($(id).value === '') $(id).value = before
  }
}

let lastPhase = null
const refreshStatus = async () => {
  try {
    const { phase, warnings } = await fetchJson('/api/status')
    // The recorder was started again, maybe with a newer page.
    if ($('status').dataset.phase === 'offline') return location.reload()
    $('status').textContent = $('status').title = phaseTexts[phase]
    $('status').dataset.phase = phase
    if ($('warnings').textContent !== warnings.join('')) $('warnings').replaceChildren(...warnings.map(text => element('li', {}, text)))
    if (phase !== lastPhase) {
      await refreshGames()
      // OBS rewrites the file when the recording ends, so the opened video is no longer valid.
      if (isRunning()) await showGame()
    }
    lastPhase = phase
  } catch {
    $('status').textContent = $('status').title = 'Not running'
    $('offline').hidden = false
    $('status').dataset.phase = 'offline'
    lastPhase = null
  }
}

/** A match and its graphs appear some time after the recording ends. */
const refreshHistory = async () => {
  await refreshGames()
  if (isIncomplete()) await showGame()
}

$('stop').onclick = async () => {
  const question = lastPhase === 'recording'
    ? 'A game is being recorded. Stop now and keep the video up to this point?'
    : 'Stop the recorder? Games are not recorded until you start it again.'
  if (!confirm(question)) return
  await fetchJson('/api/stop', { method: 'POST' })
  $('status').textContent = 'Stopping'
}

$('open-settings').onclick = openSettings
// A setting can change the marks of the open game. Without a change this draws nothing.
$('settings').onclose = showGame
$('view').oninput = () => {
  localStorage.setItem('view', JSON.stringify(readView()))
  renderGames()
}
window.onhashchange = showGame
// First of all, because the controls of a video that was clicked move it too.
window.addEventListener('keydown', moveVideo, { capture: true })
restoreView()
await refreshStatus()
await showGame()
setInterval(refreshStatus, 5000)
setInterval(() => refreshHistory().catch(() => undefined), 60000)
