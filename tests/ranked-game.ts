import { readFileSync } from 'node:fs'
import type { GameEvent } from '../src/data/types.ts'

type Poll = { readonly t: number; readonly status: number } | { readonly t: number; readonly g: number; readonly n: number; readonly r: number; readonly dead: boolean; readonly s: readonly [number, number, number, number] }
type Fixture = { readonly player: Record<string, string>; readonly champion: Record<string, string>; readonly gameMode: string; readonly events: readonly GameEvent[]; readonly polls: readonly Poll[] }

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ranked-game.json', import.meta.url), 'utf8')) as Fixture

/** Real answers of the game API, one per second, rebuilt from the compact fixture. */
export const rankedGame = fixture.polls.map(poll => 'status' in poll
  ? { atMs: poll.t, status: poll.status, body: { errorCode: 'RESOURCE_NOT_FOUND', httpStatus: poll.status } as unknown }
  : {
      atMs: poll.t,
      status: 200,
      body: {
        activePlayer: { ...fixture.player, abilities: { R: { abilityLevel: poll.r } } },
        allPlayers: [{ ...fixture.player, ...fixture.champion, isDead: poll.dead, scores: { kills: poll.s[0], deaths: poll.s[1], assists: poll.s[2], creepScore: poll.s[3], wardScore: 0 } }],
        events: { Events: fixture.events.slice(0, poll.n) },
        gameData: { gameMode: fixture.gameMode, gameTime: poll.g, mapName: 'Map11' },
      } as unknown,
    })
