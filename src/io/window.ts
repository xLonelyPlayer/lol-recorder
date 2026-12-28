import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** Edge is part of Windows, so the app needs no browser engine of its own. */
const findEdge = (): string | undefined =>
  [process.env['ProgramFiles(x86)'], process.env['ProgramFiles']]
    .map(folder => join(folder ?? '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
    .find(path => existsSync(path))

/**
 * Shows the page in a window of its own, without tabs and address bar.
 * The own profile folder keeps it apart from the user's Edge: no extensions, no history, its own size and position.
 */
export const openWindow = (url: string, profileFolder: string): Promise<void> => new Promise((resolve, reject) => {
  const edge = findEdge()
  if (!edge) return reject(new Error(`Microsoft Edge was not found. Open ${url} in a browser.`))
  const child = spawn(edge, [`--app=${url}`, `--user-data-dir=${profileFolder}`, '--window-size=1360,900', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions'],
    { detached: true, stdio: 'ignore' })
  child.once('error', reject)
  child.once('spawn', () => { child.unref(); resolve() })
})
