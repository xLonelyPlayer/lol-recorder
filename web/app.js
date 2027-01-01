import { $, element, fetchJson } from './elements.js'
import { clearGames, showGames, startFilters } from './games.js'
import { createLive } from './live.js'
import { createMatch } from './match.js'
import { createProfile } from './profile.js'
import { openSettings } from './settings.js'
import { tooltip } from './tooltip.js'
import { afterClosing, parseTabs, toShownTabs, withoutTab, withPlace, withTab } from './tabs.js'
import { createRecording, moveVideo, readSeconds, showCasts, updateMarks } from './video.js'

// --- Calculations ---

const phaseTexts = { idle: 'Waiting for League', clientOpen: 'Ready to record', recording: 'Recording', finishing: 'Saving the recording' }

const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const viewOf = address => address === '' ? 'profile' : address === 'live' ? 'live' : address === 'history' ? 'history' : 'match'

// --- State ---

let games = []
let tabs = parseTabs(localStorage.getItem('tabs'))
/** The address that is on the page. Null before the first one. */
let current = null
let historyTop = 0
/** The profile that is on the page, or was there last. */
let profile = null
/** The open game, and the player in its card. Null player means me. Null while another view is open. */
let shown = null
/** Whether the card has large graphs and the texts of the runes, for all matches. Not saved, so the window always opens with the short card. */
let isExpanded = false
/** What the recorder does, as it said last. Null before the first answer and while it does not answer. */
let lastPhase = null

const shownTabsNow = () => toShownTabs(tabs, games, current, lastPhase === 'recording')

const keepTabs = next => {
  tabs = next
  localStorage.setItem('tabs', JSON.stringify(tabs))
}

// --- Tabs ---

const closeTab = address => {
  const next = afterClosing(shownTabsNow(), address)
  keepTabs(withoutTab(tabs, address))
  if (address === current) location.hash = next
  showView()
  $(`tab-${current}`)?.focus()
}

const createTab = ({ address, title, canClose }) => {
  const link = element('a', { id: `tab-${address}`, href: `#${address}`, title }, title)
  link.ariaCurrent = address === current ? 'page' : null
  // With Ctrl or Shift a browser would open another window. A tab only comes to the front.
  link.onclick = event => {
    event.preventDefault()
    location.hash = address
  }
  const tab = element('li', {}, link, ...(canClose ? [element('button', { type: 'button', ariaLabel: `Close ${title}`, onclick: () => closeTab(address) }, '×')] : []))
  // The middle button closes, as in a browser. Its other meanings, a new window and scrolling, have no use here.
  tab.onmousedown = event => { if (event.button === 1) event.preventDefault() }
  tab.onauxclick = event => {
    event.preventDefault()
    if (event.button === 1 && canClose) closeTab(address)
  }
  return tab
}

