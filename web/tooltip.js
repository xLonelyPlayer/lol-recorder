import { createPicture, element } from './elements.js'

/**
 * One box for all pictures of a match, with what the game shows about an item, a spell or a rune.
 * It has to be on the page inside the match: drawing the match again takes it off the page, and that closes it.
 */
export const tooltip = element('div', { id: 'tooltip', popover: 'manual', role: 'tooltip' })

const hide = () => {
  document.querySelector('[aria-describedby="tooltip"]')?.removeAttribute('aria-describedby')
  tooltip.hidePopover()
}
document.addEventListener('keydown', event => { if (event.key === 'Escape') hide() })

const createPiece = ({ text, tone }) => {
  if (!tone) return text
  const piece = element('span', {}, text)
  piece.dataset.tone = tone
  return piece
}

/** Two groups at most: the text of League, and what a rune did in this match. */
const createContent = (kind, { id, name, price, cooldownSeconds, lines }, results) => [
  element('header', {},
    // The name stands next to the picture, so the picture itself needs no text.
    createPicture(kind, { id }),
    element('strong', {}, name),
    ...(price > 0 ? [element('span', { className: 'price' }, `${price.toLocaleString()} gold`)] : []),
    ...(cooldownSeconds > 0 ? [element('span', {}, `Cooldown ${cooldownSeconds} s`)] : [])),
  ...[lines.map(line => line.map(createPiece)), results.map(text => [text])]
    .filter(group => group.length > 0)
    .map(group => element('div', {}, ...group.map(line => element('p', {}, ...line)))),
]

/** Shows the box while the mouse or the keyboard is on the target. `results` says what a rune did in this match. */
export const withTooltip = (target, kind, thing, results = []) => {
  const show = () => {
    hide()
    tooltip.replaceChildren(...createContent(kind, thing, results))
    target.setAttribute('aria-describedby', tooltip.id)
    // The source is also what the box is placed next to.
    tooltip.showPopover({ source: target })
  }
  return Object.assign(target, { onpointerenter: show, onfocus: show, onpointerleave: hide, onblur: hide })
}

/** Picture with its box. An empty slot has none. The keyboard reaches it only when `isFocusable` is set, or a table would have a hundred stops. */
export const createIcon = (kind, thing, { results, isFocusable = false } = {}) => thing
  ? withTooltip(element('span', { className: 'icon', role: 'img', ariaLabel: thing.name, ...(isFocusable && { tabIndex: 0 }) }, createPicture(kind, thing)), kind, thing, results)
  : createPicture(kind, thing)
