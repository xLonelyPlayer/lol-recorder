import type { GameEvent } from '../data/types.ts'
import { fields, list, number, type Fields } from './fields.ts'
import type { Player } from './match.ts'

export type FightPlayer = Pick<Player, 'id' | 'championId' | 'champion' | 'name' | 'isMe'>

type Amounts = { readonly physical: number; readonly magic: number; readonly true: number; readonly total: number }
export type Spell = Amounts & { readonly name: string }
/** Null as champion for turrets, minions and monsters. */
type Side = { readonly championId: number | null; readonly name: string; readonly isMe: boolean }
export type DamageGroup = Side & { readonly total: number; readonly spells: readonly Spell[] }

/** The damage around one death, as Riot counted it for the victim. Damage between two players who lived is not in it. */
export type Fight = {
  readonly atMs: number
  readonly victim: Side
  /** What the live game may call the victim: the name of the player, or the champion when the player hides it. */
  readonly victimNames: readonly string[]
  /** One against one: no assists, and nothing else hurt or was hurt. */
  readonly isDuel: boolean
  /** Who hurt the victim, and whom the victim hurt. The most damage comes first. */
  readonly received: readonly DamageGroup[]
  readonly dealt: readonly DamageGroup[]
}

/** The two clocks differ by less than 0.1 s in all 834 kills of the first 15 recordings. */
const sameKillMs = 1000

const framesOf = (timeline: unknown): readonly Fields[] => list(fields(fields(timeline)['info'])['frames'])
export const isRiotTimeline = (timeline: unknown): boolean => framesOf(timeline).length > 0

const keys = ['Q', 'W', 'E', 'R'] as const
const groupNames: ReadonlyMap<unknown, string> = new Map([['TOWER', 'Turrets'], ['MINION', 'Minions'], ['MONSTER', 'Monsters']])

/** Riot sends script names such as "taliyahq". Without one, slot 0 can be Q, an item or a rune, so it is not called Q. */
const nameSpell = (hit: Fields): string => {
  const script = String(hit['spellName'] ?? '').toLowerCase()
  const slot = number(hit['spellSlot'])
  if (script === 'summonerdot') return 'Ignite'
  if (script.includes('summonersmite')) return 'Smite'
  if (script === 'burning') return 'Burn'
  if (script.includes('basicattack') || script.includes('critattack')) return 'Attacks'
  if (slot >= 1 && slot <= 3) return keys[slot]!
  if (slot === 0 && script !== '' && !script.includes('passive')) return keys[0]
  if (hit['basic'] === true) return 'Attacks'
  return script.includes('passive') || (slot === 63 && script !== '') ? 'Passive' : 'Other'
}

const toAmounts = (hits: readonly Fields[]): Amounts => {
  const sumOf = (kind: string): number => hits.reduce((sum, hit) => sum + number(hit[kind]), 0)
  const [physical, magic, trueDamage] = [sumOf('physicalDamage'), sumOf('magicDamage'), sumOf('trueDamage')]
  return { physical, magic, true: trueDamage, total: physical + magic + trueDamage }
}

const byTotal = (a: Amounts | DamageGroup, b: Amounts | DamageGroup): number => b.total - a.total

const toSide = ({ championId, champion, isMe }: FightPlayer): Side => ({ championId, name: champion, isMe })

/** In both lists `participantId` is the player on the other side of the victim: who did the damage, or who got it. */
const groupHits = (hits: unknown, opponents: readonly FightPlayer[]): readonly DamageGroup[] => {
  const sideOf = (hit: Fields): Side => {
    const opponent = opponents.find(({ id }) => id === hit['participantId'])
    const name = groupNames.get(hit['type'])
    return name === undefined && opponent ? toSide(opponent) : { championId: null, name: name ?? 'Unknown', isMe: false }
  }
  const counted = list(hits).filter(hit => toAmounts([hit]).total > 0)
  return [...Map.groupBy(counted, hit => sideOf(hit).name)].map(([, ofSide]) => ({
    ...sideOf(ofSide[0]!),
    total: toAmounts(ofSide).total,
    spells: [...Map.groupBy(ofSide, nameSpell)].map(([name, ofSpell]) => ({ name, ...toAmounts(ofSpell) })).toSorted(byTotal),
  })).toSorted(byTotal)
}

const isDuel = (kill: Fields, received: readonly DamageGroup[], dealt: readonly DamageGroup[]): boolean =>
  number(kill['killerId']) > 0 && list(kill['assistingParticipantIds']).length === 0
  && received.length === 1 && received[0]!.championId !== null
  && dealt.every(({ championId }) => championId === received[0]!.championId)

/** Every death of a match with its damage. `timeline` is the one of Riot's web API, the League client sends no damage. */
export const describeFights = (timeline: unknown, teams: readonly (readonly FightPlayer[])[]): readonly Fight[] =>
  framesOf(timeline)
    .flatMap(frame => list(frame['events']))
    .filter(event => event['type'] === 'CHAMPION_KILL')
    .flatMap((kill): readonly Fight[] => {
      const team = teams.find(players => players.some(({ id }) => id === kill['victimId']))
      const victim = team?.find(({ id }) => id === kill['victimId'])
      if (!victim) return []
      const opponents = teams.filter(players => players !== team).flat()
      const received = groupHits(kill['victimDamageReceived'], opponents)
      const dealt = groupHits(kill['victimDamageDealt'], opponents)
      return [{ atMs: number(kill['timestamp']), victim: toSide(victim), victimNames: [victim.name, victim.champion], isDuel: isDuel(kill, received, dealt), received, dealt }]
    })

/** The fight behind a kill that the live game reported. Null when there is none. */
export const findFight = (event: GameEvent, fights: readonly Fight[]): Fight | null => {
  if (event.EventName !== 'ChampionKill') return null
  const distance = ({ atMs }: Fight): number => Math.abs(atMs - event.EventTime * 1000)
  const near = fights.filter(fight => distance(fight) <= sameKillMs)
  const ofVictim = near.filter(({ victimNames }) => victimNames.includes(String(event['VictimName'])))
  return (ofVictim.length > 0 ? ofVictim : near).toSorted((a, b) => distance(a) - distance(b))[0] ?? null
}
