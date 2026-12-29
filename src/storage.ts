import { idsToKeep, totalBytes, videosToDelete } from './calc/cleanup.ts'
import { driveOf, parseWish, problemWithRoom, withFolder, type Problem, type StorageSettings } from './calc/storage.ts'
import type { Store, StoredVideo } from './io/store.ts'

type Deps = {
  readonly store: Store
  readonly minFreeBytes: number
  readonly current: () => StorageSettings
  readonly save: (next: StorageSettings) => Promise<void>
}
type View = { readonly folder: string; readonly limitGb: number; readonly onlyEvents: boolean; readonly allObjectives: boolean; readonly videos: number; readonly usedBytes: number; readonly freeBytes: number | null }
type Answer = Problem | { readonly deletes: { readonly videos: number; readonly bytes: number } } | { readonly saved: View }
export type Storage = { describe(): Promise<View>; change(wish: unknown): Promise<Answer> }

/** A game can have several video files, but for the user it is one video. */
const countGames = (videos: readonly StoredVideo[]): number => new Set(videos.map(video => video.id)).size

/** Where recordings go and how much room they get, as the page shows and changes it. */
export const createStorage = ({ store, minFreeBytes, current, save }: Deps): Storage => {
  const describe = async (): Promise<View> => {
    const [videos, freeBytes] = await Promise.all([store.listVideos(), store.freeBytes().catch(() => null)])
    const { recordingsDirs, cleanupLimitBytes, onlyEvents, allObjectives } = current()
    return { folder: recordingsDirs[0]!, limitGb: cleanupLimitBytes / 1e9, onlyEvents, allObjectives, videos: countGames(videos), usedBytes: totalBytes(videos), freeBytes }
  }

  const change = async (wish: unknown): Promise<Answer> => {
    const parsed = parseWish(wish)
    if ('problem' in parsed) return parsed
    const { folder, limitBytes, onlyEvents, allObjectives } = parsed
    const freeBytes = await store.prepareFolder(folder).catch(() => null)
    if (freeBytes === null) return { problem: `The recorder cannot write to ${folder}. Check the drive and the folder.` }

    const [records, videos] = await Promise.all([store.readRecords(), store.listVideos()])
    const onSameDrive = videos.filter(({ id }) => driveOf(store.folder(id)) === driveOf(folder))
    const problem = problemWithRoom(folder, limitBytes, freeBytes + totalBytes(onSameDrive) - minFreeBytes)
    if (problem) return { problem }

    const { remove } = videosToDelete(videos, idsToKeep(records, videos), limitBytes)
    if (remove.length > 0 && (wish as { readonly confirmed?: unknown }).confirmed !== true) {
      const lost = videos.filter(video => remove.some(({ id, file }) => id === video.id && file === video.file))
      return { deletes: { videos: countGames(lost), bytes: totalBytes(lost) } }
    }
    await save({ recordingsDirs: withFolder(current().recordingsDirs, folder), cleanupLimitBytes: limitBytes, onlyEvents, allObjectives })
    await store.log(`Recordings go to ${folder}, at most ${limitBytes / 1e9} GB, ${onlyEvents ? 'only events' : 'whole matches'}`).catch(() => undefined)
    return { saved: await describe() }
  }

  return { describe, change }
}
