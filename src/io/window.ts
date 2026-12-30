import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const projectDir = join(import.meta.dirname, '..', '..')
/** In a release the recorder runs inside Electron already, and the same exe shows the window. */
const electron = process.versions.electron ? process.execPath : join(projectDir, 'node_modules', 'electron', 'dist', 'electron.exe')

/** Starts a program that stays when the recorder ends. The variable makes Electron run as Node, which is right for the recorder of a release but not for its window. */
const start = (program: string, args: readonly string[]): Promise<void> => new Promise((resolve, reject) => {
  const child = spawn(program, args, { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } })
  child.once('error', reject)
  child.once('spawn', () => { child.unref(); resolve() })
})

/** Edge is part of Windows, so it is there when Electron is not. */
const findEdge = (): string | undefined =>
  [process.env['ProgramFiles(x86)'], process.env['ProgramFiles']]
    .map(folder => join(folder ?? '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
    .find(path => existsSync(path))

/** Edge without tabs and address bar. The own profile folder keeps it apart from the user's Edge: no extensions, no history, its own size and position. */
const openEdge = (url: string, profileFolder: string): Promise<void> => {
  const edge = findEdge()
  if (!edge) throw new Error(`Microsoft Edge was not found. Open ${url} in a browser.`)
  return start(edge, [`--app=${url}`, `--user-data-dir=${profileFolder}`, '--window-size=1360,900', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions'])
}

/** Shows the page in a window of its own, or brings that window to the front. When Electron cannot start, Edge shows it and the reason is returned. */
export const openWindow = async (url: string, dataDir: string): Promise<string | null> => {
  try {
    if (!existsSync(electron)) throw new Error('it is not installed, run "npm install"')
    // Electron takes no relative folder, and the data folder in config.json can be one.
    await start(electron, [projectDir, `--page=${url}`, `--profile=${resolve(dataDir, 'app-window')}`])
    return null
  } catch (error) {
    await openEdge(url, join(dataDir, 'window'))
    return `Electron did not start, so Edge shows the window: ${error instanceof Error ? error.message : error}`
  }
}
