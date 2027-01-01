import { calculateBookmarks } from './calc/bookmarks.ts'
import { idsToKeep, videosToDelete } from './calc/cleanup.ts'
import { cutLength } from './calc/clips.ts'
import { parseDraft, type Draft } from './calc/draft.ts'
import { averageColor } from './calc/picture.ts'
import { lastPart, newRecord, videoName, withNextPart, withProgress } from './calc/record.ts'
import { nextSession, recordToAdopt, recordToContinue, type Command, type SessionState } from './calc/session.ts'
import { isForeignGame, parseSnapshot, type Snapshot } from './calc/snapshot.ts'
import type { Settings } from './data/defaults.ts'
import { isKnownEvent } from './data/event-tags.ts'
import type { GameRecord, VideoPart } from './data/types.ts'
import type { Client } from './io/client.ts'
import type { Game } from './io/game.ts'
import type { Obs } from './io/obs.ts'
import type { Store } from './io/store.ts'

export type Deps = {
  readonly game: Game
  readonly client: Client
  readonly obs: Obs
  readonly store: Store
  readonly settings: Settings
  /** Asked after each game, because the page can change it. */
  readonly cleanupLimitBytes: () => number
  readonly onlyEvents: () => boolean
  readonly now: () => number
}
export type Status = { readonly phase: SessionState['phase']; readonly warnings: readonly string[] }
export type Recorder = {
  tick(): Promise<void>
  status(): Status
  /** The last answer of the running game, for the page. Null without a game. */
  live(): unknown
  /** Ends a running recording and closes OBS. Must not run at the same time as a tick. */
  stop(): Promise<void>
}

type Problem = 'tick' | 'draft' | 'command' | 'lowDisk' | 'blackPicture' | 'unknownAnswer' | 'cleanup' | 'cut'
type Seen = { readonly now: number; readonly body: unknown; readonly gameAnswers: boolean; readonly recordable: boolean; readonly snapshot: Snapshot | null; readonly videoMs: number | null }

const saveEveryMs = 30000
const checkPictureEveryMs = 30000
const darkPicturesForWarning = 3
/** The HUD is not visible while the game loads. */
const hudVisibleFromSeconds = 60

/** What happened so far for the running game. Not stored: after a restart, doing these things again does no harm. */
const freshProgress = (now: number) => ({ savedAt: 0, pictureAt: now, darkPictures: 0, hasHud: false, hasUnexpected: false, loggedEvents: new Set<string>() as ReadonlySet<string> })

