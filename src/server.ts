import { createReadStream, readFileSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { calculateBookmarks, partLength } from './calc/bookmarks.ts'
import { cutLength, withCutTimes } from './calc/clips.ts'
import { describeDraft } from './calc/draft.ts'
import { describeFights, type Fight } from './calc/fights.ts'
import { championsByPlayer, type Names, type StoredMatch } from './calc/history.ts'
import { describeLive } from './calc/live.ts'
import { describeMatch, iconKinds, type IconKind } from './calc/match.ts'
import { describeProfile } from './calc/profile.ts'
import { parseRange } from './calc/range.ts'
import { isRecordId, videoName } from './calc/record.ts'
import type { Settings } from './data/defaults.ts'
import type { GameRecord } from './data/types.ts'
import { iconFile, profilePictureFile, profilePictures, readNames, readRows, readThings } from './history.ts'
import type { Store } from './io/store.ts'
import type { Status } from './recorder.ts'
import type { Storage } from './storage.ts'

type Deps = { readonly store: Store; readonly storage: Storage; readonly settings: Settings; readonly allObjectives: () => boolean; readonly status: () => Status; readonly stop: () => void; readonly webDir?: string
  /** The last answer of the running game, null without one. */
  readonly live?: () => unknown
  /** Asks the League client for a picture that is not stored. */
  readonly fetchIcon?: (kind: IconKind, id: number) => Promise<Uint8Array | null>
}

const defaultWebDir = join(import.meta.dirname, '..', 'web')
/** Only these files are served, so a path can never lead out of the folder. */
const pageFiles: ReadonlyMap<string, readonly [file: string, type: string]> = new Map<string, readonly [string, string]>([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ...['app', 'casts', 'elements', 'fights', 'games', 'live', 'match', 'periods', 'profile', 'settings', 'tabs', 'tooltip', 'video'].map(name => [`/${name}.js`, [`${name}.js`, 'text/javascript; charset=utf-8']] as const),
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/icon.ico', ['icon.ico', 'image/x-icon']],
])
const maxBodyBytes = 1000

const send = (response: ServerResponse, status: number, body: string | Uint8Array, type = 'text/plain; charset=utf-8'): void => {
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(body)
}
const sendJson = (response: ServerResponse, value: unknown): void => send(response, 200, JSON.stringify(value), 'application/json')

/** Null when the body is too long or not JSON. The rest of a long body is read and dropped, so the answer still arrives. */
const readJson = async (request: IncomingMessage): Promise<unknown> => {
  let text = ''
  let bytes = 0
  for await (const chunk of request.setEncoding('utf8')) {
    bytes += chunk.length
    if (bytes <= maxBodyBytes) text += chunk
  }
  try {
    return bytes <= maxBodyBytes ? JSON.parse(text) : null
  } catch {
    return null
  }
}

/**
 * The file grows while a game is being recorded. The player reads it with many requests and gives up when the size
 * changes between them, so the page asks for the size it saw first.
 */
const sendVideo = async (request: IncomingMessage, response: ServerResponse, path: string): Promise<void> => {
  const wantedBytes = Number(/\?bytes=(\d+)$/.exec(request.url ?? '')?.[1] ?? Infinity)
  const size = await stat(path).then(info => Math.min(info.size, wantedBytes), () => null)
  if (size === null) return send(response, 404, 'No such video')
  const range = parseRange(request.headers.range, size)
  if (range === 'invalid') {
    response.writeHead(416, { 'Content-Range': `bytes */${size}` }).end()
    return
  }
  const { start, end } = range === 'whole' ? { start: 0, end: size - 1 } : range
  response.writeHead(range === 'whole' ? 200 : 206, {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Content-Length': end - start + 1,
    ...(range !== 'whole' && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
  })
  if (size === 0) return void response.end()
  // The player drops a request whenever the user jumps, so a broken connection is normal.
  await pipeline(createReadStream(path, { start, end }), response).catch(() => undefined)
}

/** Page and data for the browser on this PC. The caller must listen on 127.0.0.1 only. */
export const createPageServer = ({ store, storage, settings, allObjectives, status, stop, webDir = defaultWebDir, live = () => null, fetchIcon = async () => null }: Deps): Server => {
  // Read once, like the code of the recorder. A newer page would not fit an older recorder that still runs.
  const page = new Map([...pageFiles].map(([path, [file, type]]) => [path, { content: readFileSync(join(webDir, file)), type }]))

  const findRecord = async (id: string): Promise<GameRecord | null> =>
    isRecordId(id) ? (await store.readRecords()).find(record => record.id === id) ?? null : null

  const describeRecording = async (record: GameRecord, matches: readonly StoredMatch[], names: Names, fights: readonly Fight[]) => {
    const bytesOf = new Map((await store.listVideos()).filter(video => video.id === record.id).map(video => [video.file, video.bytes]))
    const parts = record.parts
      .filter(({ part }) => bytesOf.has(videoName(part)))
      .map(({ part, clips }) => ({ part, durationMs: clips ? cutLength(clips) : partLength(record, part), bytes: bytesOf.get(videoName(part)) }))
    const bookmarks = calculateBookmarks(record, { ...settings, allObjectives: allObjectives() }, championsByPlayer(record, matches, names), fights)
    return { finished: record.finished, parts, bookmarks: withCutTimes(bookmarks, record.parts) }
  }

  /** One line of the list with everything behind it: the recording, the match, or both. Null when the key is unknown. */
  const describeGame = async (key: string) => {
    const [rows, records, matches, names] = await Promise.all([readRows(store), store.readRecords(), store.readMatches(), readNames(store)])
    const row = rows.find(known => known.key === key)
    if (!row) return null
    const record = records.find(known => known.id === row.recordId)
    const stored = row.gameId === null ? undefined : matches.find(({ match }) => (match as { readonly gameId?: unknown }).gameId === row.gameId)
    const match = stored ? describeMatch(stored, await store.readTimeline(row.gameId!), names, await readThings(store)) : null
    // The recording knows the game ID before there is a match.
    const gameId = row.gameId ?? record?.gameId ?? null
    const draft = describeDraft(gameId === null ? null : await store.readDraft(gameId), stored, names)
    const fights = match ? describeFights(await store.readDamage(row.gameId!), match.teams.map(team => team.players)) : []
    return {
      row,
      ...(record ? await describeRecording(record, matches, names, fights) : { finished: true, parts: [], bookmarks: [] }),
      match,
      draft,
    }
  }

  const answer = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'")
    response.setHeader('X-Content-Type-Options', 'nosniff')

    // Another site can point its own name at 127.0.0.1. The Host header shows that name.
    const { host, origin } = request.headers
    const port = request.socket.localPort
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(response, 403, 'Wrong host')

    const path = (request.url ?? '/').split('?')[0]!
    const [, area, second = '', third = '', fourth, ...rest] = path.split('/')

    // Only the page itself may change something. Browsers add the Origin header to every POST.
    if (request.method === 'POST' && origin !== `http://${host}`) return send(response, 403, 'Wrong origin')
    if (request.method === 'POST' && path === '/api/stop') {
      response.once('finish', stop)
      return sendJson(response, { stopping: true })
    }
    if (request.method === 'POST' && path === '/api/settings') {
      const result = await storage.change(await readJson(request))
      return 'problem' in result ? send(response, 400, result.problem) : sendJson(response, result)
    }
    if (request.method === 'POST' && area === 'api' && second === 'games' && fourth === 'star' && rest.length === 0) {
      const body = await readJson(request) as { readonly starred?: unknown } | null
      const record = await findRecord(third)
      if (!record) return send(response, 404, 'No such game')
      const starred = body?.starred
      if (typeof starred !== 'boolean') return send(response, 400, 'Expected {"starred": true} or {"starred": false}')
      await store.updateRecord(record.id, stored => ({ ...stored, starred }))
      return sendJson(response, { starred })
    }
    if (request.method !== 'GET') return send(response, 404, 'Not found')

    const pageFile = page.get(path)
    if (pageFile) return send(response, 200, pageFile.content, pageFile.type)
    if (path === '/api/status') return sendJson(response, status())
    if (path === '/api/settings') return sendJson(response, await storage.describe())
    if (path === '/api/games') return sendJson(response, await readRows(store))
    if (path === '/api/live') return sendJson(response, describeLive(live(), await readNames(store), await readThings(store)))
    if (path === '/api/profile') {
      const [saved, matches, rows, names] = await Promise.all([store.readProfile(), store.readMatches(), readRows(store), readNames(store)])
      return sendJson(response, describeProfile(saved, matches, rows, names))
    }
    if (area === 'api' && second === 'games' && fourth === undefined) {
      const game = await describeGame(third)
      return game ? sendJson(response, game) : send(response, 404, 'No such game')
    }
    const [, iconKind, iconId] = /^\/assets\/(\w+)\/(\d+)\.png$/.exec(path) ?? []
    const kind = iconKinds.find(known => known === iconKind)
    if (kind) {
      const icon = await store.readAsset(iconFile(kind, Number(iconId))) ?? await fetchIcon(kind, Number(iconId))
      return icon ? send(response, 200, icon, 'image/png') : send(response, 404, 'No such icon')
    }
    const [, pictureKind, pictureId] = /^\/assets\/([\w-]+)\/(\d+)\.jpg$/.exec(path) ?? []
    const picture = profilePictures.find(known => known === pictureKind)
    if (picture) {
      const content = await store.readAsset(profilePictureFile(picture, Number(pictureId)))
      return content ? send(response, 200, content, 'image/jpeg') : send(response, 404, 'No such picture')
    }
    if (area === 'video' && fourth === undefined && isRecordId(second) && /^\d+$/.test(third)) {
      return sendVideo(request, response, join(store.folder(second), videoName(Number(third))))
    }
    send(response, 404, 'Not found')
  }

  return createServer((request, response) => {
    answer(request, response).catch(async error => {
      await store.log(`Page request failed: ${request.method} ${request.url}: ${error.message}`).catch(() => undefined)
      if (response.headersSent) response.destroy()
      else send(response, 500, 'Something went wrong, see log.txt')
    })
  })
}
