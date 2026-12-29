import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseGameId, parseLockfile } from '../calc/client-answers.ts'
import { getLocal, parseJson } from './local-https.ts'

export type Client = {
  isUp(): Promise<boolean>
  gameId(): Promise<number | null>
  /** Parsed JSON, or null when the client is closed or refuses. */
  get(path: string, answerMs?: number): Promise<unknown | null>
  /** The same as raw bytes, for pictures. */
  getFile(path: string): Promise<Uint8Array | null>
}

/** API of the League client. The password in the lockfile is read for each request and never logged or stored. */
export const createClient = (leagueDir: string): Client => {
  const getFile = async (path: string, answerMs?: number): Promise<Buffer | null> => {
    const login = parseLockfile(await readFile(join(leagueDir, 'lockfile'), 'utf8').catch(() => ''))
    const answer = login && await getLocal(login.port, path, `riot:${login.password}`, answerMs)
    return answer?.status === 200 ? answer.body : null
  }
  const get = async (path: string, answerMs?: number) => {
    const body = await getFile(path, answerMs)
    return body && parseJson(body)
  }
  return {
    get,
    getFile: path => getFile(path),
    // A crash can leave an old lockfile, so only an answer proves that the client runs.
    isUp: async () => await getFile('/lol-gameflow/v1/gameflow-phase') !== null,
    gameId: async () => parseGameId(await get('/lol-gameflow/v1/session')),
  }
}
