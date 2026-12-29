import { execFile, spawn } from 'node:child_process'
import { connect } from 'node:net'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import { videoName } from '../calc/record.ts'
import type { Settings } from '../data/defaults.ts'
import { completeVideo } from './complete.ts'
import type { Obs } from './obs.ts'

type Options = {
  readonly pipe?: string
  readonly windowClass?: string
  readonly limits?: { readonly answerMs: number; readonly startMs: number; readonly closeMs: number }
}

const run = promisify(execFile)
const programFolder = join(import.meta.dirname, '..', 'capture')

/** One line to the program and one line back. Both are words with a tab between them. */
const ask = (pipe: string, words: readonly (string | number)[], limitMs: number): Promise<readonly string[]> => new Promise((resolve, reject) => {
  const socket = connect(`\\\\.\\pipe\\${pipe}`, () => socket.write(`${words.join('\t')}\n`))
  let text = ''
  const fail = (message: string) => { clearTimeout(timer); socket.destroy(); reject(new Error(message)) }
  const timer = setTimeout(() => fail(`The recording program did not answer "${words[0]}" in ${limitMs} ms`), limitMs)
  socket.setEncoding('utf8')
    .on('data', part => {
      text += part
      if (!text.endsWith('\n')) return
      const answer = text.trimEnd().split('\t')
      if (answer[0] === 'error') return fail(answer[1] ?? 'The recording program failed')
      clearTimeout(timer)
      socket.destroy()
      resolve(answer)
    })
    .on('error', error => fail(`The recording program does not run (${error.message})`))
    .on('close', () => fail('The recording program closed the connection'))
})

/** Records with the program in src/capture instead of OBS. It keeps recording when this app crashes. */
export const createCapture = (
  { video }: Settings, log: (message: string) => Promise<void>,
  { pipe = 'lol-recorder-capture', windowClass = 'RiotWindowClass', limits = { answerMs: 5000, startMs: 20000, closeMs: 5000 } }: Options = {},
): Obs => {
  /** The program may crash, and then nobody else knows which file it was writing. */
  let openVideo: string | null = null

  const isUp = (): Promise<boolean> => ask(pipe, ['status'], limits.answerMs).then(() => true, () => false)

  /** Without a normal index the video still plays, it only opens slowly. */
  const complete = async (path: string): Promise<void> => {
    openVideo = null
    await completeVideo(path).catch(error => log(`Could not complete ${path}: ${error.message}`))
  }

  const ownProcessIds = async (): Promise<readonly number[]> => {
    const command = "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object CommandLine -like \"*start.ps1*-Pipe $env:CAPTURE_PIPE *\" | ForEach-Object ProcessId"
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-Command', command], { env: { ...process.env, CAPTURE_PIPE: pipe }, windowsHide: true })
    return stdout.split(/\s+/).filter(Boolean).map(Number)
  }

  /** Waits until the program has ended by itself. One that hangs is ended, which keeps its video up to the last whole piece. */
  const waitForEnd = async (): Promise<void> => {
    const deadline = Date.now() + limits.closeMs
    for (let ids = await ownProcessIds(); ids.length > 0; ids = await ownProcessIds()) {
      if (Date.now() >= deadline) await Promise.all(ids.map(id => run('taskkill', ['/F', '/PID', String(id)], { windowsHide: true }).catch(() => undefined)))
      await sleep(250)
    }
    if (openVideo) await complete(openVideo)
  }

  /**
   * The program has to keep recording when this app crashes. Windows ends direct children together with Node, and
   * PowerShell does not run detached because it needs a console. So a short-lived cmd starts it, inside its own hidden console.
   */
  const launch = async (): Promise<void> => {
    const child = spawn('cmd.exe', [
      '/c', 'start', '/b', 'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', 'start.ps1', '-Pipe', pipe, '-WindowClass', windowClass,
      '-Width', String(video.width), '-Height', String(video.height), '-Fps', String(video.fps), '-Quality', String(video.quality),
    ], { cwd: programFolder, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let problem = ''
    let hasEnded = false
    // The program inherits this output, so it closes when the program ends.
    child.stderr.setEncoding('utf8').on('data', text => { problem += text }).once('close', () => { hasEnded = true })
    child.once('error', error => { problem += error.message })
    const deadline = Date.now() + limits.startMs
    while (!(await isUp())) {
      if (hasEnded || Date.now() > deadline) throw new Error(`The recording program did not start. ${problem.trim().slice(0, 500)}`)
      await sleep(250)
    }
    child.stderr.destroy()
  }

  return {
    start: async () => {
      if (await isUp()) return
      // One that hangs would keep the pipe, so no new one could ever answer.
      await waitForEnd()
      await launch()
    },

    stop: async () => {
      await ask(pipe, ['quit'], limits.startMs).catch(() => undefined)
      await waitForEnd()
    },

    status: async () => {
      const [state, detail, problem] = await ask(pipe, ['status'], limits.answerMs).catch(() => ['down'])
      if (state === 'recording') return { state, videoMs: Number(detail) }
      if (state === 'failed') {
        await complete(detail!)
        await log(`The recording broke off: ${problem}`)
      }
      return { state: state === 'down' ? 'down' : 'ready', videoMs: 0 }
    },

    startPart: async (folder, part) => {
      const path = join(folder, videoName(part))
      await ask(pipe, ['start', path], limits.startMs)
      openVideo = path
    },

    finishPart: async () => {
      const [state, path, problem] = await ask(pipe, ['finish'], limits.startMs)
      await complete(path!)
      if (state === 'failed') throw new Error(`The recording broke off: ${problem}`)
    },

    picture: async ({ width, height }, format) => {
      const [, content] = await ask(pipe, ['picture', width, height, format], limits.answerMs)
      return Buffer.from(content ?? '', 'base64')
    },
  }
}
