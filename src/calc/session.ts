import type { GameRecord } from '../data/types.ts'

export type SessionState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'clientOpen'; readonly clientGoneSince: number | null; readonly obsStartedAt: number }
  | { readonly phase: 'recording'; readonly lastAnswerAt: number }
  | { readonly phase: 'finishing' }

export type Observation = {
  readonly now: number
  readonly clientUp: boolean
  /** The game API returned HTTP 200, in a known shape or not. */
  readonly gameAnswers: boolean
  /** The answer describes a game of mine that should be recorded. */
  readonly recordable: boolean
  readonly obs: 'down' | 'ready' | 'recording'
  readonly freeBytes: number
}

export type Command = 'startObs' | 'stopObs' | 'startRecording' | 'adoptRecording' | 'startNextPart' | 'finishRecording'
export type Warning = 'lowDisk'
export type Step = { readonly state: SessionState; readonly commands: readonly Command[]; readonly warnings: readonly Warning[] }

const obsRestartMs = 10000
const gameSilentMs = 10000
const clientGoneMs = 30000

const step = (state: SessionState, commands: readonly Command[] = [], warnings: readonly Warning[] = []): Step => ({ state, commands, warnings })

const nextWhenOpen = (state: SessionState & { phase: 'clientOpen' }, seen: Observation, minFreeBytes: number): Step => {
  if (seen.recordable && seen.obs === 'ready') {
    return seen.freeBytes < minFreeBytes ? step(state, [], ['lowDisk']) : step({ phase: 'recording', lastAnswerAt: seen.now }, ['startRecording'])
  }
  const isPresent = seen.clientUp || seen.gameAnswers
  const clientGoneSince = isPresent ? null : state.clientGoneSince ?? seen.now
  if (clientGoneSince !== null && seen.now - clientGoneSince >= clientGoneMs) return step({ phase: 'idle' }, ['stopObs'])
  if (seen.obs === 'down' && isPresent && seen.now - state.obsStartedAt >= obsRestartMs) {
    return step({ ...state, clientGoneSince, obsStartedAt: seen.now }, ['startObs'])
  }
  return step({ ...state, clientGoneSince })
}

const nextWhenRecording = (state: SessionState & { phase: 'recording' }, seen: Observation): Step => {
  if (!seen.gameAnswers) {
    return seen.now - state.lastAnswerAt >= gameSilentMs ? step({ phase: 'finishing' }, ['finishRecording']) : step(state)
  }
  const answered: SessionState = { phase: 'recording', lastAnswerAt: seen.now }
  if (seen.obs === 'down') return step(answered, ['startObs'])
  return seen.obs === 'ready' ? step(answered, ['startNextPart']) : step(answered)
}

/** Decides what to do next. The main loop runs the returned commands in order. */
export const nextSession = (state: SessionState, seen: Observation, limits: { readonly minFreeBytes: number }): Step => {
  // The app was restarted while OBS kept recording.
  if ((state.phase === 'idle' || state.phase === 'clientOpen') && seen.obs === 'recording') {
    return step({ phase: 'recording', lastAnswerAt: seen.now }, ['adoptRecording'])
  }
  switch (state.phase) {
    case 'idle':
      return seen.clientUp || seen.recordable
        ? step({ phase: 'clientOpen', clientGoneSince: null, obsStartedAt: seen.now }, ['startObs'])
        : step(state)
    case 'clientOpen':
      return nextWhenOpen(state, seen, limits.minFreeBytes)
    case 'recording':
      return nextWhenRecording(state, seen)
    case 'finishing':
      return seen.obs === 'recording'
        ? step(state, ['finishRecording'])
        : step({ phase: 'clientOpen', clientGoneSince: null, obsStartedAt: seen.now })
  }
}

/** After a reconnect, the same game continues in the same folder. */
export const recordToContinue = (records: readonly GameRecord[], gameId: number | null): string | null =>
  gameId === null ? null : records.find(record => record.gameId === gameId)?.id ?? null

/** The record that OBS was filling when the app stopped. Null when a different game runs by now. Records come newest first. */
export const recordToAdopt = (records: readonly GameRecord[], gameId: number | null): string | null => {
  const newest = records.find(record => !record.finished)
  const isOtherGame = gameId !== null && newest?.gameId != null && newest.gameId !== gameId
  return newest && !isOtherGame ? newest.id : null
}
