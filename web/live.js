import { createPicture, element, toClock, toRate } from './elements.js'
import { createIcon, tooltip } from './tooltip.js'

// The game that runs now: what the scoreboard of the game shows, for both teams.

// --- Calculations ---

const plural = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`
const toGold = gold => `${gold.toLocaleString()} gold`

/** `toText` gives the difference its unit. */
const toLead = (mine, theirs, toText) => mine === theirs ? 'Even' : `${toText(Math.abs(mine - theirs))} ${mine > theirs ? 'ahead' : 'behind'}`

const toPerMinute = (count, seconds) => toRate(seconds > 0 ? count / seconds * 60 : 0)

const toTeamTotals = team => [
  plural(team.kills, 'kill'), `${toGold(team.itemGold)} in items`, plural(team.towers, 'tower'),
  plural(team.dragons, 'dragon'), plural(team.barons, 'baron'), plural(team.heralds, 'herald'), plural(team.grubs, 'grub'),
].join(', ')

// --- Elements ---

const createFact = (name, value, detail) => element('div', {}, element('dt', {}, name), element('dd', {}, element('strong', {}, value), ...(detail ? [` ${detail}`] : [])))

const columns = ['Champion', 'Level', 'KDA', 'CS', 'Wards', 'Items worth', 'Items']

const createPlayer = player => {
  const line = element('tr', {},
    element('td', {}, element('div', { className: 'player' },
      createPicture('champion', { id: player.championId, name: '' }),
      element('span', { className: 'spells' }, ...player.spells.map(spell => createIcon('spell', spell))),
      element('span', {},
        element('strong', {}, player.champion),
        element('small', {}, player.isDead ? `Dead for ${player.respawnSeconds} s` : player.isMe ? 'You' : player.name)))),
    ...[player.level, `${player.kills}/${player.deaths}/${player.assists}`, player.cs, player.wardScore, player.itemGold.toLocaleString()].map(text => element('td', {}, String(text))),
    element('td', { className: 'items' }, ...player.items.map(item => createIcon('item', item))))
  if (player.isDead) line.dataset.dead = ''
  line.ariaSelected = String(player.isMe)
  return line
}

const createTeam = team => element('table', {},
  element('caption', {}, element('strong', {}, team.isMine ? 'Your team' : 'Enemy team'), element('span', { className: 'quiet' }, toTeamTotals(team))),
  element('thead', {}, element('tr', {}, ...columns.map(column => element('th', { scope: 'col' }, column)))),
  element('tbody', {}, ...team.players.map(createPlayer)))

/** The whole tab. `live` is null while no game runs, and while one loads. */
export const createLive = live => {
  if (!live) return [element('p', { className: 'empty' }, 'No game is running. The numbers come when a game starts.')]
  const [mine, theirs] = live.teams
  const me = live.teams.flatMap(team => team.players).find(player => player.isMe)
  return [
    element('section', { className: 'card' },
      createPicture('champion', { id: me?.championId ?? null, name: me?.champion }),
      element('div', { className: 'who' },
        element('h1', {}, me?.champion ?? 'Game'),
        element('p', { className: 'quiet' }, `${toClock(live.gameTimeSeconds * 1000)}, ${live.gameMode}`)),
      element('div', { className: 'score' },
        element('strong', {}, me ? `${me.kills}/${me.deaths}/${me.assists}` : ''),
        element('span', {}, mine && theirs ? `${mine.kills} to ${theirs.kills} kills` : '')),
      element('dl', { className: 'facts' },
        createFact('Gold to spend', live.gold.toLocaleString()),
        ...(me ? [createFact('CS', String(me.cs), `${toPerMinute(me.cs, live.gameTimeSeconds)} per minute`), createFact('Level', String(me.level))] : []),
        ...(mine && theirs ? [createFact('Items of the teams', toLead(mine.itemGold, theirs.itemGold, toGold)), createFact('Kills', toLead(mine.kills, theirs.kills, count => plural(count, 'kill')))] : []))),
    ...live.teams.map(createTeam),
    tooltip,
  ]
}
