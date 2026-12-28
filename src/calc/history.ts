import type { GameRecord, Scores } from '../data/types.ts'

/** Match detail exactly as the League client sent it, with the account that played it. */
export type StoredMatch = { readonly puuid: string; readonly match: unknown }

export type Names = {
  readonly champions: readonly { readonly id: number; readonly alias: string; readonly name: string }[]
  readonly queues: readonly { readonly id: number; readonly name: string }[]
}

/** One line in the list of games: a match, a recording, or both. */
export type Row = {
  readonly key: string
  readonly recordId: string | null
  readonly startedAt: number
  readonly championId: number | null
  readonly champion: string
  readonly result: 'win' | 'loss' | 'remake' | 'unknown'
  readonly scores: Scores
  readonly durationSeconds: number
  readonly queue: string
  readonly hasVideo: boolean
  readonly starred: boolean
}

type Fields = Readonly<Record<string, unknown>>
type Match = Pick<Row, 'result' | 'scores' | 'startedAt' | 'durationSeconds'> & {
  readonly gameId: number
  readonly championId: number
  readonly queueId: unknown
  readonly gameMode: string
  readonly players: readonly (readonly [name: string, championId: number])[]
}

const linkWithinMs = 10 * 60000

const fields = (value: unknown): Fields => typeof value === 'object' && value !== null ? value as Fields : {}
const list = (value: unknown): readonly Fields[] => Array.isArray(value) ? value.map(fields) : []
const number = (value: unknown): number => typeof value === 'number' ? value : 0
const isGameId = (value: unknown): value is number => typeof value === 'number' && value > 0
const isSameText = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

const parseMatch = ({ puuid, match }: StoredMatch): Match | null => {
  const game = fields(match)
  const mine = list(game['participantIdentities']).find(identity => fields(identity['player'])['puuid'] === puuid)
  const me = mine && list(game['participants']).find(participant => participant['participantId'] === mine['participantId'])
  if (!me || !isGameId(game['gameId']) || typeof game['gameCreation'] !== 'number') return null
  const stats = fields(me['stats'])
  const championIds = new Map(list(game['participants']).map(participant => [participant['participantId'], number(participant['championId'])]))
  return {
    gameId: game['gameId'],
    startedAt: game['gameCreation'],
    durationSeconds: number(game['gameDuration']),
    queueId: game['queueId'],
    gameMode: String(game['gameMode'] ?? ''),
    championId: number(me['championId']),
    players: list(game['participantIdentities']).map(({ participantId, player }) => [String(fields(player)['gameName']), championIds.get(participantId) ?? 0]),
    result: stats['gameEndedInEarlySurrender'] === true ? 'remake' : stats['win'] === true ? 'win' : 'loss',
    scores: {
      kills: number(stats['kills']),
      deaths: number(stats['deaths']),
      assists: number(stats['assists']),
      cs: number(stats['totalMinionsKilled']) + number(stats['neutralMinionsKilled']),
    },
  }
}

export const isReadable = (stored: StoredMatch): boolean => parseMatch(stored) !== null

export const gameIdsOf = (matches: readonly StoredMatch[]): ReadonlySet<number> =>
  new Set(matches.map(({ match }) => fields(match)['gameId']).filter(isGameId))

/** Game IDs in the match list of the client that are not stored yet. */
export const newMatchIds = (page: unknown, knownIds: ReadonlySet<number>): readonly number[] =>
  list(fields(fields(page)['games'])['games']).map(game => game['gameId']).filter(isGameId).filter(id => !knownIds.has(id))

/** Champion and queue names in the language of the client. */
export const parseNames = (champions: unknown, queues: unknown): Names => ({
  champions: list(champions).map(({ id, alias, name }) => ({ id: number(id), alias: String(alias), name: String(name) })),
  queues: list(queues).map(({ id, name }) => ({ id: number(id), name: String(name) })),
})

/** The match that a recording shows. Without a game ID, champion and start time decide. */
const findMatch = (record: GameRecord, matches: readonly Match[], names: Names): Match | null => {
  if (record.gameId !== null) return matches.find(match => match.gameId === record.gameId) ?? null
  const championId = names.champions.find(champion => isSameText(champion.alias, record.championAlias))?.id
  const distance = (match: Match) => Math.abs(match.startedAt - record.startedAt)
  return matches
    .filter(match => match.championId === championId && distance(match) <= linkWithinMs)
    .toSorted((a, b) => distance(a) - distance(b))[0] ?? null
}

/** Player name to shown champion name. Recordings without this data take it from their match. */
export const championsByPlayer = (record: GameRecord, stored: readonly StoredMatch[], names: Names): ReadonlyMap<string, string> => {
  const recorded = Object.entries(record.playerChampions ?? {})
  if (recorded.length > 0) {
    const nameOf = (alias: string) => names.champions.find(champion => isSameText(champion.alias, alias))?.name ?? alias
    return new Map(recorded.map(([player, alias]) => [player, nameOf(alias)]))
  }
  const match = findMatch(record, stored.map(parseMatch).filter(match => match !== null), names)
  return new Map(match?.players.map(([player, id]) => [player, names.champions.find(champion => champion.id === id)?.name ?? `Champion ${id}`]))
}

const toRow = (match: Match | null, record: GameRecord | null, names: Names, recordsWithVideo: ReadonlySet<string>): Row => {
  const champion = names.champions.find(known => match ? known.id === match.championId : isSameText(known.alias, record?.championAlias ?? ''))
  const queue = names.queues.find(known => known.id === match?.queueId)
  return {
    key: record?.id ?? String(match?.gameId),
    recordId: record?.id ?? null,
    startedAt: record?.startedAt ?? match?.startedAt ?? 0,
    championId: match?.championId ?? champion?.id ?? null,
    champion: champion?.name ?? (record?.championAlias || `Champion ${match?.championId ?? 'unknown'}`),
    result: match?.result ?? 'unknown',
    scores: match?.scores ?? record?.scores ?? { kills: 0, deaths: 0, assists: 0, cs: 0 },
    durationSeconds: Math.round(match?.durationSeconds ?? record?.gameTimeSeconds ?? 0),
    queue: queue?.name ?? match?.gameMode ?? record?.gameMode ?? '',
    hasVideo: record !== null && recordsWithVideo.has(record.id),
    starred: record?.starred ?? false,
  }
}

/** Joins matches and recordings, newest first. A match and a recording are joined at most once. */
export const listRows = (
  stored: readonly StoredMatch[],
  records: readonly GameRecord[],
  names: Names,
  recordsWithVideo: ReadonlySet<string>,
): readonly Row[] => {
  const matches = stored.map(parseMatch).filter(match => match !== null)
  // The oldest recording comes first, so after a break without a game ID the first part gets the match.
  const recordOfMatch = records
    .toSorted((a, b) => a.startedAt - b.startedAt)
    .reduce<ReadonlyMap<Match, GameRecord>>((links, record) => {
      const match = findMatch(record, matches, names)
      return match && !links.has(match) ? new Map([...links, [match, record]]) : links
    }, new Map())
  const linked = new Set(recordOfMatch.values())
  return [
    ...matches.map(match => toRow(match, recordOfMatch.get(match) ?? null, names, recordsWithVideo)),
    ...records.filter(record => !linked.has(record)).map(record => toRow(null, record, names, recordsWithVideo)),
  ].toSorted((a, b) => b.startedAt - a.startedAt)
}
