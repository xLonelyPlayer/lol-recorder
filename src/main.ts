import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createClient } from './io/client.ts'
import { createGame } from './io/game.ts'
import { createObs } from './io/obs.ts'
import { createStore, loadSettings } from './io/store.ts'
import { createRecorder } from './recorder.ts'

const settings = await loadSettings(join(import.meta.dirname, '..'))
const store = createStore(settings.dataDir)
const recorder = createRecorder({
  game: createGame(), client: createClient(settings.leagueDir), obs: createObs(settings), store, settings, now: Date.now,
})

while (true) {
  await recorder.tick()
  await sleep(recorder.status().phase === 'idle' ? 5000 : 1000)
}
