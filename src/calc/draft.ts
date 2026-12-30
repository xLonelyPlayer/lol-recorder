import { fields, list, number } from './fields.ts'
import type { Names, StoredMatch } from './history.ts'

/** The champion is 0 for a ban that was not used. */
export type Turn = { readonly type: 'ban' | 'pick'; readonly championId: number; readonly isMyTeam: boolean; readonly isMe: boolean }
/** Finished bans and picks of one champion select, in their order. The client's own answer also has a chat login and hidden players, so it is not stored. */
export type Draft = { readonly gameId: number; readonly turns: readonly Turn[] }

type DescribedTurn = Omit<Turn, 'championId'> & { readonly champion: { readonly id: number; readonly name: string } | null }

/** Null outside of champion select, and until the first ban or pick is final. */
export const parseDraft = (session: unknown): Draft | null => {
  const { gameId, localPlayerCellId, actions } = fields(session)
  const turns = (Array.isArray(actions) ? actions : []).flatMap(list).flatMap(({ type, completed, championId, isAllyAction, actorCellId }): readonly Turn[] =>
    completed === true && (type === 'ban' || type === 'pick')
      ? [{ type, championId: Math.max(0, number(championId)), isMyTeam: isAllyAction === true, isMe: actorCellId === localPlayerCellId }]
      : [])
  return number(gameId) > 0 && turns.length > 0 ? { gameId: number(gameId), turns } : null
}

/** A match has its bans, but not who banned, and nothing about the order of the picks. */
const bansOf = ({ puuid, match }: StoredMatch): readonly Turn[] => {
  const game = fields(match)
  const mine = list(game['participantIdentities']).find(({ player }) => fields(player)['puuid'] === puuid)
  const myTeamId = list(game['participants']).find(({ participantId }) => participantId === mine?.['participantId'])?.['teamId']
  return list(game['teams']).flatMap(({ teamId, bans }) =>
    list(bans).map(({ championId }) => ({ type: 'ban' as const, championId: Math.max(0, number(championId)), isMyTeam: teamId === myTeamId, isMe: false })))
}

/** What the page shows of champion select. Without a recorded one, the bans of the match are left. */
export const describeDraft = (draft: Draft | null, stored: StoredMatch | undefined, names: Names): readonly DescribedTurn[] =>
  (draft?.turns ?? (stored ? bansOf(stored) : [])).map(({ championId, ...turn }) => ({
    ...turn,
    champion: championId === 0 ? null : { id: championId, name: names.champions.find(({ id }) => id === championId)?.name ?? `Champion ${championId}` },
  }))
