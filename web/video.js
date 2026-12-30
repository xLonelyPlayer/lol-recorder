import { readCasts } from './casts.js'
import { $, createUsedSpell, element, toClock, toPercent } from './elements.js'
import { createDamageSummary, createFight, createTotals, toMyTotals } from './fights.js'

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

/**
 * The event that the video shows: the nearest one of the group that plays. The next one takes over halfway between the
 * two, or at once when both happen together. Between two groups it is the next event, which does not play yet. Null after the last one.
 */
export const findCurrent = (bookmarks, ms) => {
  const bookmark = bookmarks.find(({ endMs }) => ms < endMs)
  if (!bookmark) return null
  const { startMs, tags } = bookmark
  const tag = tags.findLast((tag, i) => i === 0 || ms >= (tags[i - 1].atMs + tag.atMs) / 2)
  return { bookmark, tag, isPlaying: ms >= startMs }
}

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

const createGroup = bookmark => {
  const totals = toMyTotals(bookmark.tags.flatMap(({ fight }) => fight ?? []))
  return element('li', {},
    element('button', { type: 'button', className: 'time', title: 'Play all of these events', onclick: playMoment(bookmark.startMs, bookmark.endMs) }, toClock(bookmark.startMs)),
    ...(totals ? [createTotals(totals)] : []),
    ...bookmark.tags.map(tag => createEvent(tag, bookmark)))
}

const createList = bookmarks => bookmarks.length === 0
  ? element('p', { className: 'quiet' }, 'No events in this video.')
  : element('ol', { className: 'bookmarks' }, ...bookmarks.map(createGroup))

/** My spells in one group of events, at the end of its first line. A click plays the cast and the rest of the group. */
const createCasts = (casts, spells, { endMs }) => element('div', { className: 'casts' }, ...casts.map(({ slot, atMs }) => {
  const spell = { D: spells[0], F: spells[1] }[slot] ?? { id: null, name: slot }
  const text = `You used ${spell.name} at ${toClock(atMs)}`
  return element('button', { type: 'button', ariaLabel: text, onclick: playMoment(Math.max(0, atMs - 2000), endMs) }, createUsedSpell(spell, text))
}))

/** The event that plays, or the next one. The spells are copies of the pictures in the list. */
const createCurrent = ({ bookmark, tag, isPlaying }, spells) => {
  const name = element('button', { type: 'button', title: 'Play this event' }, tag.label)
  name.dataset.kind = tag.notAssisted ? 'notAssisted' : tag.kind
  return [
    element('p', { className: 'quiet' }, isPlaying ? toClock(tag.atMs) : `Next at ${toClock(bookmark.startMs)}`,
      element('span', { className: 'used' }, ...spells.map(picture => picture.cloneNode(true)))),
    element('p', { className: 'name' }, name, ...(tag.notAssisted ? [element('small', {}, flag)] : []), ...(tag.fight?.isDuel ? [element('small', {}, '1v1')] : [])),
    ...(tag.fight ? createDamageSummary(tag.fight) : []),
  ]
}

const showCard = (card, current, spells) => {
  const isFocused = card.contains(document.activeElement)
  card.dataset.playing = String(current?.isPlaying ?? false)
  // The name is a button for the keyboard, and its click arrives here too.
  card.onclick = current && playMoment(current.tag.startMs, current.bookmark.endMs)
  card.replaceChildren(...(current ? createCurrent(current, spells) : [element('p', { className: 'quiet' }, 'No more events in this video.')]))
  if (isFocused) card.querySelector('button')?.focus({ preventScroll: true })
}

/** Scrolls only the list, and only when the line is out of view. A list without a scrollbar of its own stays where it is. */
const revealLine = (list, line) => {
  const [seen, wanted] = [list, line].map(one => one.getBoundingClientRect())
  if (wanted.top >= seen.top && wanted.bottom <= seen.bottom) return
  list.scrollTo({ top: list.scrollTop + wanted.top - seen.top - (seen.height - wanted.height) / 2, behavior: 'smooth' })
}

