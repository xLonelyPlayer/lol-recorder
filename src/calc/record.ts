import type { GameRecord } from '../data/types.ts'
import { mergeEvents, type Snapshot } from './snapshot.ts'

/** Folder name of a recorded game: its local start time. */
export const toRecordId = (epochMs: number, timezoneOffsetMinutes: number): string =>
  new Date(epochMs - timezoneOffsetMinutes * 60000).toISOString().slice(0, 19).replaceAll(':', '-')

/** Record IDs arrive in URLs and become folder names, so only this exact shape is accepted. */
export const isRecordId = (text: string): boolean => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$/.test(text)

export const videoName = (part: number): string => `video-${part}.mp4`

export const isVideoName = (text: string): boolean => /^video-\d+\.mp4$/.test(text)

/** The snapshot is null when the game answers in an unknown shape. The first readable answer fills the gaps. */
export const newRecord = (now: number, timezoneOffsetMinutes: number, gameId: number | null, snapshot: Snapshot | null): GameRecord => ({
  id: toRecordId(now, timezoneOffsetMinutes),
  startedAt: now,
  gameId,
  gameMode: snapshot?.gameMode ?? '',
  championAlias: snapshot?.championAlias ?? '',
  myNames: snapshot?.myNames ?? [],
  scores: snapshot?.scores ?? { kills: 0, deaths: 0, assists: 0, cs: 0 },
  gameTimeSeconds: snapshot?.gameTimeSeconds ?? 0,
  starred: false,
  finished: false,
  parts: [],
  events: [],
  clock: [],
  icon: [],
})

export const lastPart = (record: GameRecord): number => record.parts.at(-1)?.part ?? 0

/** Opens the next video part. A part without video, because OBS failed to start, gives its number back. */
export const withNextPart = (record: GameRecord): GameRecord => {
  const parts = record.parts.filter(part => part.durationMs > 0)
  return { ...record, finished: false, parts: [...parts, { part: (parts.at(-1)?.part ?? 0) + 1, durationMs: 0 }] }
}

/** Adds what one poll showed. The video position is null while OBS does not record. */
export const withProgress = (record: GameRecord, snapshot: Snapshot | null, videoMs: number | null): GameRecord => {
  const part = lastPart(record)
  const parts = videoMs === null ? record.parts : record.parts.map(video => video.part === part ? { part, durationMs: videoMs } : video)
  if (!snapshot) return { ...record, parts }
  const { gameTimeSeconds } = snapshot
  return {
    ...record,
    parts,
    gameTimeSeconds,
    gameMode: record.gameMode || snapshot.gameMode,
    playerChampions: { ...record.playerChampions, ...snapshot.playerChampions },
    myNames: record.myNames.length > 0 ? record.myNames : snapshot.myNames,
    ...(snapshot.championAlias && { championAlias: snapshot.championAlias, scores: snapshot.scores }),
    events: mergeEvents(record.events, snapshot.events),
    clock: videoMs === null ? record.clock : [...record.clock, { part, gameTimeSeconds, videoMs }],
  }
}
