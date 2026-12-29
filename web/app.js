// Names in events come from other players. They go into the page as text only, never as HTML.

/** Creates an element. Children are elements or text. */
const element = (tag, properties = {}, ...children) => {
  const created = Object.assign(document.createElement(tag), properties)
  created.append(...children)
  return created
}

// --- Calculations ---

const phaseTexts = { idle: 'Waiting for League', clientOpen: 'Ready to record', recording: 'Recording', finishing: 'Saving the recording' }

const resultTexts = { win: 'Win', loss: 'Loss', remake: 'Remake', unknown: 'No result' }

const twoDigits = number => String(number).padStart(2, '0')
const toClock = ms => `${Math.floor(ms / 60000)}:${twoDigits(Math.floor(ms / 1000) % 60)}`
const toDate = ms => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const toKda = ({ kills, deaths, assists }) => `${kills}/${deaths}/${assists}`
const toPercent = (ms, durationMs) => `${Math.min(100, Math.max(0, ms / durationMs * 100))}%`

/** Above the line: I did well. Below: I died. On the line: objectives. */
const laneOf = kind => ({ kill: 'above', assist: 'above', death: 'below' })[kind] ?? 'on'

/** Every tag gets the same run-up as the first one, also inside a long fight. */
const startOfTag = (bookmark, tag) => Math.max(bookmark.startMs, tag.atMs - (bookmark.tags[0].atMs - bookmark.startMs))

// --- Actions ---

const $ = id => document.getElementById(id)

const fetchJson = async (path, options) => {
  const response = await fetch(path, options)
  if (!response.ok) throw new Error(await response.text())
  return response.json()
}

/** The same game can have a button in the list and one above the video. Both show the same state. */
const showStar = (recordId, starred) => document.querySelectorAll(`[data-star="${recordId}"]`).forEach(button => {
  button.ariaPressed = String(starred)
  button.textContent = starred ? 'Kept' : 'Keep'
})

const createStarButton = row => {
  const button = element('button', {
    type: 'button', className: 'star', title: 'Kept videos are never deleted to make room',
    ariaPressed: String(row.starred), ariaLabel: `Keep the video of ${row.champion}, ${toDate(row.startedAt)}`,
    onclick: async () => {
      const { starred } = await fetchJson(`/api/games/${row.recordId}/star`, { method: 'POST', body: JSON.stringify({ starred: button.ariaPressed !== 'true' }) })
      showStar(row.recordId, starred)
    },
  }, row.starred ? 'Kept' : 'Keep')
  button.dataset.star = row.recordId
  return button
}

const createIcon = championId => {
  if (championId === null) return element('span', { className: 'icon' })
  // The name stands next to the picture, so the picture itself needs no text.
  const icon = element('img', { className: 'icon', src: `/assets/champion/${championId}.png`, alt: '' })
  icon.onerror = () => icon.replaceWith(element('span', { className: 'icon' }))
  return icon
}

const createResult = result => {
  const text = element('span', { className: 'result' }, resultTexts[result])
  text.dataset.result = result
  return text
}

const createGame = game => {
  const details = [
    createIcon(game.championId),
    element('span', { className: 'champion' }, game.champion),
    element('span', { className: 'kda' }, toKda(game.scores)),
    element('span', { className: 'facts' }, createResult(game.result), `, ${toClock(game.durationSeconds * 1000)}, ${game.scores.cs} CS`),
    element('span', { className: 'when' }, `${game.queue}, ${toDate(game.startedAt)}`),
  ]
  if (!game.hasVideo) return element('li', {}, element('div', { className: 'game' }, ...details))
  const link = element('a', { id: `open-${game.key}`, className: 'game', href: `#${game.key}` }, ...details, element('span', { className: 'badge' }, 'Video'))
  const star = createStarButton(game)
  star.id = `star-${game.key}`
  return element('li', {}, link, star)
}

const markSelected = () => document.querySelectorAll('#games a').forEach(link => { link.ariaCurrent = link.hash === location.hash ? 'page' : null })

