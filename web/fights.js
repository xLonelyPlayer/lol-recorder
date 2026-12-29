import { createPicture, element } from './elements.js'

// --- Calculations ---

const toCount = value => value.toLocaleString()
const toTotal = groups => groups.reduce((sum, { total }) => sum + total, 0)
const amounts = [['physical', 'Physical'], ['magic', 'Magic'], ['true', 'True']]

export const toSummary = ({ victim, isDuel, received, dealt }) =>
  `${isDuel ? '1v1: ' : ''}${victim.isMe ? 'You' : victim.name} took ${toCount(toTotal(received))}, dealt ${toCount(toTotal(dealt))}`

// --- Elements ---

const createAmount = (value, tone) => {
  const cell = element('td', {}, value > 0 ? toCount(value) : '')
  cell.dataset.tone = tone
  return cell
}

/** One group of rows for each player, turret, minion or monster, with a row for each of its spells. */
const createTable = (title, groups) => element('table', { className: 'damage' },
  element('caption', {}, title),
  element('thead', {}, element('tr', {}, ...['Spell', ...amounts.map(([, name]) => name), 'Total'].map(name => element('th', { scope: 'col' }, name)))),
  ...groups.map(({ championId, name, isMe, total, spells }) => element('tbody', {},
    element('tr', {},
      element('th', { scope: 'rowgroup', colSpan: 4 }, createPicture('champion', { id: championId }), isMe ? `${name} (you)` : name),
      element('td', {}, toCount(total))),
    ...spells.map(spell => element('tr', {},
      element('th', { scope: 'row', title: spell.name === 'Other' ? 'Items, runes and everything else that Riot sends without a name' : '' }, spell.name),
      ...amounts.map(([kind]) => createAmount(spell[kind], kind)),
      element('td', {}, toCount(spell.total)))))))

/** Closed at first: who hurt the player that died, and whom that player hurt. */
export const createFight = fight => {
  const name = fight.victim.isMe ? 'you' : fight.victim.name
  return element('details', { className: 'fight' },
    element('summary', {}, toSummary(fight)),
    ...[[`Damage to ${name}`, fight.received], [`Damage from ${name}`, fight.dealt]]
      .filter(([, groups]) => groups.length > 0)
      .map(([title, groups]) => createTable(title, groups)))
}