export const createRecorder = ({ game, client, obs, store, settings, cleanupLimitBytes, onlyEvents, now }: Deps): Recorder => {
  let state: SessionState = { phase: 'idle' }
  let current: GameRecord | null = null
  let progress = freshProgress(0)
  let savedDraft = ''
  let liveBody: unknown = null
  const problems = new Map<Problem, string>()

  // A log that cannot be written must not stop a recording.
  const log = (message: string): Promise<void> => store.log(message).catch(() => undefined)

  /** Shows a problem until it is reported as solved. The log gets it once. */
  const report = async (problem: Problem, message: string | null): Promise<void> => {
    if (message === null) {
      problems.delete(problem)
    } else if (problems.get(problem) !== message) {
      problems.set(problem, message)
      await log(message)
    }
  }
  const attempt = async (problem: Problem, action: () => Promise<void>): Promise<void> => {
    try {
      await action()
      await report(problem, null)
    } catch (error) {
      await report(problem, error instanceof Error ? error.message : String(error))
    }
  }

  /** The page may set the star at any time, so the stored star always wins. */
  const save = async (record: GameRecord): Promise<GameRecord> => {
    const saved = await store.updateRecord(record.id, stored => ({ ...record, starred: stored.starred }))
    progress = { ...progress, savedAt: now() }
    return saved
  }

  /** Saved after each ban and pick, because the client forgets them when the game starts. */
  const saveDraft = async (draft: Draft | null): Promise<void> => {
    const text = JSON.stringify(draft)
    if (!draft || text === savedDraft) return
    await store.saveDraft(draft)
    savedDraft = text
  }

  const beginPart = async ({ recordable, snapshot }: Seen): Promise<void> => {
    if (!current) {
      if (!recordable) return
      const [records, gameId] = await Promise.all([store.readRecords(), client.gameId()])
      const continuedId = recordToContinue(records, gameId)
      const continued = records.find(record => record.id === continuedId)
      const record = continued ?? newRecord(now(), new Date(now()).getTimezoneOffset(), gameId, snapshot)
      if (!continued) await store.createRecord(record)
      current = record
      progress = freshProgress(now())
      await report('blackPicture', null)
      await report('cut', null)
      await log(`${continued ? 'Continue' : 'Record'} ${record.id} as ${record.championAlias || 'an unknown champion'}`)
    }
    current = withNextPart(current)
    await save(current)
    await obs.startPart(store.folder(current.id), lastPart(current))
  }

  /** The app was restarted while OBS kept recording. */
  const adopt = async (): Promise<void> => {
    const [records, gameId] = await Promise.all([store.readRecords(), client.gameId()])
    const id = recordToAdopt(records, gameId)
    current = records.find(record => record.id === id) ?? null
    progress = freshProgress(now())
    await log(current ? `Continue ${current.id} after a restart` : 'OBS records a game that is over, stop it')
    if (!current) await obs.finishPart()
  }

  const cleanUp = async (recordedId: string): Promise<void> => {
    const [records, videos] = await Promise.all([store.readRecords(), store.listVideos()])
    const limitBytes = cleanupLimitBytes()
    const { remove, overLimit } = videosToDelete(videos, idsToKeep(records, videos, recordedId), limitBytes)
    for (const { id, file } of remove) {
      const result = await store.deleteVideo(id, file).then(() => 'Deleted', error => `Could not delete (${error.message})`)
      await log(`${result} ${id}/${file} to stay below the size limit`)
    }
    await report('cleanup', overLimit ? `Videos use more than ${limitBytes / 1e9} GB. Remove some stars to make room.` : null)
  }

  /** A part without events and a part that cannot be cut stay whole. */
  const cutToEvents = async (record: GameRecord): Promise<GameRecord> => {
    // What is cut away is lost, so objectives without me stay in the video. The page can show them later.
    const bookmarks = calculateBookmarks(record, { ...settings, allObjectives: true })
    const cutPart = async (video: VideoPart): Promise<VideoPart> => {
      const ranges = bookmarks.filter(({ part }) => part === video.part)
      if (video.clips || ranges.length === 0) return video
      const clips = await store.cutVideo(record.id, videoName(video.part), ranges)
      await log(`Kept only its events of ${record.id}/${videoName(video.part)}: ${Math.round(cutLength(clips) / 1000)} of ${Math.round(video.durationMs / 1000)} seconds`)
      return { ...video, clips }
    }
    let { parts } = record
    await attempt('cut', async () => {
      for (const video of record.parts) {
        const cut = await cutPart(video).catch(error => { throw new Error(`The whole video of ${record.id} stays, it could not be cut to its events: ${error.message}`) })
        parts = parts.map(part => part === video ? cut : part)
      }
    })
    return { ...record, parts }
  }

  const finish = async ({ videoMs }: Pick<Seen, 'videoMs'>): Promise<void> => {
    let isVideoClosed = false
    try {
      if (videoMs !== null) await obs.finishPart()
      isVideoClosed = true
    } finally {
      if (current) {
        const recorded = withProgress(current, null, videoMs)
        // Forget the game first. If saving fails, the next game must not continue this record.
        current = null
        // Saved as unfinished before the cut, so the page asks again for the video once it is over.
        const isWanted = isVideoClosed && onlyEvents() && !(await save(recorded)).starred
        const finished = { ...(isWanted ? await cutToEvents(recorded) : recorded), finished: true }
        await save(finished)
        await log(`Finished ${finished.id}`)
        await cleanUp(finished.id)
      }
    }
  }

  const commands: Readonly<Record<Command, (seen: Seen) => Promise<void>>> = {
    startObs: () => obs.start(),
    stopObs: () => obs.stop(),
    startRecording: beginPart,
    startNextPart: beginPart,
    adoptRecording: adopt,
    finishRecording: finish,
  }

  const checkPicture = async (): Promise<void> => {
    const { brightness } = averageColor(await obs.picture({ width: 32, height: 32 }, 'bmp'))
    const darkPictures = brightness < 2 ? progress.darkPictures + 1 : 0
    progress = { ...progress, darkPictures }
    await report('blackPicture', darkPictures >= darkPicturesForWarning ? 'Game picture is black. Set League to borderless mode.' : null)
  }

  const follow = async (record: GameRecord, { now, body, gameAnswers, snapshot, videoMs }: Seen): Promise<void> => {
    const next = withProgress(record, snapshot, videoMs)
    current = next
    if (next.events !== record.events || now - progress.savedAt >= saveEveryMs) await save(next)

    const unknown = next.events.map(event => event.EventName).filter(name => !isKnownEvent(name) && !progress.loggedEvents.has(name))
    if (unknown.length > 0) {
      progress = { ...progress, loggedEvents: new Set([...progress.loggedEvents, ...unknown]) }
      await log(`Unknown events: ${[...new Set(unknown)].join(', ')}`)
    }
    if (gameAnswers) await report('unknownAnswer', snapshot ? null : 'The game answers in an unknown way. The video is recorded, but marks may be missing.')
    if (gameAnswers && !snapshot && !progress.hasUnexpected) {
      progress = { ...progress, hasUnexpected: true }
      await store.saveFile(record.id, 'unexpected.json', JSON.stringify(body))
      await log(`See ${record.id}/unexpected.json for the unknown answer`)
    }
    if (videoMs === null) return
    if (now - progress.pictureAt >= checkPictureEveryMs) {
      progress = { ...progress, pictureAt: now }
      await checkPicture()
    }
    if (!progress.hasHud && (snapshot?.gameTimeSeconds ?? 0) >= hudVisibleFromSeconds) {
      progress = { ...progress, hasHud: true }
      await store.saveFile(record.id, 'hud.jpg', await obs.picture(settings.video, 'jpg'))
    }
  }

  const tick = (): Promise<void> => attempt('tick', async () => {
    // Game and video position are read together, because each pair becomes one clock sample.
    const [answer, obsStatus, clientUp, freeBytes, champSelect] = await Promise.all([
      game.read(), obs.status(), client.isUp(), state.phase === 'clientOpen' ? store.freeBytes() : Infinity,
      state.phase === 'clientOpen' ? client.get('/lol-champ-select/v1/session') : null,
    ])
    liveBody = answer.answers ? answer.body : null
    await attempt('draft', () => saveDraft(parseDraft(champSelect)))
    const snapshot = parseSnapshot(answer.body)
    const recordable = answer.answers && !isForeignGame(answer.body)
    const seen: Seen = { now: now(), body: answer.body, gameAnswers: answer.answers, recordable, snapshot, videoMs: obsStatus.state === 'recording' ? obsStatus.videoMs : null }
    const step = nextSession(state, { now: seen.now, clientUp, gameAnswers: answer.answers, recordable, obs: obsStatus.state, freeBytes }, settings)
    state = step.state
    await report('lowDisk', step.warnings.includes('lowDisk') ? `Less than ${settings.minFreeBytes / 1e9} GB free on the drive. Games are not recorded.` : null)
    if (step.commands.length > 0) {
      await attempt('command', async () => { for (const command of step.commands) await commands[command](seen) })
    }
    if (state.phase === 'recording' && current) await follow(current, seen)
  })

  const stop = async (): Promise<void> => {
    await attempt('command', async () => {
      const { state: obsState, videoMs } = await obs.status()
      await finish({ videoMs: obsState === 'recording' ? videoMs : null })
    })
    await attempt('command', () => obs.stop())
  }

  return { tick, stop, live: () => liveBody, status: () => ({ phase: state.phase, warnings: [...problems.values()] }) }
}