/** Keeps the playhead, the highlighted event and the card with the video. Newer marks need a new call. */
const followVideo = (section, bookmarks, durationMs) => {
  const [video, playhead, card] = ['video', '.playhead', '.now'].map(name => section.querySelector(name))
  const list = section.lastElementChild
  const tags = bookmarks.flatMap(bookmark => bookmark.tags)
  const [lines, markers] = [list.querySelectorAll('.event, .fight > summary'), section.querySelectorAll('.marker')]
  let shown = ''
  card.hidden = tags.length === 0
  video.ontimeupdate = () => {
    const ms = video.currentTime * 1000
    playhead.style.left = toPercent(ms, durationMs)
    const current = findCurrent(bookmarks, ms)
    const index = tags.indexOf(current?.tag)
    const spells = [...list.children[bookmarks.indexOf(current?.bookmark)]?.querySelectorAll('.casts .picture') ?? []]
    const next = JSON.stringify([index, current?.isPlaying, spells.length])
    if (next === shown) return
    shown = next
    const isCurrent = i => current?.isPlaying === true && i === index
    for (const all of [lines, markers]) all.forEach((one, i) => { one.ariaCurrent = isCurrent(i) ? 'true' : null })
    showCard(card, current, spells)
    if (current?.isPlaying) revealLine(list, lines[index])
  }
  video.ontimeupdate()
}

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

const createPart = (recordId, { part, durationMs, bytes }, bookmarks, seconds, showNumber, isOnStage) => {
  // The position can be set before the video is loaded. It starts there then.
  const video = element('video', { controls: true, preload: 'metadata', src: toVideoPath(recordId, { part, bytes }), currentTime: seconds, onplay: () => putOnStage(section) })
  const section = element('section', { id: `part-${part}`, className: isOnStage ? 'on-stage' : '' },
    ...(showNumber ? [element('h2', {}, `Part ${part}`)] : []),
    video,
    element('div', { className: 'now' }),
    element('div', { className: 'timeline' }, ...createMarks(bookmarks, durationMs, element('span', { className: 'playhead' }))),
    createList(bookmarks))
  followVideo(section, bookmarks, durationMs)
  return section
}

/** The video that plays takes the large place, see style.css. A game has several videos when the recorder was started again during it. */
const putOnStage = section => document.querySelectorAll('#recording > section').forEach(one => one.classList.toggle('on-stage', one === section))

/**
 * Lets the video and the numbers of the match change places. Only the style changes, because a video that is moved on the page stops.
 * The choice is kept on the page, not in the button, so it stays when the recording is drawn again.
 */
const createSwitch = () => {
  const toText = () => document.body.classList.contains('video-first') ? 'Switch to overview' : 'Switch to video'
  const button = element('button', { type: 'button', className: 'small switch', onclick: () => {
    document.body.classList.toggle('video-first')
    button.textContent = toText()
    // The list has another height now.
    document.querySelectorAll('#recording .bookmarks').forEach(list => {
      const line = list.querySelector('[aria-current]')
      if (line) revealLine(list, line)
    })
  } }, toText())
  return button
}

/** The damage of a fight comes some time after the game, and a setting hides objectives. The videos stay as they are, maybe one is playing. */
export const updateMarks = ({ parts, bookmarks }) => parts.forEach(part => {
  const section = $(`part-${part.part}`)
  const [timeline, playhead] = ['.timeline', '.playhead'].map(name => section.querySelector(name))
  timeline.replaceChildren(...createMarks(ofPart(bookmarks, part), part.durationMs, playhead))
  section.lastElementChild.replaceWith(createList(ofPart(bookmarks, part)))
  followVideo(section, ofPart(bookmarks, part), part.durationMs)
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
      show: (casts, index) => {
        list.children[index].append(createCasts(casts, spells, groups[index]))
        list.closest('section')?.querySelector('video').ontimeupdate() // the card shows them too, also while the video is paused
      },
      isWanted: () => list.isConnected,
    }).finally(() => { list.ariaBusy = null })
  }
}

/** Position in each part of the video on the page: { <part>: <seconds> }. */
export const readSeconds = () => Object.fromEntries([...document.querySelectorAll('#recording > section')]
  .map(section => [section.id.replace('part-', ''), section.querySelector('video').currentTime]))

/** Everything about the recording of a game: video, timeline and events for each part. `seconds` is where each part stands. */
export const createRecording = ({ row, parts, bookmarks }, seconds = {}) => parts.length > 0
  ? [createSwitch(), ...parts.map((part, i) => createPart(row.recordId, part, ofPart(bookmarks, part), seconds[part.part] ?? 0, parts.length > 1, i === 0))]
  : [element('p', { className: 'quiet' }, row.recordId === null ? 'This match was not recorded.' : 'The video of this game was deleted to make room.')]
