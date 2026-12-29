import { element, toClock, toPercent } from './elements.js'

/** Above the line: I did well. Below: I died. On the line: objectives. */
const laneOf = kind => ({ kill: 'above', assist: 'above', death: 'below' })[kind] ?? 'on'

/** Every tag gets the same run-up as the first one, also inside a long fight. */
const startOfTag = (bookmark, tag) => Math.max(bookmark.startMs, tag.atMs - (bookmark.tags[0].atMs - bookmark.startMs))

const createPart = (recordId, { part, durationMs, bytes }, bookmarks, showNumber) => {
  const video = element('video', { controls: true, preload: 'metadata', src: `/video/${recordId}/${part}?bytes=${bytes}` })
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
    bookmarks.length > 0 ? element('ol', { className: 'bookmarks' }, ...list) : element('p', { className: 'quiet' }, 'No events in this video.'))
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

/** Everything about the recording of a game: video, timeline and events for each part. */
export const createRecording = ({ row, parts, bookmarks }) => parts.length > 0
  ? [createSizeButton(), ...parts.map(part => createPart(row.recordId, part, bookmarks.filter(bookmark => bookmark.part === part.part), parts.length > 1))]
  : [element('p', { className: 'quiet' }, row.recordId === null ? 'This match was not recorded.' : 'The video of this game was deleted to make room.')]