const createPart = (row, { part, durationMs, bytes }, bookmarks, showNumber) => {
  const video = element('video', { controls: true, preload: 'metadata', src: `/video/${row.recordId}/${part}?bytes=${bytes}` })
  const jumpTo = ms => {
    video.currentTime = ms / 1000
    video.play()
  }

  const ranges = bookmarks.map(({ startMs, endMs }) => {
    const range = element('span', { className: 'range' })
    range.style.left = toPercent(startMs, durationMs)
    range.style.width = toPercent(endMs - startMs, durationMs)
    return range
  })
  const markers = bookmarks.flatMap(bookmark => bookmark.tags.map(tag => {
    const text = `${tag.label}, ${toClock(tag.atMs)}`
    const marker = element('button', { type: 'button', className: `marker ${laneOf(tag.kind)}`, title: text, ariaLabel: text, onclick: () => jumpTo(startOfTag(bookmark, tag)) })
    marker.dataset.kind = tag.kind
    marker.style.left = toPercent(tag.atMs, durationMs)
    return marker
  }))
  const playhead = element('span', { className: 'playhead' })
  video.ontimeupdate = () => { playhead.style.left = toPercent(video.currentTime * 1000, durationMs) }

  const list = bookmarks.map(bookmark => element('li', {},
    element('button', { type: 'button', onclick: () => jumpTo(bookmark.startMs) },
      element('span', { className: 'time' }, toClock(bookmark.startMs)),
      element('span', { className: 'tags' }, ...bookmark.tags.map(tag => {
        const label = element('span', { className: 'tag' }, tag.label)
        label.dataset.kind = tag.kind
        return label
      })))))

  return element('section', {},
    ...(showNumber ? [element('h2', {}, `Part ${part}`)] : []),
    video,
    element('div', { className: 'timeline' }, ...ranges, playhead, ...markers),
    bookmarks.length > 0 ? element('ol', { className: 'bookmarks' }, ...list) : element('p', {}, 'No bookmarks in this video.'))
}

/** The shown game is still being recorded, so its video ends at the moment it was opened. */
let isShownGameRunning = false
const showGame = async () => {
  const key = location.hash.slice(1)
  isShownGameRunning = false
  markSelected()
  if (!key) {
    $('game').replaceChildren(element('p', { className: 'empty' }, document.querySelector('#games a')
      ? 'Pick a game with video to watch its fights.'
      : 'No videos yet. Leave this running and play a game of League. It is recorded from start to end.'))
    return
  }
  try {
    const { finished, row, parts, bookmarks } = await fetchJson(`/api/games/${key}`)
    if (location.hash.slice(1) !== key) return // another game was picked while this one loaded
    isShownGameRunning = finished === false
    $('game').replaceChildren(
      element('div', { className: 'title' },
        element('h1', {}, `${row.champion} ${toKda(row.scores)}`),
        element('p', {}, createResult(row.result), `, ${toClock(row.durationSeconds * 1000)}, ${row.scores.cs} CS, ${row.queue}, ${toDate(row.startedAt)}`),
        ...(parts.length > 0 ? [createStarButton(row)] : [])),
      ...(parts.length > 0
        ? parts.map(part => createPart(row, part, bookmarks.filter(bookmark => bookmark.part === part.part), parts.length > 1))
        : [element('p', { className: 'empty' }, 'The video of this game was deleted to make room.')]))
  } catch (error) {
    $('game').replaceChildren(element('p', { className: 'empty' }, `Could not open this game: ${error.message}`))
  }
}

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
    $('status').textContent = phaseTexts[phase]
    $('status').dataset.phase = phase
    if ($('warnings').textContent !== warnings.join('')) $('warnings').replaceChildren(...warnings.map(text => element('li', {}, text)))
    if (phase !== lastPhase) {
      await refreshGames()
      // OBS rewrites the file when the recording ends, so the opened video is no longer valid.
      if (isShownGameRunning) await showGame()
    }
    lastPhase = phase
  } catch {
    $('status').textContent = 'The recorder is not running. Start it from the Start menu.'
    $('status').dataset.phase = 'offline'
    lastPhase = null
  }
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
// A match appears in the history some time after its recording ends.
setInterval(() => refreshGames().catch(() => undefined), 60000)
