import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseGameId, parseLockfile } from '../calc/client-answers.ts'
import { getLocal, parseJson } from './local-https.ts'

export type Client = {
  isUp(): Promise<boolean>
  gameId(): Promise<number | null>
  /** Parsed JSON, or null when the client is closed or refuses. */
  get(path: string): Promise<unknown | null>
}

/** API of the League client. The password in the lockfile is read for each request and never logged or stored. */
export const createClient = (leagueDir: string): Client => {
  const getBody = async (path: string): Promise<Buffer | null> => {
    const login = parseLockfile(await readFile(join(leagueDir, 'lockfile'), 'utf8').catch(() => ''))
    const answer = login && await getLocal(login.port, path, `riot:${login.password}`)
    return answer?.status === 200 ? answer.body : null
  }
  const get = async (path: string) => {
    const body = await getBody(path)
    return body && parseJson(body)
  }
  return {
    get,
    // A crash can leave an old lockfile, so only an answer proves that the client runs.
    isUp: async () => await getBody('/lol-gameflow/v1/gameflow-phase') !== null,
    gameId: async () => parseGameId(await get('/lol-gameflow/v1/session')),
  }
}
