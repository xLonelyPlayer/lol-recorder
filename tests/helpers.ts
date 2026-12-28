import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import type { GameRecord } from '../src/data/types.ts'

export const temporaryFolder = async (t: TestContext): Promise<string> => {
  const folder = await mkdtemp(join(tmpdir(), 'lol-recorder-'))
  t.after(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }))
  return folder
}

export const emptyRecord: GameRecord = {
  id: '2026-12-28T21-04-33', startedAt: Date.parse('2026-12-28T21:04:33-03:00'), gameId: 1, gameMode: 'CLASSIC',
  championAlias: 'Jinx', myNames: ['Tester#TEST', 'Tester'], scores: { kills: 0, deaths: 0, assists: 0, cs: 0 },
  gameTimeSeconds: 0, starred: false, finished: false, parts: [], events: [], clock: [], icon: [],
}
