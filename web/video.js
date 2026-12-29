import { readCasts } from './casts.js'
import { $, createUsedSpell, element, toClock, toPercent } from './elements.js'
import { createFight } from './fights.js'

// --- Calculations ---

const jumpSeconds = 5
// ponytail: every recording has 60 frames per second. Read it from the file once `video.fps` in the settings differs.
const framesPerSecond = 60

/**
 * Where a key moves the video. Null when the key is not for the video. A step goes to the middle of the next frame,
 * because the edge between two frames can show either of them.
 */
export const toNewTime = ({ key, ctrlKey, altKey, shiftKey, metaKey }, seconds) => {
  const direction = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft')
  if (direction === 0 || altKey || shiftKey || metaKey) return null
  if (!ctrlKey) return seconds + direction * jumpSeconds
  const frame = Math.floor(seconds * framesPerSecond + 0.001)
  return (frame + direction + 0.5) / framesPerSecond
}

/** Above the line: I did well. Below: I died. On the line: objectives. */
const laneOf = kind => ({ kill: 'above', assist: 'above', death: 'below' })[kind] ?? 'on'

const toVideoPath = (recordId, { part, bytes }) => `/video/${recordId}/${part}?bytes=${bytes}`

const ofPart = (bookmarks, { part }) => bookmarks.filter(bookmark => bookmark.part === part)

const flag = 'not assisted'

// --- Actions ---

/**
 * Plays from one moment to another and pauses there. An event plays until the last one of its group ends.
 * A jump out of it forgets the end, so the video plays on from there.
 * Finds its video on the page, so newer marks can take the place of older ones while the video plays.
 */
const playMoment = (startMs, endMs) => event => {
  const video = event.currentTarget.closest('section').querySelector('video')
  const track = video.textTracks[0] ?? video.addTextTrack('metadata')
  if (track.cues[0]) track.removeCue(track.cues[0])
  const moment = new VTTCue(startMs / 1000, endMs / 1000, '')
  moment.pauseOnExit = true
  const forget = () => moment.track?.removeCue(moment)
  moment.onexit = forget
  // Chromium also pauses after a jump over the end. The browser rounds the time, so the start needs some room.
  video.onseeking = () => { if (video.currentTime < moment.startTime - 0.1 || video.currentTime >= moment.endTime) forget() }
  track.addCue(moment)
  video.currentTime = startMs / 1000
  video.play()
}

/** The keys move the video that plays, or the one that was used last. Fields and the graphs keep their own arrow keys. */
export const moveVideo = event => {
  if (event.target.closest?.('input, select, dialog, .plot')) return
  const videos = [...document.querySelectorAll('#recording video')]
  const video = videos.find(({ paused }) => !paused) ?? document.activeElement.closest('section')?.querySelector('video') ?? videos[0]
  const seconds = video && toNewTime(event, video.currentTime)
  if (seconds == null) return
  event.preventDefault()
  event.stopPropagation()
  if (event.ctrlKey) video.pause()
  video.currentTime = seconds
}

/** An event with damage also opens. */
const createEvent = (tag, { endMs }) => {
  const play = playMoment(tag.startMs, endMs)
  if (tag.fight) return createFight(tag, play)
  const line = element('button', { type: 'button', className: 'event', onclick: play }, tag.label, ...(tag.notAssisted ? [' ', element('small', {}, flag)] : []))
  line.dataset.kind = tag.notAssisted ? 'notAssisted' : tag.kind
  return line
}

const createList = bookmarks => bookmarks.length === 0
  ? element('p', { className: 'quiet' }, 'No events in this video.')
  : element('ol', { className: 'bookmarks' }, ...bookmarks.map(bookmark => element('li', {},
    element('button', { type: 'button', className: 'time', title: 'Play all of these events', onclick: playMoment(bookmark.startMs, bookmark.endMs) }, toClock(bookmark.startMs)),
    ...bookmark.tags.map(tag => createEvent(tag, bookmark)))))

/** My spells in one group of events, beside its first line. A click plays the cast and the rest of the group. */
const createCasts = (casts, spells, { endMs }) => element('div', { className: 'casts' }, ...casts.map(({ slot, atMs }) => {
  const spell = { D: spells[0], F: spells[1] }[slot] ?? { id: null, name: slot }
  const text = `You used ${spell.name} at ${toClock(atMs)}`
  return element('button', { type: 'button', ariaLabel: text, onclick: playMoment(Math.max(0, atMs - 2000), endMs) }, createUsedSpell(spell, text))
}))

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
    const marker = element('button', { type: 'button', className: `marker ${laneOf(tag.kind)}`, title: text, ariaLabel: text, onclick: playMoment(tag.startMs, bookmark.endMs) })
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
    const groups = ofPart(bookmarks, part)
    await readCasts(toVideoPath(row.recordId, part), groups, {
      show: (casts, index) => list.children[index].append(createCasts(casts, spells, groups[index])),
      isWanted: () => list.isConnected,
    }).finally(() => { list.ariaBusy = null })
  }
}

/** Everything about the recording of a game: video, timeline and events for each part. */
export const createRecording = ({ row, parts, bookmarks }) => parts.length > 0
  ? [createSizeButton(), ...parts.map(part => createPart(row.recordId, part, ofPart(bookmarks, part), parts.length > 1))]
  : [element('p', { className: 'quiet' }, row.recordId === null ? 'This match was not recorded.' : 'The video of this game was deleted to make room.')]
