export type VideoFile = { readonly id: string; readonly file: string }

const total = (videos: readonly { readonly bytes: number }[]): number => videos.reduce((sum, video) => sum + video.bytes, 0)

/** Picks the oldest videos until the rest fits. Record IDs are start times, so sorting by ID sorts by age. */
export const videosToDelete = (
  videos: readonly (VideoFile & { readonly bytes: number })[],
  keepIds: ReadonlySet<string>,
  limitBytes: number,
): { readonly remove: readonly VideoFile[]; readonly overLimit: boolean } => {
  const tooMany = total(videos) - limitBytes
  const candidates = videos
    .filter(video => !keepIds.has(video.id))
    .toSorted((a, b) => a.id.localeCompare(b.id) || a.file.localeCompare(b.file))
  const remove = candidates.filter((_, index) => total(candidates.slice(0, index)) < tooMany)
  return { remove: remove.map(({ id, file }) => ({ id, file })), overLimit: total(remove) < tooMany }
}
