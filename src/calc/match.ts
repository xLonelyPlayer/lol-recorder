import { fields, list, number, type Fields } from './fields.ts'
import type { Names, StoredMatch } from './history.ts'
import { parseMarkup, type Line } from './markup.ts'

/** An item, a summoner spell or a rune, with the place of its picture in the League client and its text as League wrote it. */
type Thing = { readonly name: string; readonly iconPath: string; readonly markup: string; readonly price: number; readonly cooldownSeconds: number }
/** Texts say what the values of a rune mean, such as "Total damage: @eogvar1@". */
type RuneThing = Thing & { readonly texts: readonly string[] }
export type Things = { readonly items: ReadonlyMap<number, Thing>; readonly spells: ReadonlyMap<number, Thing>; readonly runes: ReadonlyMap<number, RuneThing> }

export const iconKinds = ['champion', 'item', 'spell', 'rune'] as const
export type IconKind = typeof iconKinds[number]
export type Icon = { readonly kind: IconKind; readonly id: number; readonly path: string }

/** What the box beside a picture shows. Price and cooldown are 0 for things that have none. */
export type Described = { readonly id: number; readonly name: string; readonly price: number; readonly cooldownSeconds: number; readonly lines: readonly Line[] }
export type Rune = Described & { readonly values: readonly { readonly label: string; readonly value: string }[] }

export type Player = {
  readonly id: number
  readonly isMe: boolean
  readonly championId: number
  readonly champion: string
  readonly name: string
  readonly level: number
  readonly spells: readonly Described[]
  /** Seven slots, the last one is the trinket. */
  readonly items: readonly (Described | null)[]
  /** The keystone, three more of its tree, two of the second tree. Empty in modes without runes. */
  readonly runes: readonly Rune[]
  readonly kills: number
  readonly deaths: number
  readonly assists: number
  /** Share of the team's kills with this player, 0 to 1. */
  readonly killShare: number
  readonly cs: number
  readonly csPerMinute: number
  readonly gold: number
  readonly goldPerMinute: number
  readonly damage: number
  readonly damageTaken: number
  readonly vision: number
  /** Totals at each moment of `timesMs`. */
  readonly goldAt: readonly number[]
  readonly csAt: readonly number[]
}

export type Team = {
  readonly id: number
  readonly isWin: boolean
  readonly kills: number
  readonly gold: number
  readonly towers: number
  readonly dragons: number
  readonly barons: number
  readonly heralds: number
  readonly grubs: number
  readonly players: readonly Player[]
}

export type MatchDetails = {
  /** Game times of the timeline, one per minute and one at the end. Empty without a timeline. */
  readonly timesMs: readonly number[]
  readonly teams: readonly Team[]
}

const itemSlots = ['item0', 'item1', 'item2', 'item3', 'item4', 'item5', 'item6'] as const

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)

const toThings = (value: unknown): ReadonlyMap<number, Thing> =>
  new Map(list(value).map(({ id, name, iconPath, description, longDesc, priceTotal, cooldown }) =>
    [number(id), { name: String(name), iconPath: String(iconPath), markup: String(longDesc ?? description ?? ''), price: number(priceTotal), cooldownSeconds: number(cooldown) }]))

/** League removes things, so an old match can have some that are no longer known. */
export const describe = (kind: string, id: number, thing: Thing | undefined): Described =>
  ({ id, name: thing?.name ?? `${kind} ${id}`, price: thing?.price ?? 0, cooldownSeconds: thing?.cooldownSeconds ?? 0, lines: parseMarkup(thing?.markup ?? '') })

const variablesOf = (text: string): readonly string[] => text.match(/@eogvar\d@/g) ?? []

/** League describes a time of Lethal Tempo with its damage value. A time that shares a value with another text is not true. */
const isTrueText = (text: string, _index: number, texts: readonly string[]): boolean =>
  !text.includes('@:@') || !texts.some(other => other !== text && variablesOf(other).some(variable => text.includes(variable)))

const textsOf = (rune: Fields): readonly string[] => (Array.isArray(rune['endOfGameStatDescs']) ? rune['endOfGameStatDescs'] : [])
  .flatMap(text => String(text).split('<br>'))
  .map(text => text.replace(/<[^>]*>/g, ''))
  .filter(text => variablesOf(text).length > 0)
  .filter(isTrueText)

const toRuneThings = (value: unknown): ReadonlyMap<number, RuneThing> => {
  const texts = new Map(list(value).map(rune => [number(rune['id']), textsOf(rune)]))
  return new Map([...toThings(value)].map(([id, thing]) => [id, { ...thing, texts: texts.get(id) ?? [] }]))
}

export const parseThings = (items: unknown, spells: unknown, runes: unknown): Things => ({ items: toThings(items), spells: toThings(spells), runes: toRuneThings(runes) })

const framesOf = (timeline: unknown): readonly Fields[] => list(fields(timeline)['frames'])
export const hasFrames = (timeline: unknown): boolean => framesOf(timeline).length > 0

const itemIdsOf = (participant: Fields): readonly number[] => itemSlots.map(slot => number(fields(participant['stats'])[slot]))
const spellIdsOf = (participant: Fields): readonly number[] => [number(participant['spell1Id']), number(participant['spell2Id'])]
const runeSlots = [0, 1, 2, 3, 4, 5]
const runeIdsOf = (participant: Fields): readonly number[] => runeSlots.map(slot => number(fields(participant['stats'])[`perk${slot}`]))

/** League sends a negative value when it could not count one. */
const isCounted = (text: string, values: readonly number[]): boolean => variablesOf(text).every(variable => (values[Number(variable.at(-2)) - 1] ?? 0) >= 0)

