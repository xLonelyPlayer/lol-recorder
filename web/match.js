import { createPicture, element, resultTexts, toClock, toDate, toPercent, toRate, toRatio } from './elements.js'
import { createIcon, tooltip, withTooltip } from './tooltip.js'

// --- Calculations ---

const toCount = value => Math.round(value).toLocaleString()
const toKda = ({ kills, deaths, assists }) => `${kills}/${deaths}/${assists}`

/** League's texts have plain numbers. Long ones get the same separators as the rest of the page. */
const toReadable = text => text.replace(/\d{4,}/g, digits => Number(digits).toLocaleString())
const toRuneTexts = ({ values }) => values.map(({ label, value }) => `${label ? `${label}: ` : ''}${toReadable(value)}`)

const toPath = (timesMs, values, max) => values.map((value, i) => `${i === 0 ? 'M' : 'L'}${timesMs[i] / timesMs.at(-1) * 1000},${1000 - value / max * 1000}`).join('')

// --- Elements ---

const createLine = (path, className) => {
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  line.setAttribute('d', path)
  line.setAttribute('class', className)
  return line
}

/**
 * One value at each minute. The scale is the same for all players of the match, so switching players shows who had more.
 * My own line stays as a reference while another player is shown.
 * There is no axis: the card has the totals, and pointing at the graph shows the value and the time.
 */
const createChart = ({ title, className, timesMs, valuesOf, player, me, players }) => {
  const values = valuesOf(player)
  const reference = player.isMe || !me ? null : valuesOf(me)
  const max = Math.max(1, ...players.flatMap(valuesOf))
  const endMs = timesMs.at(-1)

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 1000 1000')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.setAttribute('aria-hidden', 'true')
  svg.append(...(reference ? [createLine(toPath(timesMs, reference, max), 'reference')] : []), createLine(toPath(timesMs, values, max), 'line'))

  const crosshair = element('span', { className: 'crosshair', hidden: true })
  const dot = element('span', { className: 'dot', hidden: true })
  const readout = element('output', {})
  const show = index => {
    const isEnd = index === null
    const i = isEnd ? values.length - 1 : index
    const gained = i > 0 ? `, +${toCount(values[i] - values[i - 1])} this minute` : ''
    readout.replaceChildren(
      element('span', {}, ...(isEnd ? [] : [element('strong', {}, toCount(values[i])), ` at ${toClock(timesMs[i])}${gained}`])),
      ...(reference ? [element('span', { className: 'reference-key' }, `you ${toCount(reference[i])}`)] : []))
    crosshair.hidden = dot.hidden = isEnd
    crosshair.style.left = dot.style.left = toPercent(timesMs[i], endMs)
    dot.style.bottom = toPercent(values[i], max)
  }
  show(null)

  let shown = null
  const move = index => { shown = index; show(index) }
  const plot = element('div', {
    className: 'plot', tabIndex: 0, role: 'group', ariaLabel: `${title} at each minute. Use the left and right arrow keys.`,
    onpointermove: event => {
      const box = plot.getBoundingClientRect()
      const timeMs = (event.clientX - box.left) / box.width * endMs
      move(timesMs.reduce((best, time, i) => Math.abs(time - timeMs) < Math.abs(timesMs[best] - timeMs) ? i : best, 0))
    },
    onpointerleave: () => move(null),
    onblur: () => move(null),
    onkeydown: event => {
      const change = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
      if (!change) return
      event.preventDefault()
      move(Math.min(values.length - 1, Math.max(0, (shown ?? (change < 0 ? values.length : -1)) + change)))
    },
  }, svg, crosshair, dot)

  return element('figure', { className: `chart ${className}` },
    element('figcaption', {}, element('h2', {}, title), readout),
    plot)
}

const createFact = (name, value, detail) => element('div', {}, element('dt', {}, name), element('dd', {}, element('strong', {}, value), ...(detail ? [` ${detail}`] : [])))

const createResult = (result, text) => {
  const shown = element('span', { className: 'result' }, text)
  shown.dataset.result = result
  return shown
}

/** The large card at the top: one player with all numbers, and `details` in one row below them. */
const createCard = (row, player, team, me, onSelect, details) => {
  const result = row.result === 'remake' ? 'remake' : team.isWin ? 'win' : 'loss'
  return element('section', { className: 'card', id: 'card' },
    createPicture('champion', { id: player.championId, name: player.champion }),
    element('div', { className: 'who' },
      element('h1', {}, player.champion),
      element('p', {}, createResult(result, resultTexts[result]), `, ${toClock(row.durationSeconds * 1000)}, ${row.queue}, ${toDate(row.startedAt)}`),
      player.isMe || !me
        ? element('p', { className: 'quiet' }, 'You')
        : element('p', { className: 'quiet' }, `${player.name} `, element('button', { type: 'button', className: 'small', onclick: () => onSelect(me.id) }, `Back to ${me.champion} (you)`))),
    element('div', { className: 'score' },
      element('strong', {}, toKda(player)),
      element('span', {}, `${toRatio(player, ' KDA')}, in ${Math.round(player.killShare * 100)}% of team kills`)),
    element('dl', { className: 'facts' },
      createFact('CS', toCount(player.cs), `${toRate(player.csPerMinute)} per minute`),
      createFact('Gold', toCount(player.gold), `${toCount(player.goldPerMinute)} per minute`),
      createFact('Damage to champions', toCount(player.damage)),
      createFact('Damage taken', toCount(player.damageTaken)),
      createFact('Vision score', toCount(player.vision)),
      createFact('Level', toCount(player.level))),
    element('div', { className: 'details' }, ...details))
}

