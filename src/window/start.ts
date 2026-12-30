import { spawn } from 'node:child_process'
import { mkdirSync, openSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, dialog } from 'electron'
import { toReason } from '../calc/window.ts'

/** A recorder that cannot start ends within this time. */
const watchMs = 5000

/** Starts the recorder of a release with the Node inside this exe, and ends. The recorder is another program and stays. */
export const startRecorder = (): void => {
  const settingsDir = join(process.env.LOCALAPPDATA ?? app.getPath('appData'), 'LoL recorder')
  mkdirSync(settingsDir, { recursive: true })
  // Electron fills this folder although no window opens here. That of the window is in use by then.
  app.setPath('userData', join(app.getPath('temp'), 'LoL recorder start'))
  // Without a console, this file is the only place that shows why the recorder ended.
  const outputFile = join(settingsDir, 'output.txt')
  const output = openSync(outputFile, 'a')
  const recorder = spawn(process.execPath, [
    join(import.meta.dirname, '..', 'main.ts'), '--window', `--settings=${settingsDir}`, `--videos=${join(app.getPath('videos'), 'LoL recorder')}`,
  ], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, detached: true, stdio: ['ignore', output, output] })

  const fail = (reason: string): void => {
    dialog.showErrorBox('LoL recorder could not start', `${reason}\n\n${outputFile}`)
    app.quit()
  }
  recorder.once('error', error => fail(error.message))
  recorder.once('exit', code => code ? fail(toReason(readFileSync(outputFile, 'utf8'))) : app.quit())
  setTimeout(() => app.quit(), watchMs)
}
