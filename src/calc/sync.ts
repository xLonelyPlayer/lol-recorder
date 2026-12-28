import type { ClockSample } from '../data/types.ts'

export type VideoPlace = { readonly part: number; readonly videoMs: number }

/**
 * Finds the video position of a moment in the game. The first sample at or after the event is the closest one
 * that already includes any pause before it. The position is negative when the event is older than the video part.
 */
export const locate = (eventTimeSeconds: number, clock: readonly ClockSample[]): VideoPlace | null => {
  const sample = clock.find(candidate => candidate.gameTimeSeconds >= eventTimeSeconds)
  return sample ? { part: sample.part, videoMs: sample.videoMs - (sample.gameTimeSeconds - eventTimeSeconds) * 1000 } : null
}