let shownTabs = ''
const showTabs = () => {
  const all = shownTabsNow()
  const next = JSON.stringify([all, current])
  if (next === shownTabs) return
  shownTabs = next
  const focusedId = document.activeElement?.id
  $('tabs').replaceChildren(...all.map(createTab))
  if (focusedId) $(focusedId)?.focus()
  $(`tab-${current}`)?.parentElement.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/** The middle button, Ctrl or Shift opens a link in a tab and leaves the view where it is. A browser would open another window. */
const openBeside = event => {
  const link = event.target.closest('a[href^="#"]')
  if (!link || !(event.button === 1 || event.button === 0 && (event.ctrlKey || event.shiftKey))) return
  event.preventDefault()
  keepTabs(withTab(tabs, link.hash.slice(1)))
  showTabs()
}

// --- Views ---

const showProblem = error => $(viewOf(current) === 'match' ? 'match' : 'profile-view').replaceChildren(element('p', { className: 'empty' }, error))

const showProfile = async () => {
  if (profile && !$('profile-view').hasChildNodes()) $('profile-view').replaceChildren(...createProfile(profile))
  const next = await fetchJson('/api/profile')
  if (current !== '' || isSame(profile, next)) return
  profile = next
  $('profile-view').replaceChildren(...createProfile(profile))
}

const renderMatch = () => $('match').replaceChildren(...createMatch(shown.game, { selectedId: shown.playerId, isExpanded }, {
  onSelect: playerId => {
    shown = { ...shown, playerId }
    renderMatch()
    $(`player-${playerId}`)?.focus({ preventScroll: true })
    $('card').scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  },
  onExpand: () => {
    isExpanded = !isExpanded
    renderMatch()
    $('expand').focus({ preventScroll: true })
  },
}))

const showGame = async () => {
  const key = current
  try {
    const game = await fetchJson(`/api/games/${key}`)
    if (current !== key) return // another tab was opened while this one loaded
    const before = shown
    if (before && isSame(before.game, game)) return
    const place = tabs.matches.find(match => match.key === key)
    shown = { game, playerId: before ? before.playerId : place?.playerId ?? null }
    renderMatch()
    // The numbers can arrive while the video plays, so the video stays when it did not change.
    const isNewVideo = !isSame(before?.game.parts, game.parts)
    if (isNewVideo) $('recording').replaceChildren(...createRecording(game, before ? {} : place?.seconds))
    // My spells need more than the marks: they are read once the game is over, and the match says which spells I had.
    else if (['finished', 'bookmarks', 'match'].some(key => !isSame(before.game[key], game[key]))) updateMarks(game)
    else return
    // Not awaited: it takes a while, and the page works without it.
    showCasts(game).catch(error => console.warn('Could not read the spells from the video', error))
  } catch (error) {
    if (current !== key) return
    shown = null
    $('recording').replaceChildren()
    showProblem(`Could not open this game: ${error.message}`)
  }
}

/** Once a second while the tab is open. The box of an item stays open, because drawing again would close it. */
const showLive = async () => {
  const live = await fetchJson('/api/live')
  if (current !== 'live' || tooltip.matches(':popover-open')) return
  $('live-view').replaceChildren(...createLive(live))
}

const rememberPlace = () => {
  if (current === 'history') historyTop = $('history-view').scrollTop
  if (shown) keepTabs(withPlace(tabs, current, { playerId: shown.playerId, seconds: readSeconds() }))
}

/** Only the open view is on the page. Two matches would have the same IDs, and a video that is taken off the page stops. */
const emptyViews = () => {
  shown = null
  clearGames()
  for (const id of ['profile-view', 'live-view', 'match', 'recording']) $(id).replaceChildren()
}

const refreshGames = async () => {
  games = await fetchJson('/api/games')
  showTabs()
  if (current === 'history') showGames(games)
}

const showView = () => {
  const address = location.hash.slice(1)
  if (address === current) return showTabs()
  rememberPlace()
  emptyViews()
  current = address
  keepTabs(withTab(tabs, address))
  const view = viewOf(address)
  $('views').dataset.view = view
  $('profile-view').hidden = view !== 'profile'
  $('live-view').hidden = view !== 'live'
  $('history-view').hidden = view !== 'history'
  $('match').hidden = $('recording').hidden = view !== 'match'
  showTabs()
  if (view === 'match') return showGame()
  if (view === 'live') return showLive().catch(() => undefined)
  // An earlier profile stays on the page when the new one does not come.
  if (view === 'profile') return showProfile().catch(error => { if (current === '' && !profile) showProblem(`Could not open the profile: ${error.message}`) })
  showGames(games)
  $('history-view').scrollTop = historyTop
  // A game can have been kept or recorded while another tab was open.
  return refreshGames().catch(() => undefined)
}

// --- Refreshing ---

const isRunning = () => shown?.game.finished === false
const hasDamage = ({ kind, fight }) => fight || !['kill', 'death', 'assist'].includes(kind)
const isIncomplete = () => shown?.game.finished === true && !(shown.game.match?.timesMs.length && shown.game.bookmarks.every(({ tags }) => tags.every(hasDamage)))

const refreshStatus = async () => {
  try {
    const { phase, warnings } = await fetchJson('/api/status')
    // The recorder was started again, maybe with a newer page.
    if ($('status').dataset.phase === 'offline') return location.reload()
    $('status').textContent = $('status').title = phaseTexts[phase]
    $('status').dataset.phase = phase
    if ($('warnings').textContent !== warnings.join('')) $('warnings').replaceChildren(...warnings.map(text => element('li', {}, text)))
    const before = lastPhase
    lastPhase = phase
    if (phase !== before) {
      // A game started or ended. The tab of the running game opens and closes by itself, unless a match is open.
      if (phase === 'recording' && viewOf(current ?? location.hash.slice(1)) !== 'match') location.hash = 'live'
      if (before === 'recording' && current === 'live') location.hash = ''
      await refreshGames()
      // OBS rewrites the file when the recording ends, so the opened video is no longer valid.
      if (isRunning()) await showGame()
      if (current === '') await showProfile()
    }
  } catch {
    $('status').textContent = $('status').title = 'Not running'
    $('offline').hidden = false
    $('status').dataset.phase = 'offline'
    lastPhase = null
  }
}

/** A match, its graphs and the new rank appear some time after the recording ends. */
const refreshHistory = async () => {
  await refreshGames()
  if (isIncomplete()) await showGame()
  if (current === '') await showProfile()
}

$('stop').onclick = async () => {
  const question = lastPhase === 'recording'
    ? 'A game is being recorded. Stop now and keep the video up to this point?'
    : 'Stop the recorder? Games are not recorded until you start it again.'
  if (!confirm(question)) return
  await fetchJson('/api/stop', { method: 'POST' })
  $('status').textContent = $('status').title = 'Stopping'
}

$('open-settings').onclick = openSettings
// A setting can change the marks of the open game. Without a change this draws nothing.
$('settings').onclose = () => { if (shown) showGame() }
$('views').addEventListener('click', openBeside)
$('views').addEventListener('auxclick', openBeside)
// The row of tabs has no scrollbar, so the wheel moves it.
$('tabs').onwheel = event => { $('tabs').scrollLeft += event.deltaY }
window.onhashchange = showView
window.onpagehide = rememberPlace
// First of all, because the controls of a video that was clicked move it too.
window.addEventListener('keydown', moveVideo, { capture: true })
startFilters()
await refreshStatus()
await showView()
setInterval(refreshStatus, 5000)
setInterval(() => { if (current === 'live') showLive().catch(() => undefined) }, 1000)
setInterval(() => refreshHistory().catch(() => undefined), 60000)
