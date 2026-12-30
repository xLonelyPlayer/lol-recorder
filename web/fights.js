import { createPicture, createUsedSpell, element } from './elements.js'

// --- Calculations ---

const toCount = value => value.toLocaleString()
const toTotal = groups => groups.reduce((sum, { total }) => sum + total, 0)
const amounts = [['physical', 'Physical'], ['magic', 'Magic'], ['true', 'True']]

/** Both directions of the damage. One without damage is left out. */
export const toSides = ({ victim, received, dealt }) => {
  const name = victim.isMe ? 'you' : victim.name
  return [[`Damage to ${name}`, received, false], [`Damage from ${name}`, dealt, true]]
    .filter(([, groups]) => groups.length > 0)
    .map(([title, groups, isByVictim]) => ({ title, total: toTotal(groups), groups, isByVictim }))
}

/** Two sides of the same damage: at my deaths, and at the deaths of others. For each opponent the larger one counts. */
const toMyTotal = (atMine, atOthers) => {
  const totalOf = (groups, opponent) => toTotal(groups.filter(({ name }) => name === opponent))
  return [...new Set([...atMine, ...atOthers].map(({ name }) => name))]
    .reduce((sum, opponent) => sum + Math.max(totalOf(atMine, opponent), totalOf(atOthers, opponent)), 0)
}

/**
 * The damage that I did and took in a group of events. Null when Riot sent none.
 * When an opponent and I both die, both deaths have the damage between us, so it must not be added up.
 */
export const toMyTotals = fights => {
  if (fights.length === 0) return null
  const [mine, others] = [true, false].map(isMe => fights.filter(({ victim }) => victim.isMe === isMe))
  const withMe = side => others.flatMap(fight => fight[side].filter(({ isMe }) => isMe).map(({ total }) => ({ name: fight.victim.name, total })))
  return {
    dealt: toMyTotal(mine.flatMap(({ dealt }) => dealt), withMe('received')),
    taken: toMyTotal(mine.flatMap(({ received }) => received), withMe('dealt')),
  }
}

/** What the damage proves. Flash and other spells without damage leave no trace in Riot's data. */
const provenSpells = [{ id: null, name: 'R' }, { id: 14, name: 'Ignite' }, { id: 11, name: 'Smite' }]
export const toUsedSpells = groups => provenSpells.filter(({ name }) => groups.some(({ spells }) => spells.some(spell => spell.name === name)))

// --- Elements ---

const createUsed = groups => toUsedSpells(groups).map(spell => createUsedSpell(spell, `${spell.name} did damage in this fight`))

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

/** My damage in a whole group of events, for the line above them. */
export const createTotals = ({ dealt, taken }) => element('p', { className: 'totals', title: 'Your damage in this fight. Riot counts only damage around a death.' },
  ...[[dealt, 'dealt'], [taken, 'taken']].map(([value, name]) => element('span', {}, element('strong', {}, toCount(value)), ` ${name}`)))

/** Both directions of the damage in short: who did most of it, or got it. The list has the rest. */
export const createDamageSummary = fight => toSides(fight).flatMap(({ title, total, groups }) => [
  element('p', {}, title, element('span', { className: 'total' }, toCount(total))),
  element('p', { className: 'shares' },
    ...groups.slice(0, 4).map(({ championId, name, total }) => element('span', { title: name }, championId === null ? `${name} ` : createPicture('champion', { id: championId, name }), toCount(total))),
    ...(groups.length > 4 ? [`+${groups.length - 4}`] : [])),
])

/** One line for each player, turret, minion or monster. It opens to show the spells. `used` are pictures of the ones to point out. */
const createGroup = ({ championId, name, isMe, total, spells }, used) => element('details', { className: 'damage' },
  element('summary', {}, createPicture('champion', { id: championId }), isMe ? `${name} (you) ` : `${name} `, ...used, element('span', {}, toCount(total))),
  createSpells(spells))

/**
 * The line of a kill, a death or an assist. It opens to show who hurt the player that died, and whom that player hurt.
 * Opening it also plays the fight, closing it leaves the video alone.
 */
export const createFight = ({ kind, label, fight }, play) => {
  const line = element('summary', { onclick: event => { if (!line.parentElement.open) play(event) } }, label, ...(fight.isDuel ? [element('span', { className: 'quiet' }, ' 1v1')] : []))
  line.dataset.kind = kind
  return element('details', { className: 'fight' }, line, ...toSides(fight).flatMap(({ title, total, groups, isByVictim }) => [
    // The spells stand beside the one who used them: the victim is in the title, everyone else has a line.
    element('h3', {}, `${title} `, ...(isByVictim ? createUsed(groups) : []), element('span', {}, toCount(total))),
    ...groups.map(group => createGroup(group, isByVictim ? [] : createUsed([group]))),
  ]))
}
