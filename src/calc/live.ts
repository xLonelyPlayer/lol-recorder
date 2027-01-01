import { fields, list, number, type Fields } from './fields.ts'
import type { Names } from './history.ts'
import { describe, type Described, type Things } from './match.ts'
import { aliasOf, namesOf, parseSnapshot } from './snapshot.ts'

/** One player of the running game, with what the scoreboard of the game shows. */
export type LivePlayer = {
  readonly isMe: boolean
  /** Null when the champion is newer than the stored names. */
  readonly championId: number | null
  readonly champion: string
  readonly name: string
  readonly level: number
  readonly isDead: boolean
  readonly respawnSeconds: number
  readonly kills: number
  readonly deaths: number
  readonly assists: number
  readonly cs: number
  readonly wardScore: number
  /** Full price of the items. The game does not tell the gold of other players. */
  readonly itemGold: number
  readonly spells: readonly Described[]
  readonly items: readonly Described[]
}

export type LiveTeam = {
  readonly isMine: boolean
  readonly kills: number
  readonly itemGold: number
  readonly towers: number
  readonly dragons: number
  readonly barons: number
  readonly heralds: number
  readonly grubs: number
  readonly players: readonly LivePlayer[]
}

export type Live = {
  readonly gameTimeSeconds: number
  readonly gameMode: string
  /** Gold that I can spend now. */
  readonly gold: number
  /** My team first. */
  readonly teams: readonly LiveTeam[]
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)
const text = (value: unknown): string => typeof value === 'string' ? value : ''

/** "Turret_TChaos_L0_P3_511845594" stood on the side of Chaos. Earlier patches wrote "Turret_T2_L_03_A". */
const sideOfTurret = (turret: string): string => /_T(Order|1)_/.test(turret) ? 'ORDER' : /_T(Chaos|2)_/.test(turret) ? 'CHAOS' : ''

/** The running game as the page shows it. Null when the answer is not a game of mine in the known shape. */
export const describeLive = (body: unknown, names: Names, things: Things): Live | null => {
  const snapshot = parseSnapshot(body)
  if (!snapshot) return null
  const root = fields(body)
  const players = list(root['allPlayers'])
  const sideOf = (player: Fields): string => text(player['team'])
  const sideOfName = new Map(players.flatMap(player => namesOf(player).map(name => [name, sideOf(player)] as const)))
  // ponytail: spells are found by their name in the language of the client, the game sends no number. A spell with another name has no picture.
  // Other modes have their own spells with the same names and higher numbers, so the lowest number counts.
  const spellIds = new Map([...things.spells].toSorted(([a], [b]) => b - a).map(([id, spell]) => [spell.name, id]))

  const toSpell = (spell: unknown): Described => {
    const name = text(fields(spell)['displayName'])
    const id = spellIds.get(name) ?? 0
    return { ...describe('Spell', id, things.spells.get(id)), name }
  }

  const toPlayer = (player: Fields): LivePlayer => {
    const scores = fields(player['scores'])
    const champion = names.champions.find(known => known.alias.toLowerCase() === aliasOf(player).toLowerCase())
    const items = list(player['items']).toSorted((a, b) => number(a['slot']) - number(b['slot']))
    const spells = fields(player['summonerSpells'])
    return {
      isMe: namesOf(player).some(name => snapshot.myNames.includes(name)),
      championId: champion?.id ?? null,
      champion: champion?.name ?? (text(player['championName']) || aliasOf(player)),
      name: text(player['riotIdGameName']) || text(player['summonerName']),
      level: number(player['level']),
      isDead: player['isDead'] === true,
      respawnSeconds: Math.ceil(number(player['respawnTimer'])),
      kills: number(scores['kills']),
      deaths: number(scores['deaths']),
      assists: number(scores['assists']),
      cs: number(scores['creepScore']),
      wardScore: Math.round(number(scores['wardScore'])),
      // The price that the game sends is only the last step of the recipe.
      itemGold: sum(items.map(item => (things.items.get(number(item['itemID']))?.price ?? 0) * Math.max(1, number(item['count'])))),
      spells: [spells['summonerSpellOne'], spells['summonerSpellTwo']].map(toSpell),
      items: items.map(item => ({ ...describe('Item', number(item['itemID']), things.items.get(number(item['itemID']))), name: text(item['displayName']) || `Item ${number(item['itemID'])}` })),
    }
  }

  const toTeam = (side: string): LiveTeam => {
    const members = players.filter(player => sideOf(player) === side).map(toPlayer)
    const countOf = (eventName: string): number => snapshot.events.filter(event => event.EventName === eventName && sideOfName.get(text(event['KillerName'])) === side).length
    const lostTurrets = snapshot.events.filter(event => event.EventName === 'TurretKilled').map(event => sideOfTurret(text(event['TurretKilled'])))
    return {
      isMine: members.some(member => member.isMe),
      kills: sum(members.map(member => member.kills)),
      itemGold: sum(members.map(member => member.itemGold)),
      // A minion can destroy a turret, so the side of the turret counts and not the killer.
      towers: lostTurrets.filter(lost => lost !== '' && lost !== side).length,
      dragons: countOf('DragonKill'),
      barons: countOf('BaronKill'),
      heralds: countOf('HeraldKill'),
      grubs: countOf('HordeKill'),
      players: members,
    }
  }

  return {
    gameTimeSeconds: snapshot.gameTimeSeconds,
    gameMode: snapshot.gameMode,
    gold: Math.floor(number(fields(root['activePlayer'])['currentGold'])),
    teams: [...new Set(players.map(sideOf))].map(toTeam).toSorted((a, b) => Number(b.isMine) - Number(a.isMine)),
  }
}
