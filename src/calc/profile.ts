import type { Scores } from '../data/types.ts'
import { fields, list, number } from './fields.ts'
import { parseMatch, type Match, type Names, type Row, type StoredMatch } from './history.ts'

/** What the League client says about the account that is signed in, exactly as it sent it. */
export type SavedProfile = { readonly savedAt: number; readonly summoner: unknown; readonly look: unknown; readonly ranked: unknown; readonly mastery: unknown }

export type Totals = Omit<Scores, 'cs'> & { readonly games: number; readonly wins: number; readonly losses: number; readonly csPerMinute: number }
/** Tier and division are null without a rank. The highest tiers have no division. */
export type Rank = { readonly queue: 'solo' | 'flex'; readonly tier: string | null; readonly division: string | null; readonly points: number; readonly wins: number; readonly losses: number; readonly placementsLeft: number }
type Champion = { readonly championId: number; readonly champion: string }
export type Mastery = Champion & { readonly level: number; readonly points: number }
export type Account = {
  readonly savedAt: number
  readonly name: string
  readonly tag: string
  readonly level: number
  /** Way to the next level, 0 to 1. */
  readonly levelProgress: number
  readonly iconId: number
  /** The skin behind the profile. Null when none was chosen. */
  readonly backgroundId: number | null
  readonly ranks: readonly Rank[]
  readonly mastery: readonly Mastery[]
}
export type Profile = {
  /** Null until the League client was open once. */
  readonly account: Account | null
  readonly form: Totals
  readonly champions: readonly (Champion & Totals)[]
  readonly recent: readonly Row[]
}

const formGames = 20
const championCount = 5
const recentCount = 5
/** Other maps have other CS and other scores. */
const summonersRift = 11
const queues = [['solo', 'RANKED_SOLO_5x5'], ['flex', 'RANKED_FLEX_SR']] as const
const tiersWithoutDivision: ReadonlySet<unknown> = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])

const text = (value: unknown): string => typeof value === 'string' ? value : ''
const nameOf = (championId: number, names: Names): string => names.champions.find(({ id }) => id === championId)?.name ?? `Champion ${championId}`

const toRanks = (ranked: unknown): readonly Rank[] => queues.map(([queue, key]) => {
  const { tier, division, leaguePoints, wins, losses, isProvisional, provisionalGamesRemaining } = fields(fields(fields(ranked)['queueMap'])[key])
  const hasRank = text(tier) !== '' && tier !== 'NONE'
  return {
    queue,
    tier: hasRank ? `${text(tier).charAt(0)}${text(tier).slice(1).toLowerCase()}` : null,
    division: hasRank && !tiersWithoutDivision.has(tier) ? text(division) : null,
    points: number(leaguePoints),
    wins: number(wins),
    losses: number(losses),
    placementsLeft: isProvisional === true ? number(provisionalGamesRemaining) : 0,
  }
})

const toMastery = (mastery: unknown): readonly Omit<Mastery, 'champion'>[] => list(mastery)
  .map(({ championId, championLevel, championPoints }) => ({ championId: number(championId), level: number(championLevel), points: number(championPoints) }))
  .toSorted((a, b) => b.points - a.points)
  .slice(0, championCount)

/** IDs of the pictures that only the profile shows, and of champions that may never have been in a match here. */
export const picturesOf = ({ summoner, look, mastery }: SavedProfile): { readonly iconId: number; readonly backgroundId: number | null; readonly championIds: readonly number[] } => ({
  iconId: number(fields(summoner)['profileIconId']),
  backgroundId: number(fields(look)['backgroundSkinId']) || null,
  championIds: toMastery(mastery).map(({ championId }) => championId),
})

/** Where the client has the picture of a skin. `champion` is the client's file about that champion. */
export const skinPathOf = (champion: unknown, skinId: number): string | null =>
  text(list(fields(champion)['skins']).find(({ id }) => id === skinId)?.['splashPath']) || null

const toAccount = (saved: SavedProfile, names: Names): Account => {
  const { gameName, tagLine, summonerLevel, percentCompleteForNextLevel } = fields(saved.summoner)
  const { iconId, backgroundId } = picturesOf(saved)
  return {
    savedAt: saved.savedAt,
    name: text(gameName),
    tag: text(tagLine),
    level: number(summonerLevel),
    levelProgress: number(percentCompleteForNextLevel) / 100,
    iconId,
    backgroundId,
    ranks: toRanks(saved.ranked),
    mastery: toMastery(saved.mastery).map(({ championId, level, points }) => ({ championId, champion: nameOf(championId, names), level, points })),
  }
}

const toTotals = (matches: readonly Match[]): Totals => {
  const sum = (valueOf: (match: Match) => number): number => matches.reduce((total, match) => total + valueOf(match), 0)
  const minutes = sum(match => match.durationSeconds) / 60
  const wins = matches.filter(({ result }) => result === 'win').length
  return {
    games: matches.length,
    wins,
    losses: matches.length - wins,
    kills: sum(({ scores }) => scores.kills),
    deaths: sum(({ scores }) => scores.deaths),
    assists: sum(({ scores }) => scores.assists),
    csPerMinute: minutes > 0 ? sum(({ scores }) => scores.cs) / minutes : 0,
  }
}

/** Everything the first tab shows. `rows` is the list of games, newest first. */
export const describeProfile = (saved: SavedProfile | null, stored: readonly StoredMatch[], rows: readonly Row[], names: Names): Profile => {
  const matches = stored.map(parseMatch).filter(match => match !== null).toSorted((a, b) => b.startedAt - a.startedAt)
  const puuid = saved ? fields(saved.summoner)['puuid'] : matches[0]?.puuid
  const counted = matches.filter(match => match.puuid === puuid && match.mapId === summonersRift && match.result !== 'remake')
  // The matches are sorted and sorting keeps the order of equals, so of two champions with the same number the one played last comes first.
  const champions = [...Map.groupBy(counted, ({ championId }) => championId)]
    .map(([championId, games]) => ({ championId, champion: nameOf(championId, names), ...toTotals(games) }))
    .toSorted((a, b) => b.games - a.games)
    .slice(0, championCount)
  return { account: saved && toAccount(saved, names), form: toTotals(counted.slice(0, formGames)), champions, recent: rows.slice(0, recentCount) }
}