const createGear = player => element('div', { className: 'gear' },
  ...player.spells.map(spell => createIcon('spell', spell, { isFocusable: true })),
  element('span', { className: 'gap' }),
  ...player.items.map(item => createIcon('item', item, { isFocusable: true })))

/** The first tree above the second one. What each rune did is in its box, and in the table of all players. */
const createRunes = player => element('div', { className: 'runes', role: 'group', ariaLabel: 'Runes' },
  ...player.runes.map(rune => createIcon('rune', rune, { results: toRuneTexts(rune), isFocusable: true })))

const createPlayerName = player => element('span', {}, element('strong', {}, player.champion), element('small', {}, player.isMe ? 'You' : player.name))

/** Runes of everyone. A cell shows the first value, its box shows all of them. */
const createRuneTable = (teams, selectedId, onSelect) => element('table', { className: 'rune-table' },
  element('caption', {}, element('strong', {}, 'Runes of all players'), element('span', { className: 'quiet' }, 'Rest the mouse on a rune to see what its value means')),
  element('thead', {}, element('tr', {},
    element('th', { scope: 'col' }, 'Champion'), element('th', { scope: 'col' }, 'Keystone'),
    element('th', { scope: 'colgroup', colSpan: 3 }, 'First tree'), element('th', { scope: 'colgroup', colSpan: 2 }, 'Second tree'))),
  ...teams.map(team => element('tbody', {}, ...team.players.map(player => {
    const line = element('tr', { onclick: () => onSelect(player.id) },
      element('td', {}, element('button', { type: 'button' }, createPicture('champion', { id: player.championId, name: '' }), createPlayerName(player))),
      ...player.runes.map(rune => withTooltip(element('td', {}, createPicture('rune', rune), element('span', {}, toReadable(rune.values[0]?.value ?? ''))), 'rune', rune, toRuneTexts(rune))))
    line.ariaSelected = String(player.id === selectedId)
    return line
  }))))

const columns = ['Champion', 'KDA', 'CS', 'Gold', 'Damage', 'Vision', 'Items']
const plural = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`

const createTeam = (team, row, isMine, selectedId, onSelect) => {
  const result = row.result === 'remake' ? 'remake' : team.isWin ? 'win' : 'loss'
  const totals = [plural(team.kills, 'kill'), `${toCount(team.gold)} gold`, plural(team.towers, 'tower'), plural(team.dragons, 'dragon'), plural(team.barons, 'baron'), plural(team.heralds, 'herald'), plural(team.grubs, 'grub')]
  return element('table', {},
    element('caption', {}, element('strong', {}, isMine ? 'Your team' : 'Enemy team'), ' ', createResult(result, resultTexts[result]), element('span', { className: 'quiet' }, totals.join(', '))),
    element('thead', {}, element('tr', {}, ...columns.map(column => element('th', { scope: 'col' }, column)))),
    element('tbody', {}, ...team.players.map(player => {
      const line = element('tr', { onclick: () => onSelect(player.id) },
        element('td', {}, element('button', { type: 'button', id: `player-${player.id}`, ariaPressed: String(player.id === selectedId) },
          createPicture('champion', { id: player.championId, name: '' }),
          element('span', { className: 'spells' }, ...player.spells.map(spell => createIcon('spell', spell))),
          createPlayerName(player))),
        ...[toKda(player), toCount(player.cs), toCount(player.gold), toCount(player.damage), toCount(player.vision)].map(text => element('td', {}, text)),
        element('td', { className: 'items' }, ...player.items.map(item => createIcon('item', item))))
      line.ariaSelected = String(player.id === selectedId)
      return line
    })))
}

/** The whole middle of the page. `selectedId` is the player in the card, null for me. */
export const createMatch = ({ row, match }, selectedId, onSelect) => {
  if (!match) {
    return [element('section', { className: 'card' },
      createPicture('champion', { id: row.championId, name: row.champion }),
      element('div', { className: 'who' },
        element('h1', {}, row.champion),
        element('p', {}, `${toClock(row.durationSeconds * 1000)}, ${row.queue}, ${toDate(row.startedAt)}`))),
    element('p', { className: 'quiet' }, 'No match data yet. League sends it about two minutes after a game, and only while the League client is open.')]
  }
  const players = match.teams.flatMap(team => team.players)
  const me = players.find(player => player.isMe)
  const player = players.find(known => known.id === selectedId) ?? me ?? players[0]
  const teamOf = ({ id }) => match.teams.find(team => team.players.some(known => known.id === id))
  const teams = match.teams.toSorted((a, b) => Number(b === (me && teamOf(me))) - Number(a === (me && teamOf(me))))
  const shared = { timesMs: match.timesMs, player, me, players }
  return [
    createCard(row, player, teamOf(player), me, onSelect, [
      createGear(player),
      match.timesMs.length > 1
        ? element('div', { className: 'charts' },
          createChart({ ...shared, title: 'Gold', className: 'gold-chart', valuesOf: known => known.goldAt }),
          createChart({ ...shared, title: 'CS', className: 'cs-chart', valuesOf: known => known.csAt }))
        : element('p', { className: 'charts quiet' }, 'No graphs yet. League sends them after the match, while the League client is open.'),
      // Some modes have no runes.
      ...(player.runes.length > 0 ? [createRunes(player)] : []),
    ]),
    ...teams.map(team => createTeam(team, row, me !== undefined && team === teamOf(me), player.id, onSelect)),
    ...(players.some(known => known.runes.length > 0) ? [createRuneTable(teams, player.id, onSelect)] : []),
    tooltip,
  ]
}
