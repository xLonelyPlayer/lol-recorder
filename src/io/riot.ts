export type RiotAnswer = { readonly status: number; readonly body: unknown }
export type Riot = {
  /** Null without a key. Status 0 when no answer came. */
  get(server: string, path: string): Promise<RiotAnswer | null>
}

const answerMs = 20000

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Riot's web API. The key is read for each request, so a new one counts at once. It is never logged, also not as part of an error. */
export const createRiot = (readKey: () => Promise<string>, addressOf = (server: string): string => `https://${server}.api.riotgames.com`): Riot => ({
  get: async (server, path) => {
    try {
      const key = (await readKey()).trim()
      if (key === '') return null
      const answer = await fetch(`${addressOf(server)}${path}`, { headers: { 'X-Riot-Token': key }, redirect: 'error', signal: AbortSignal.timeout(answerMs) })
      return { status: answer.status, body: parse(await answer.text()) }
    } catch {
      return { status: 0, body: null }
    }
  },
})
