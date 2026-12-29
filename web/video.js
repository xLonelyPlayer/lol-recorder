import { readCasts } from './casts.js'
import { $, createUsedSpell, element, toClock, toPercent } from './elements.js'
import { createFight } from './fights.js'

/** Above the line: I did well. Below: I died. On the line: objectives. */
const laneOf = kind => ({ kill: 'above', assist: 'above', death: 'below' })[kind] ?? 'on'

/** Every tag gets the same run-up as the first one, also inside a long fight. */
const startOfTag = (bookmark, tag) => Math.max(bookmark.startMs, tag.atMs - (bookmark.tags[0].atMs - bookmark.startMs))

/** Finds its video on the page, so newer marks can take the place of older ones while the video plays. */
const playFrom = ms => event => {
  const video = event.currentTarget.closest('section').querySelector('video')
  video.currentTime = ms / 1000
  video.play()
}

const flag = 'not assisted'

/** Only an event with damage opens. Any other one plays the video, like the time of its group. */
const createEvent = (tag, play) => {
  if (tag.fight) return createFight(tag)
  const line = element('button', { type: 'button', className: 'event', onclick: play }, tag.label, ...(tag.notAssisted ? [' ', element('small', {}, flag)] : []))
  line.dataset.kind = tag.notAssisted ? 'notAssisted' : tag.kind
  return line
}

const createList = bookmarks => bookmarks.length === 0
  ? element('p', { className: 'quiet' }, 'No events in this video.')
  : element('ol', { className: 'bookmarks' }, ...bookmarks.map(bookmark => element('li', {},
    element('button', { type: 'button', className: 'time', title: 'Play from here', onclick: playFrom(bookmark.startMs) }, toClock(bookmark.startMs)),
    ...bookmark.tags.map(tag => createEvent(tag, playFrom(startOfTag(bookmark, tag)))))))

/** My spells in one group of events, beside its first line. A click plays the cast. */
const createCasts = (casts, spells) => element('div', { className: 'casts' }, ...casts.map(({ slot, atMs }) => {
  const spell = { D: spells[0], F: spells[1] }[slot] ?? { id: null, name: slot }
  const text = `You used ${spell.name} at ${toClock(atMs)}`
  return element('button', { type: 'button', ariaLabel: text, onclick: playFrom(Math.max(0, atMs - 2000)) }, createUsedSpell(spell, text))
}))

const toVideoPath = (recordId, { part, bytes }) => `/video/${recordId}/${part}?bytes=${bytes}`

/** The playhead is handed in, because it stays when newer marks come. */
const createMarks = (bookmarks, durationMs, playhead) => {
  const ranges = bookmarks.map(({ startMs, endMs }) => {
    const range = element('span', { className: 'range' })
    range.style.left = toPercent(startMs, durationMs)
    range.style.width = toPercent(endMs - startMs, durationMs)
    return range
  })
  const markers = bookmarks.flatMap(bookmark => bookmark.tags.map(tag => {
    const text = `${tag.label}${tag.notAssisted ? ` (${flag})` : ''}, ${toClock(tag.atMs)}`
    const marker = element('button', { type: 'button', className: `marker ${laneOf(tag.kind)}`, title: text, ariaLabel: text, onclick: playFrom(startOfTag(bookmark, tag)) })
    marker.dataset.kind = tag.notAssisted ? 'notAssisted' : tag.kind
    marker.style.left = toPercent(tag.atMs, durationMs)
    return marker
  }))
  return [...ranges, playhead, ...markers]
}

const createPart = (recordId, { part, durationMs, bytes }, bookmarks, showNumber) => {
  const video = element('video', { controls: true, preload: 'metadata', src: toVideoPath(recordId, { part, bytes }) })
  const playhead = element('span', { className: 'playhead' })
  video.ontimeupdate = () => { playhead.style.left = toPercent(video.currentTime * 1000, durationMs) }

  return element('section', { id: `part-${part}` },
    ...(showNumber ? [element('h2', {}, `Part ${part}`)] : []),
    video,
    element('div', { className: 'timeline' }, ...createMarks(bookmarks, durationMs, playhead)),
    createList(bookmarks))
}

/** The size is kept on the page, not in the button, so it stays when the recording is drawn again. */
const createSizeButton = () => {
  const toText = () => document.body.classList.contains('big-video') ? 'Make smaller' : 'Make bigger'
  const button = element('button', { type: 'button', className: 'small size', onclick: () => {
    document.body.classList.toggle('big-video')
    button.textContent = toText()
  } }, toText())
  return button
}

const ofPart = (bookmarks, { part }) => bookmarks.filter(bookmark => bookmark.part === part)

/** The damage of a fight comes some time after the game, and a setting hides objectives. The videos stay as they are, maybe one is playing. */
export const updateMarks = ({ parts, bookmarks }) => parts.forEach(part => {
  const section = $(`part-${part.part}`)
  const [timeline, playhead] = ['.timeline', '.playhead'].map(name => section.querySelector(name))
  timeline.replaceChildren(...createMarks(ofPart(bookmarks, part), part.durationMs, playhead))
  section.lastElementChild.replaceWith(createList(ofPart(bookmarks, part)))
})

/** Adds my spells to the lists on the page. It stops when a list leaves the page, because another game or a newer list took its place. */
export const showCasts = async ({ row, finished, parts, bookmarks, match }) => {
  if (!finished) return // the video still grows
  const spells = match?.teams.flatMap(team => team.players).find(player => player.isMe)?.spells ?? []
  for (const part of parts) {
    const list = document.querySelector(`#part-${part.part} > .bookmarks`)
    if (!list) continue
    list.ariaBusy = 'true'
    await readCasts(toVideoPath(row.recordId, part), ofPart(bookmarks, part), {
      show: (casts, index) => list.children[index].append(createCasts(casts, spells)),
      isWanted: () => list.isConnected,
    }).finally(() => { list.ariaBusy = null })
  }
}

/** Everything about the recording of a game: video, timeline and events for each part. */
export const createRecording = ({ row, parts, bookmarks }) => parts.length > 0
  ? [createSizeButton(), ...parts.map(part => createPart(row.recordId, part, ofPart(bookmarks, part), parts.length > 1))]
  : [element('p', { className: 'quiet' }, row.recordId === null ? 'This match was not recorded.' : 'The video of this game was deleted to make room.')]
