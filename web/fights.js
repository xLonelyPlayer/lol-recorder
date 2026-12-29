import { createPicture, element } from './elements.js'

// --- Calculations ---

const toCount = value => value.toLocaleString()
const toTotal = groups => groups.reduce((sum, { total }) => sum + total, 0)
const amounts = [['physical', 'Physical'], ['magic', 'Magic'], ['true', 'True']]

/** Both directions of the damage. One without damage is left out. */
export const toSides = ({ victim, received, dealt }) => {
  const name = victim.isMe ? 'you' : victim.name
  return [[`Damage to ${name}`, received], [`Damage from ${name}`, dealt]]
    .filter(([, groups]) => groups.length > 0)
    .map(([title, groups]) => ({ title, total: toTotal(groups), groups }))
}

// --- Elements ---

const createAmount = (value, tone) => {
  const cell = element('td', {}, value > 0 ? toCount(value) : '')
  cell.dataset.tone = tone
  return cell
}

const createSpells = spells => element('table', {},
  element('thead', {}, element('tr', {}, ...['Spell', ...amounts.map(([, name]) => name), 'Total'].map(name => element('th', { scope: 'col' }, name)))),
  element('tbody', {}, ...spells.map(spell => element('tr', {},
    element('th', { scope: 'row', title: spell.name === 'Other' ? 'Items, runes and everything else that Riot sends without a name' : '' }, spell.name),
    ...amounts.map(([kind]) => createAmount(spell[kind], kind)),
    element('td', {}, toCount(spell.total))))))

/** One line for each player, turret, minion or monster. It opens to show the spells. */
const createGroup = ({ championId, name, isMe, total, spells }) => element('details', { className: 'damage' },
  element('summary', {}, createPicture('champion', { id: championId }), isMe ? `${name} (you) ` : `${name} `, element('span', {}, toCount(total))),
  createSpells(spells))

/** The line of a kill, a death or an assist. It opens to show who hurt the player that died, and whom that player hurt. */
export const createFight = ({ kind, label, fight }) => {
  const line = element('summary', {}, label, ...(fight.isDuel ? [element('span', { className: 'quiet' }, ' 1v1')] : []))
  line.dataset.kind = kind
  return element('details', { className: 'fight' }, line, ...toSides(fight).flatMap(({ title, total, groups }) => [
    element('h3', {}, `${title} `, element('span', {}, toCount(total))),
    ...groups.map(createGroup),
  ]))
}
