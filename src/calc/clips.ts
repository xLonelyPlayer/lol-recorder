import type { Clip, VideoPart } from '../data/types.ts'
import type { Bookmark } from './bookmarks.ts'

const lengthOf = ({ startMs, endMs }: Clip): number => endMs - startMs

export const cutLength = (clips: readonly Clip[]): number => clips.reduce((sum, clip) => sum + lengthOf(clip), 0)

/** Position of a recorded moment in the short video. A moment that was cut away becomes the nearest one that is left. */
export const toCutMs = (clips: readonly Clip[], ms: number): number =>
  clips.reduce((sum, clip) => sum + Math.min(Math.max(ms - clip.startMs, 0), lengthOf(clip)), 0)

/** Marks are calculated for the whole recording. Here they move to where the short video shows them. */
export const withCutTimes = (bookmarks: readonly Bookmark[], parts: readonly VideoPart[]): readonly Bookmark[] => bookmarks.map(bookmark => {
  const clips = parts.find(({ part }) => part === bookmark.part)?.clips
  if (!clips) return bookmark
  const toCutRange = ({ startMs, endMs }: Clip): Clip => ({ startMs: toCutMs(clips, startMs), endMs: toCutMs(clips, endMs) })
  return {
    ...bookmark,
    ...toCutRange(bookmark),
    tags: bookmark.tags.map(tag => ({ ...tag, ...toCutRange(tag), atMs: toCutMs(clips, tag.atMs) })),
  }
})
