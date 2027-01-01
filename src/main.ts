import { once } from 'node:events'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { createHistory, fetchIcon } from './history.ts'
import { createCapture } from './io/capture.ts'
import { createClient } from './io/client.ts'
import { createGame } from './io/game.ts'
import { createObs } from './io/obs.ts'
import { createRiot } from './io/riot.ts'
import { createStore, loadSettings, saveSettings } from './io/store.ts'
import { openWindow } from './io/window.ts'
import { createRecorder, type Status } from './recorder.ts'
import { createPageServer } from './server.ts'
import { releaseDefaults } from './calc/settings.ts'
import type { StorageSettings } from './calc/storage.ts'
import { readArgument } from './calc/window.ts'
import { createStorage } from './storage.ts'

/** Only the exe of a release gives folders, see src/window/start.ts. A checkout keeps its settings beside the code. */
const settingsDir = readArgument(process.argv, 'settings')
const configDir = settingsDir || join(import.meta.dirname, '..')
const load = () => loadSettings(configDir, settingsDir ? releaseDefaults(settingsDir, readArgument(process.argv, 'videos')) : {})
const settings = await load()
/** The page can change these while the recorder runs, so they are asked for each time. */
let current: StorageSettings = settings
const store = createStore(settings.dataDir, () => current.recordingsDirs)
const storage = createStorage({
  store, minFreeBytes: settings.minFreeBytes, current: () => current,
  save: async next => {
    await saveSettings(configDir, next)
    current = next
  },
})
const client = createClient(settings.leagueDir)
const riot = createRiot(async () => (await load()).riotApiKey)
const history = createHistory({ client, riot, store })
const obs = settings.recorder === 'own' ? createCapture(settings, message => store.log(message).catch(() => undefined)) : createObs(settings)
const recorder = createRecorder({
  game: createGame(), client, obs, store, settings, cleanupLimitBytes: () => current.cleanupLimitBytes, onlyEvents: () => current.onlyEvents, now: Date.now,
})

const status = (): Status => {
  const { phase, warnings } = recorder.status()
  return { phase, warnings: [...warnings, ...history.warnings()] }
}

const stopping = new AbortController()
const pageUrl = `http://127.0.0.1:${settings.pagePort}`
/** The Start menu shortcut asks for a window, the start with Windows does not. */
const showWindow = async (): Promise<void> => {
  if (!process.argv.includes('--window')) return
  const problem = await openWindow(pageUrl, settings.dataDir).catch(error => error.message as string)
  if (problem) await store.log(problem)
}

// The port also makes sure that only one recorder runs. A second one must not reach the loop below: with other folders it would not know the game that is being recorded, and stop it.
try {
  await once(createPageServer({ store, storage, settings, allObjectives: () => current.allObjectives, status, stop: () => stopping.abort(), live: recorder.live, fetchIcon: (kind, id) => fetchIcon(client, store, kind, id) }).listen(settings.pagePort, '127.0.0.1'), 'listening')
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error
  console.log(`The recorder is already running: ${pageUrl}`)
  await showWindow()
  process.exit(0)
}
console.log(`Recorder runs. Open ${pageUrl}`)
void showWindow()
process.once('SIGINT', () => stopping.abort())

while (!stopping.signal.aborted) {
  const { phase: before } = recorder.status()
  await recorder.tick()
  const { phase } = recorder.status()
  // Match history runs beside this loop and never delays it.
  if (before === 'idle' && phase !== 'idle') void history.sync()
  if (before === 'finishing' && phase !== 'finishing') void history.syncAfterGame()
  await sleep(phase === 'idle' ? 5000 : 1000, undefined, { signal: stopping.signal }).catch(() => undefined)
}
await recorder.stop()
process.exit(0)
