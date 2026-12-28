import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createClient } from './io/client.ts'
import { createGame } from './io/game.ts'
import { createObs } from './io/obs.ts'
import { createStore, loadSettings } from './io/store.ts'
import { createRecorder } from './recorder.ts'
import { createPageServer } from './server.ts'

const settings = await loadSettings(join(import.meta.dirname, '..'))
const store = createStore(settings.dataDir)
const recorder = createRecorder({
  game: createGame(), client: createClient(settings.leagueDir), obs: createObs(settings), store, settings, now: Date.now,
})

// The port also makes sure that only one recorder runs.
createPageServer({ store, settings, status: recorder.status })
  .once('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EADDRINUSE') throw error
    console.log(`The recorder is already running: http://127.0.0.1:${settings.pagePort}`)
    process.exit(0)
  })
  .listen(settings.pagePort, '127.0.0.1', () => console.log(`Recorder runs. Open http://127.0.0.1:${settings.pagePort}`))

while (true) {
  await recorder.tick()
  await sleep(recorder.status().phase === 'idle' ? 5000 : 1000)
}
