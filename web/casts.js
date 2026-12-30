import { element } from './elements.js'

// Nothing that League or Riot sends says when a spell was cast. The recording shows my own spells, so they are read from there.

// --- Data ---

/** Inside of my spell icons in the game picture. Measured with the HUD size of this PC, see docs/checks.md. */
const picture = { width: 1920, height: 1080 }
const strip = { x: 943, y: 994, width: 107, height: 19 }
const icons = [
  { slot: 'R', x: 0, y: 1, width: 30, height: 18 },
  { slot: 'D', x: 49, y: 0, width: 24, height: 18 },
  { slot: 'F', x: 83, y: 0, width: 24, height: 18 },
]
const stepMs = 1000

// --- Calculations ---

/**
 * How much of an icon has the dark blue of a cooldown, 0 to 1. Right after a cast that is most of it, for every spell.
 * Null when the icon says nothing: the picture is black, or the icon is red because I pressed it while I could not cast.
 */
export const readCooldown = pixels => {
  const count = pixels.length / 4
  let [light, blue, red] = [0, 0, 0]
  for (let at = 0; at < pixels.length; at += 4) {
    const [r, g, b] = [pixels[at], pixels[at + 1], pixels[at + 2]]
    light += Math.max(r, g, b)
    // Neither the bright blue of Ghost nor the white of the numbers.
    if (r < 60 && g >= 40 && g <= 110 && b >= 70 && b <= 150 && b > g + 15) blue++
    if (r > 70 && g < r / 4 && b < r / 3 && Math.abs(g - b) < 12) red++
  }
  return light / count < 25 || red / count >= 0.08 ? null : blue / count
}

/**
 * My casts in samples of one fight, each with the last moment at which the spell was still ready.
 * The blue shrinks while a cooldown runs, so it only grows with a cast. It has to stay for the next seconds, because
 * a lockout of a few seconds looks the same at first. Taliyah's R has one whenever she is hurt.
 * An ultimate with a cooldown below about 25 seconds counts as a lockout too and is missing.
 */
export const findCasts = samples => icons.flatMap(({ slot }) => {
  const readable = samples.filter(sample => sample[slot] !== null)
  return readable.slice(1).flatMap((sample, i) => {
    const [before, now] = [readable[i], sample[slot]]
    const isCooldown = now >= 0.5 && now - before[slot] >= 0.25
    const stays = readable.slice(i + 1, i + 6).every(later => later[slot] >= now * 0.85)
    return isCooldown && stays ? [{ slot, atMs: before.atMs }] : []
  })
}).toSorted((a, b) => a.atMs - b.atMs)

/** The casts of a range that was read before. Undefined when it was not. Other ranges come and go, because a setting hides objectives. */
export const findKnown = ({ ranges, casts }, { startMs, endMs }) => casts[ranges.findIndex(range => range.startMs === startMs && range.endMs === endMs)]

const toTimes = ({ startMs, endMs }) => Array.from({ length: Math.ceil((endMs - startMs) / stepMs) }, (_, i) => startMs + i * stepMs)

// --- Actions ---

const waitFor = (video, event) => new Promise((resolve, reject) => {
  video.addEventListener(event, resolve, { once: true })
  video.addEventListener('error', () => reject(video.error), { once: true })
})

/** A second video that nobody sees, so the one on the page keeps its place. */
const openVideo = async src => {
  const video = element('video', { muted: true, preload: 'auto', src })
  await waitFor(video, 'loadeddata')
  const context = new OffscreenCanvas(strip.width, strip.height).getContext('2d', { willReadFrequently: true })
  const [scaleX, scaleY] = [video.videoWidth / picture.width, video.videoHeight / picture.height]
  return {
    readSample: async atMs => {
      const sought = waitFor(video, 'seeked')
      video.currentTime = atMs / 1000
      await sought
      context.drawImage(video, strip.x * scaleX, strip.y * scaleY, strip.width * scaleX, strip.height * scaleY, 0, 0, strip.width, strip.height)
      return { atMs, ...Object.fromEntries(icons.map(({ slot, x, y, width, height }) => [slot, readCooldown(context.getImageData(x, y, width, height).data)])) }
    },
    close: () => {
      video.removeAttribute('src')
      video.load()
    },
  }
}

const load = key => JSON.parse(localStorage.getItem(key)) ?? { ranges: [], casts: [] }

/** Loads again first, because the reader of an older list can still save its last range. */
// ponytail: never cleaned up. There is room for about 2,000 games, then the entries of deleted videos have to go.
const save = (key, { startMs, endMs }, found) => {
  const { ranges, casts } = load(key)
  localStorage.setItem(key, JSON.stringify({ ranges: [...ranges, { startMs, endMs }], casts: [...casts, found] }))
}

/**
 * Calls `show` with the casts of each range: at once for those that were read before, then one after the other. Reading
 * a whole game takes about 40 seconds and stops when a newer list comes, so each range is kept as soon as it is read.
 * The path has the size of the file in it, so a video that was cut is read again.
 */
export const readCasts = async (src, bookmarks, { show, isWanted }) => {
  const key = `casts ${src}`
  const known = load(key)
  const groups = bookmarks.map((range, index) => ({ range, index, casts: findKnown(known, range) }))
  groups.filter(({ casts }) => casts).forEach(({ casts, index }) => show(casts, index))
  const unread = groups.filter(({ casts }) => !casts)
  if (unread.length === 0) return

  const video = await openVideo(src)
  try {
    for (const { range, index } of unread) {
      const samples = []
      for (const atMs of toTimes(range)) {
        if (!isWanted()) return
        samples.push(await video.readSample(atMs))
      }
      const casts = findCasts(samples)
      save(key, range, casts)
      show(casts, index)
    }
  } finally {
    video.close()
  }
}
