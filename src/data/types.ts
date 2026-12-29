export type GameEvent = {
  readonly EventID: number
  readonly EventName: string
  readonly EventTime: number
  readonly [field: string]: unknown
}

/** The game clock and the video clock, read at the same moment. */
export type ClockSample = { readonly part: number; readonly gameTimeSeconds: number; readonly videoMs: number }

export type IconSample = {
  readonly part: number
  readonly videoMs: number
  readonly brightness: number
  readonly saturation: number
  readonly rLevel: number
  readonly alive: boolean
}

/** A piece of a video, in the time of the whole recording. */
export type Clip = { readonly startMs: number; readonly endMs: number }

/** The length is always the recorded one. Clips are there when only they are left of the video. */
export type VideoPart = { readonly part: number; readonly durationMs: number; readonly clips?: readonly Clip[] }

export type Scores = { readonly kills: number; readonly deaths: number; readonly assists: number; readonly cs: number }

/** One recorded game, stored as game.json. Raw data only: bookmarks are calculated from it. */
export type GameRecord = {
  readonly id: string
  readonly startedAt: number
  readonly gameId: number | null
  readonly gameMode: string
  readonly championAlias: string
  readonly myNames: readonly string[]
  /** Player name to internal champion name, for all players. Missing in the first recordings. */
  readonly playerChampions?: Readonly<Record<string, string>>
  readonly scores: Scores
  readonly gameTimeSeconds: number
  readonly starred: boolean
  readonly finished: boolean
  readonly parts: readonly VideoPart[]
  readonly events: readonly GameEvent[]
  readonly clock: readonly ClockSample[]
  readonly icon: readonly IconSample[]
}
