// Names come from other players. They go into the page as text only, never as HTML.

/** Creates an element. Children are elements or text. */
export const element = (tag, properties = {}, ...children) => {
  const created = Object.assign(document.createElement(tag), properties)
  created.append(...children)
  return created
}

export const $ = id => document.getElementById(id)

/** Asks the recorder. When it refuses, the error has the reason in words. */
export const fetchJson = async (path, options) => {
  const response = await fetch(path, options)
  if (!response.ok) throw new Error(await response.text())
  return response.json()
}

export const resultTexts = { win: 'Win', loss: 'Loss', remake: 'Remake', unknown: 'No result' }

/** One decimal, such as "7.2". */
export const toRate = value => value.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
/** Kills and assists for each death. The unit stands behind a number only. */
export const toRatio = ({ kills, deaths, assists }, unit = '') => deaths === 0 ? 'Never died' : `${toRate((kills + assists) / deaths)}${unit}`

const twoDigits = number => String(number).padStart(2, '0')
export const toClock = ms => `${Math.floor(ms / 60000)}:${twoDigits(Math.floor(ms / 1000) % 60)}`
export const toDate = ms => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const toPercent = (part, whole) => `${Math.min(100, Math.max(0, part / whole * 100))}%`

/** Picture of a champion, an item or a spell. A plain spot stands in for a picture that is missing. */
export const createPicture = (kind, thing) => {
  const className = `picture ${kind}`
  if (!thing || thing.id === null) return element('span', { className })
  const picture = element('img', { className, src: `/assets/${kind}/${thing.id}.png`, alt: thing.name ?? '' })
  picture.onerror = () => picture.replaceWith(element('span', { className }))
  return picture
}

/** A spell that was used. Ultimates and unknown spells have no picture here, so their key stands in. */
export const createUsedSpell = ({ id, name }, title) => id
  ? Object.assign(createPicture('spell', { id, name }), { title })
  : element('span', { className: 'picture key-cap', title }, name)