/** Fills the values of a rune into one of its texts. Seconds that come as one value get two digits. */
const fillText = (text: string, values: readonly number[]): { readonly label: string; readonly value: string } => {
  const valueOf = (place: string): string => String(values[Number(place) - 1] ?? 0)
  const filled = text
    .replace(/:@eogvar(\d)@(?!@)/g, (_, place) => `:${valueOf(place).padStart(2, '0')}`)
    .replace(/@eogvar(\d)@/g, (_, place) => valueOf(place))
  const split = filled.indexOf(': ')
  return { label: filled.slice(0, Math.max(0, split)), value: split < 0 ? filled : filled.slice(split + 2) }
}

/** Where the League client has a picture. Null for a thing that it does not know. */
export const iconPathOf = (kind: IconKind, id: number, things: Things): string | null => kind === 'champion'
  ? `/lol-game-data/assets/v1/champion-icons/${id}.png`
  : things[`${kind}s`].get(id)?.iconPath ?? null

/** Every picture that the stored games show, each one once. */
export const iconsOf = (stored: readonly StoredMatch[], recordedChampionIds: readonly number[], things: Things): readonly Icon[] => {
  const participants = stored.flatMap(({ match }) => list(fields(match)['participants']))
  const bans = stored.flatMap(({ match }) => list(fields(match)['teams'])).flatMap(team => list(team['bans']))
  const known = (kind: IconKind, ids: readonly number[], from: ReadonlyMap<number, Thing>): readonly Icon[] =>
    [...new Set(ids)].flatMap(id => from.has(id) ? [{ kind, id, path: from.get(id)!.iconPath }] : [])
  const championIds = new Set([...recordedChampionIds, ...[...participants, ...bans].map(({ championId }) => number(championId)).filter(id => id > 0)])
  return [
    ...[...championIds].map(id => ({ kind: 'champion' as const, id, path: `/lol-game-data/assets/v1/champion-icons/${id}.png` })),
    ...known('item', participants.flatMap(itemIdsOf), things.items),
    ...known('spell', participants.flatMap(spellIdsOf), things.spells),
    ...known('rune', participants.flatMap(runeIdsOf), things.runes),
  ]
}

/** All players of a match with everything the page shows about them. */
export const describeMatch = ({ puuid, match }: StoredMatch, timeline: unknown, names: Names, things: Things): MatchDetails => {
  const game = fields(match)
  const participants = list(game['participants'])
  const accounts = new Map(list(game['participantIdentities']).map(({ participantId, player }) => [participantId, fields(player)]))
  const minutes = number(game['gameDuration']) / 60
  const perMinute = (value: number): number => minutes > 0 ? value / minutes : 0
  // A frame lists its players under their number.
  const frames = framesOf(timeline).map(frame => ({ timeMs: number(frame['timestamp']), players: list(Object.values(fields(frame['participantFrames']))) }))

  const toPlayer = (participant: Fields, teamKills: number): Player => {
    const id = number(participant['participantId'])
    const stats = fields(participant['stats'])
    const stat = (name: string): number => number(stats[name])
    const cs = stat('totalMinionsKilled') + stat('neutralMinionsKilled')
    const championId = number(participant['championId'])
    const mine = frames.map(frame => frame.players.find(player => player['participantId'] === id) ?? {})
    return {
      id,
      isMe: accounts.get(id)?.['puuid'] === puuid,
      championId,
      champion: names.champions.find(champion => champion.id === championId)?.name ?? `Champion ${championId}`,
      name: String(accounts.get(id)?.['gameName'] ?? ''),
      level: stat('champLevel'),
      spells: spellIdsOf(participant).map(spell => describe('Spell', spell, things.spells.get(spell))),
      items: itemIdsOf(participant).map(item => item === 0 ? null : describe('Item', item, things.items.get(item))),
      runes: runeIdsOf(participant).flatMap((rune, slot) => {
        if (rune === 0) return []
        const values = [1, 2, 3].map(place => stat(`perk${slot}Var${place}`))
        const texts = (things.runes.get(rune)?.texts ?? []).filter(text => isCounted(text, values))
        return [{ ...describe('Rune', rune, things.runes.get(rune)), values: texts.map(text => fillText(text, values)) }]
      }),
      kills: stat('kills'),
      deaths: stat('deaths'),
      assists: stat('assists'),
      killShare: teamKills > 0 ? (stat('kills') + stat('assists')) / teamKills : 0,
      cs,
      csPerMinute: perMinute(cs),
      gold: stat('goldEarned'),
      goldPerMinute: perMinute(stat('goldEarned')),
      damage: stat('totalDamageDealtToChampions'),
      damageTaken: stat('totalDamageTaken'),
      vision: stat('visionScore'),
      goldAt: mine.map(player => number(player['totalGold'])),
      csAt: mine.map(player => number(player['minionsKilled']) + number(player['jungleMinionsKilled'])),
    }
  }

  const toTeam = (id: number): Team => {
    const members = participants.filter(participant => participant['teamId'] === id)
    const kills = sum(members.map(member => number(fields(member['stats'])['kills'])))
    const players = members.map(member => toPlayer(member, kills))
    const team = list(game['teams']).find(known => known['teamId'] === id) ?? {}
    return {
      id,
      isWin: members.some(member => fields(member['stats'])['win'] === true),
      kills,
      gold: sum(players.map(player => player.gold)),
      towers: number(team['towerKills']),
      dragons: number(team['dragonKills']),
      barons: number(team['baronKills']),
      heralds: number(team['riftHeraldKills']),
      grubs: number(team['hordeKills']),
      players,
    }
  }

  return { timesMs: frames.map(frame => frame.timeMs), teams: [...new Set(participants.map(participant => number(participant['teamId'])))].map(toTeam) }
}
