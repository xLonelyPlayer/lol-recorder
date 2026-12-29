import { $, createPicture, element, toClock, toDate } from './elements.js'
import { createMatch, resultTexts } from './match.js'
import { createRecording } from './video.js'

// --- Calculations ---

const phaseTexts = { idle: 'Waiting for League', clientOpen: 'Ready to record', recording: 'Recording', finishing: 'Saving the recording' }

const toGold = gold => gold == null ? 'No gold data' : `${gold.toLocaleString()} gold`
/** What the list leaves out, shown when the mouse rests on a game. */
const toDetails = row => `${resultTexts[row.result]}, ${row.queue}, ${toDate(row.startedAt)}`

// --- Actions ---

const fetchJson = async (path, options) => {
  const response = await fetch(path, options)
  if (!response.ok) throw new Error(await response.text())
  return response.json()
}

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
    $('match').replaceChildren(element('p', { className: 'empty' }, document.querySelector('#games a')
      ? 'Pick a game to see its numbers and its fights.'
      : 'No games yet. Leave this running and play a game of League. It is recorded from start to end.'))
    return
  }
  try {
    const game = await fetchJson(`/api/games/${key}`)
    if (location.hash.slice(1) !== key) return // another game was picked while this one loaded
    const before = shown?.game.row.key === key ? shown : null
    shown = { game, playerId: before?.playerId ?? null }
    renderMatch()
    // The numbers can arrive while the video plays, so the video stays when it did not change.
    if (JSON.stringify(before?.game.parts) !== JSON.stringify(game.parts)) $('recording').replaceChildren(...createRecording(game))
  } catch (error) {
    shown = null
    $('recording').replaceChildren()
    $('match').replaceChildren(element('p', { className: 'empty' }, `Could not open this game: ${error.message}`))
  }
}

const isRunning = () => shown?.game.finished === false
const isIncomplete = () => shown?.game.finished === true && !shown.game.match?.timesMs.length

let shownGames = ''
const refreshGames = async () => {
  const games = await fetchJson('/api/games')
  if (JSON.stringify(games) === shownGames) return
  shownGames = JSON.stringify(games)
  const focusedId = document.activeElement?.id
  $('games').replaceChildren(...games.map(createGame))
  markSelected()
  if (focusedId) $(focusedId)?.focus()
}

let lastPhase = null
const refreshStatus = async () => {
  try {
    const { phase, warnings } = await fetchJson('/api/status')
    // The recorder was started again, maybe with a newer page.
    if ($('status').dataset.phase === 'offline') return location.reload()
    $('status').textContent = phaseTexts[phase]
    $('status').dataset.phase = phase
    if ($('warnings').textContent !== warnings.join('')) $('warnings').replaceChildren(...warnings.map(text => element('li', {}, text)))
    if (phase !== lastPhase) {
      await refreshGames()
      // OBS rewrites the file when the recording ends, so the opened video is no longer valid.
      if (isRunning()) await showGame()
    }
    lastPhase = phase
  } catch {
    $('status').textContent = 'The recorder is not running. Start it from the Start menu.'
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

window.onhashchange = showGame
await refreshStatus()
await showGame()
setInterval(refreshStatus, 5000)
setInterval(() => refreshHistory().catch(() => undefined), 60000)
