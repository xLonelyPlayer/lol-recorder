import { getLocal, parseJson } from './local-https.ts'

export type GameAnswer = { readonly answers: boolean; readonly body: unknown }
export type Game = { read(): Promise<GameAnswer> }

/** Live game API of the running game. It answers with 404 while the game loads, and not at all without a game. */
export const createGame = (port = 2999): Game => ({
  read: async () => {
    const answer = await getLocal(port, '/liveclientdata/allgamedata')
    return answer?.status === 200 ? { answers: true, body: parseJson(answer.body) } : { answers: false, body: null }
  },
})
