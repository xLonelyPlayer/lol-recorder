// Names in events come from other players. They go into the page as text only, never as HTML.

/** Creates an element. Children are elements or text. */
const element = (tag, properties = {}, ...children) => {
  const created = Object.assign(document.createElement(tag), properties)
  created.append(...children)
  return created
}

// --- Calculations ---

const phaseTexts = { idle: 'Waiting for League', clientOpen: 'Ready to record', recording: 'Recording', finishing: 'Saving the recording' }

const twoDigits = number => String(number).padStart(2, '0')
const toClock = ms => `${Math.floor(ms / 60000)}:${twoDigits(Math.floor(ms / 1000) % 60)}`
const toDate = ms => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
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

const showGames = games => {
  const selected = location.hash.slice(1)
  const items = games.map(game => element('li', {},
    element('a', { href: `#${game.key}`, ariaCurrent: game.key === selected ? 'page' : null },
      element('span', { className: 'champion' }, game.champion || 'Unknown champion'),
      element('span', { className: 'kda' }, toKda(game.scores)),
      element('span', { className: 'when' }, toDate(game.startedAt)),
      element('span', { className: 'note' }, [game.starred && 'Kept', !game.hasVideo && 'No video'].filter(Boolean).join(', ')))))
  $('games').replaceChildren(...items)
}

const createStarButton = row => {
  const button = element('button', { type: 'button', className: 'star' })
  const show = starred => {
    button.ariaPressed = String(starred)
    button.textContent = starred ? 'Kept, never deleted' : 'Keep this game'
  }
  show(row.starred)
  button.onclick = async () => {
    const { starred } = await fetchJson(`/api/games/${row.recordId}/star`, { method: 'POST', body: JSON.stringify({ starred: button.ariaPressed !== 'true' }) })
    show(starred)
    await refreshGames()
  }
  return button
}

const createPart = (row, { part, durationMs }, bookmarks, showNumber) => {
  const video = element('video', { controls: true, preload: 'metadata', src: `/video/${row.recordId}/${part}` })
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

const showGame = async () => {
  const key = location.hash.slice(1)
  document.querySelectorAll('#games a').forEach(link => { link.ariaCurrent = link.hash === location.hash ? 'page' : null })
  if (!key) {
    $('game').replaceChildren(element('p', { className: 'empty' }, $('games').children.length > 0
      ? 'Pick a game to watch its fights.'
      : 'No games yet. Leave this running and play a game of League. It is recorded from start to end.'))
    return
  }
  try {
    const { row, parts, bookmarks } = await fetchJson(`/api/games/${key}`)
    if (location.hash.slice(1) !== key) return // another game was picked while this one loaded
    $('game').replaceChildren(
      element('div', { className: 'title' },
        element('h1', {}, `${row.champion || 'Unknown champion'} ${toKda(row.scores)}`),
        element('p', {}, `${toDate(row.startedAt)}, ${toClock(row.durationSeconds * 1000)} long, ${row.scores.cs} minions`),
        ...(parts.length > 0 ? [createStarButton(row)] : [])),
      ...(parts.length > 0
        ? parts.map(part => createPart(row, part, bookmarks.filter(bookmark => bookmark.part === part.part), parts.length > 1))
        : [element('p', { className: 'empty' }, 'The video of this game was deleted to make room.')]))
  } catch (error) {
    $('game').replaceChildren(element('p', { className: 'empty' }, `Could not open this game: ${error.message}`))
  }
}

const refreshGames = async () => showGames(await fetchJson('/api/games'))

let lastPhase = null
const refreshStatus = async () => {
  try {
    const { phase, warnings } = await fetchJson('/api/status')
    $('status').textContent = phaseTexts[phase]
    $('status').dataset.phase = phase
    if ($('warnings').textContent !== warnings.join('')) $('warnings').replaceChildren(...warnings.map(text => element('li', {}, text)))
    // The list changes only when a recording starts or ends.
    if (phase !== lastPhase) await refreshGames()
    lastPhase = phase
  } catch {
    $('status').textContent = 'The recorder is not running'
    $('status').dataset.phase = 'offline'
  }
}

window.onhashchange = showGame
await refreshStatus()
await showGame()
setInterval(refreshStatus, 5000)
