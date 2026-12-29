export type VideoFile = { readonly id: string; readonly file: string }

export const totalBytes = (videos: readonly { readonly bytes: number }[]): number => videos.reduce((sum, video) => sum + video.bytes, 0)

/** A game.json that cannot be read may belong to a starred game, so only readable records lose videos. */
export const idsToKeep = (
  records: readonly { readonly id: string; readonly starred: boolean }[],
  videos: readonly { readonly id: string }[],
  recordedId?: string,
): ReadonlySet<string> => {
  const deletable = new Set(records.filter(record => !record.starred && record.id !== recordedId).map(record => record.id))
  return new Set(videos.map(video => video.id).filter(id => !deletable.has(id)))
}

/** Picks the oldest videos until the rest fits. Record IDs are start times, so sorting by ID sorts by age. */
export const videosToDelete = (
  videos: readonly (VideoFile & { readonly bytes: number })[],
  keepIds: ReadonlySet<string>,
  limitBytes: number,
): { readonly remove: readonly VideoFile[]; readonly overLimit: boolean } => {
  const tooMany = totalBytes(videos) - limitBytes
  const candidates = videos
    .filter(video => !keepIds.has(video.id))
    .toSorted((a, b) => a.id.localeCompare(b.id) || a.file.localeCompare(b.file))
  const remove = candidates.filter((_, index) => totalBytes(candidates.slice(0, index)) < tooMany)
  return { remove: remove.map(({ id, file }) => ({ id, file })), overLimit: totalBytes(remove) < tooMany }
}
