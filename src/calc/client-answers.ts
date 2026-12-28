export type ClientLogin = { readonly port: number; readonly password: string }

/** The League client writes its port and password as "name:pid:port:password:protocol". */
export const parseLockfile = (text: string): ClientLogin | null => {
  const [, , port, password] = text.trim().split(':')
  return port && /^\d+$/.test(port) && password ? { port: Number(port), password } : null
}

const phasesInGame: ReadonlySet<unknown> = new Set(['GameStart', 'InProgress', 'Reconnect'])

/** The client keeps the ID of the last game in the lobby, so the ID counts only while a game runs. */
export const parseGameId = (session: unknown): number | null => {
  const { phase, gameData } = (session ?? {}) as { phase?: unknown; gameData?: { gameId?: unknown } }
  const gameId = gameData?.gameId
  return phasesInGame.has(phase) && typeof gameId === 'number' && gameId > 0 ? gameId : null
}
