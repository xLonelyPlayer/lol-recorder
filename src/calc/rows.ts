import type { GameRecord, Scores } from '../data/types.ts'

/** One line in the list of games. */
export type Row = {
  readonly key: string
  readonly recordId: string | null
  readonly startedAt: number
  readonly champion: string
  readonly result: 'win' | 'loss' | 'remake' | 'unknown'
  readonly scores: Scores
  readonly durationSeconds: number
  readonly queue: string
  readonly hasVideo: boolean
  readonly starred: boolean
}

export const toRow = (record: GameRecord, hasVideo: boolean): Row => ({
  key: record.id,
  recordId: record.id,
  startedAt: record.startedAt,
  champion: record.championAlias,
  result: 'unknown',
  scores: record.scores,
  durationSeconds: Math.round(record.gameTimeSeconds),
  queue: record.gameMode,
  hasVideo,
  starred: record.starred,
})
