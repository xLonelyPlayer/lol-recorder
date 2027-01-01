import type { GameEvent, Scores } from '../data/types.ts'

export type Snapshot = {
  readonly gameTimeSeconds: number
  readonly gameMode: string
  readonly myNames: readonly string[]
  /** Internal name such as "MonkeyKing". Empty if the API did not say. The shown name depends on the client language. */
  readonly championAlias: string
  /** Player name to internal champion name, for all players. */
  readonly playerChampions: Readonly<Record<string, string>>
  readonly alive: boolean
  readonly rLevel: number
  readonly scores: Scores
  readonly events: readonly GameEvent[]
}

type Fields = Readonly<Record<string, unknown>>

const fields = (value: unknown): Fields => typeof value === 'object' && value !== null ? value as Fields : {}
const list = (value: unknown): readonly unknown[] => Array.isArray(value) ? value : []
const number = (value: unknown): number => typeof value === 'number' ? value : 0
const text = (value: unknown): string => typeof value === 'string' ? value : ''

export const namesOf = (player: Fields): readonly string[] =>
  [...new Set([player['riotId'], player['riotIdGameName'], player['summonerName']].map(text).filter(name => name !== ''))]

/** "game_character_displayname_Taliyah" for most champions, but the name of Seraphine ends in "_Name". */
export const aliasOf = (player: Fields): string => text(player['rawChampionName']).split('_').findLast(part => part !== 'Name') ?? ''

const isEvent = (value: unknown): value is GameEvent => {
  const event = fields(value)
  return typeof event['EventID'] === 'number' && typeof event['EventName'] === 'string' && typeof event['EventTime'] === 'number'
}

/** A spectated game or Teamfight Tactics. Every other answer is a game to record, also in a shape that a patch changed. */
export const isForeignGame = (body: unknown): boolean => {
  const root = fields(body)
  return 'error' in fields(root['activePlayer']) || fields(root['gameData'])['gameMode'] === 'TFT'
}

/** Null when the answer does not describe a game of mine in the known shape. */
export const parseSnapshot = (body: unknown): Snapshot | null => {
  const root = fields(body)
  const active = fields(root['activePlayer'])
  const game = fields(root['gameData'])
  const myNames = namesOf(active)
  if (isForeignGame(body) || myNames.length === 0 || typeof game['gameTime'] !== 'number') return null

  const players = list(root['allPlayers']).map(fields)
  const me = players.find(player => namesOf(player).some(name => myNames.includes(name))) ?? {}
  const scores = fields(me['scores'])
  return {
    gameTimeSeconds: game['gameTime'],
    gameMode: text(game['gameMode']),
    myNames,
    championAlias: aliasOf(me),
    playerChampions: Object.fromEntries(players.filter(aliasOf).flatMap(player => namesOf(player).map(name => [name, aliasOf(player)]))),
    alive: me['isDead'] !== true,
    rLevel: number(fields(fields(active['abilities'])['R'])['abilityLevel']),
    scores: { kills: number(scores['kills']), deaths: number(scores['deaths']), assists: number(scores['assists']), cs: number(scores['creepScore']) },
    events: list(fields(root['events'])['Events']).filter(isEvent),
  }
}

const eventKey = (event: GameEvent): string => `${event.EventID}|${event.EventName}|${event.EventTime}`

/** Returns the same list when nothing is new, so callers can compare by reference. */
export const mergeEvents = (stored: readonly GameEvent[], incoming: readonly GameEvent[]): readonly GameEvent[] => {
  const known = new Set(stored.map(eventKey))
  const fresh = incoming.filter(event => !known.has(eventKey(event)))
  return fresh.length === 0 ? stored : [...stored, ...fresh]
}
