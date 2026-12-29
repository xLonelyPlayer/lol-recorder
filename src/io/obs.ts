import { execFile, spawn } from 'node:child_process'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import { obsFiles, obsLogin, obsName } from '../calc/obs-setup.ts'
import type { Settings } from '../data/defaults.ts'

export type ObsStatus = { readonly state: 'down' | 'ready' | 'recording'; readonly videoMs: number }

export type Obs = {
  start(): Promise<void>
  stop(): Promise<void>
  /** Never throws: any problem means "down". */
  status(): Promise<ObsStatus>
  startPart(folder: string, part: number): Promise<void>
  finishPart(): Promise<void>
  /** Picture of the game as OBS sees it. */
  picture(size: { readonly width: number; readonly height: number }, format: 'bmp' | 'jpg'): Promise<Uint8Array>
}

type Answer = Readonly<Record<string, any>>
type Connection = { call(type: string, data?: object): Promise<Answer>; close(): void; isOpen(): boolean }

const run = promisify(execFile)
const answerMs = 5000
const gameScene = 'game'
const gameWindow = 'League of Legends (TM) Client:RiotWindowClass:League of Legends.exe'
/** Values from the OBS source: match windows by program name, capture with Windows Graphics Capture. */
const byProgram = 2
const windowsGraphicsCapture = 2

/** Waits until the check gives true. Throws when that takes too long. */
const waitUntil = async (what: string, check: () => Promise<boolean>, limitMs: number, pauseMs = 100): Promise<void> => {
  const deadline = Date.now() + limitMs
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`OBS: ${what} took longer than ${limitMs} ms`)
    await sleep(pauseMs)
  }
}

const connect = (port: number, password: string): Promise<Connection> => new Promise((resolve, reject) => {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`)
  const waiting = new Map<string, { resolve(answer: Answer): void; reject(error: Error): void }>()
  let lastId = 0

  const fail = (message: string) => {
    clearTimeout(loginTimer)
    const error = new Error(`OBS: ${message}`)
    reject(error)
    waiting.forEach(request => request.reject(error))
    waiting.clear()
  }
  const loginTimer = setTimeout(() => { fail('login timed out'); socket.close() }, answerMs)

  const call = (requestType: string, requestData: object = {}) => new Promise<Answer>((resolveCall, rejectCall) => {
    if (socket.readyState !== WebSocket.OPEN) return rejectCall(new Error('OBS: not connected'))
    const requestId = String(++lastId)
    // An OBS that stops answering must not block the main loop. Closing the socket makes the next status "down".
    const timer = setTimeout(() => { fail(`${requestType} timed out`); socket.close() }, answerMs)
    waiting.set(requestId, {
      resolve: answer => { clearTimeout(timer); resolveCall(answer) },
      reject: error => { clearTimeout(timer); rejectCall(error) },
    })
    socket.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }))
  })

  socket.onerror = () => fail('no connection')
  socket.onclose = event => fail(`connection closed (${event.code})`)
  socket.onmessage = event => {
    const { op, d } = JSON.parse(String(event.data))
    if (op === 0) {
      const authentication = d.authentication && obsLogin(password, d.authentication.salt, d.authentication.challenge)
      socket.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: 0, authentication } }))
    } else if (op === 2) {
      clearTimeout(loginTimer)
      resolve({ call, close: () => socket.close(), isOpen: () => socket.readyState === WebSocket.OPEN })
    } else if (op === 7) {
      const request = waiting.get(d.requestId)
      waiting.delete(d.requestId)
      if (d.requestStatus.result) request?.resolve(d.responseData ?? {})
      else request?.reject(new Error(`OBS: ${d.requestType} failed (${d.requestStatus.code}) ${d.requestStatus.comment ?? ''}`))
    }
  }
})

/** OBS answers a moment before its scenes are loaded. Until then it refuses requests with this code. */
const notReady = '(207)'

const createMissingScenes = async ({ call }: Connection): Promise<void> => {
  const scenes: readonly any[] = (await call('GetSceneList'))['scenes']
  const inputs: readonly any[] = (await call('GetInputList'))['inputs']
  const hasInput = (name: string) => inputs.some(input => input.inputName === name)

  if (!scenes.some(scene => scene.sceneName === gameScene)) await call('CreateScene', { sceneName: gameScene })
  if (!hasInput('game-window')) await call('CreateInput', {
    sceneName: gameScene, inputName: 'game-window', inputKind: 'window_capture',
    inputSettings: { window: gameWindow, priority: byProgram, method: windowsGraphicsCapture, client_area: true, cursor: true },
  })
  if (!hasInput('game-audio')) await call('CreateInput', {
    sceneName: gameScene, inputName: 'game-audio', inputKind: 'wasapi_process_output_capture',
    inputSettings: { window: gameWindow, priority: byProgram },
  })
  await call('SetCurrentProgramScene', { sceneName: gameScene })
}

export const createObs = (settings: Settings, limits = { startMs: 20000, closeMs: 5000 }): Obs => {
  const programFolder = join(settings.obsDir, 'bin', '64bit')
  const programPath = join(programFolder, 'obs64.exe')
  const configFolder = join(settings.obsDir, 'config', 'obs-studio')
  let connection: Connection | null = null

  const connected = async (): Promise<Connection> => {
    if (!connection?.isOpen()) connection = await connect(settings.obsPort, settings.obsPassword)
    return connection
  }
  const recordStatus = async (): Promise<Answer> => (await connected()).call('GetRecordStatus')

  /** Process IDs of this portable OBS only. Another OBS on this PC is left alone. */
  const ownProcessIds = async (): Promise<readonly number[]> => {
    const script = "Get-CimInstance Win32_Process -Filter \"Name='obs64.exe'\" | Where-Object ExecutablePath -eq $env:OBS_PATH | ForEach-Object ProcessId"
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-Command', script], { env: { ...process.env, OBS_PATH: programPath }, windowsHide: true })
    return stdout.split(/\s+/).filter(Boolean).map(Number)
  }

  /** Asks OBS to close. An OBS that hangs is ended, which keeps its video up to that moment. */
  const closeProcesses = async (): Promise<void> => {
    const ids = await ownProcessIds()
    await Promise.all(ids.map(async id => {
      await run('taskkill', ['/PID', String(id)], { windowsHide: true }).catch(() => undefined)
      await waitUntil('close', async () => !(await ownProcessIds()).includes(id), limits.closeMs, 500).catch(() => process.kill(id))
    }))
  }

  /** After a crash, some OBS builds ask how to start and wait for a click. They decide it from these files. */
  const removeCrashMarkers = async (): Promise<void> => {
    const folder = join(configFolder, '.sentinel')
    const files = await readdir(folder).catch(() => [])
    await Promise.all(files.filter(file => file.startsWith('run_')).map(file => rm(join(folder, file))))
  }

  const writeSettings = async (): Promise<void> => {
    await Promise.all(Object.entries(obsFiles(settings)).map(async ([path, content]) => {
      const file = join(configFolder, path)
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, content)
    }))
  }

  /** Detached, so OBS keeps recording when this app crashes. */
  const launch = (): Promise<void> => new Promise((resolve, reject) => {
    const child = spawn(programPath, [
      '--portable', '--multi', '--minimize-to-tray', '--disable-updater', '--disable-missing-files-check', '--profile', obsName, '--collection', obsName,
    ], { cwd: programFolder, detached: true, stdio: 'ignore' })
    child.once('error', reject)
    child.once('spawn', () => { child.unref(); resolve() })
  })

  return {
    start: async () => {
      const isRunning = await connected().then(() => true, () => false)
      if (!isRunning) {
        // An OBS that hangs would keep the port, so no new one could ever answer.
        await closeProcesses()
        await removeCrashMarkers()
        await writeSettings()
        await launch()
        await waitUntil('start', () => connected().then(() => true, () => false), limits.startMs, 500)
      }
      const open = await connected()
      await waitUntil('loading of scenes', () => open.call('GetSceneList').then(() => true, error => {
        if (error.message.includes(notReady)) return false
        throw error
      }), limits.startMs)
      await createMissingScenes(open)
    },

    stop: async () => {
      connection?.close()
      connection = null
      await closeProcesses()
    },

    status: async () => {
      try {
        const answer = await recordStatus()
        return { state: answer['outputActive'] ? 'recording' : 'ready', videoMs: answer['outputDuration'] }
      } catch {
        return { state: 'down', videoMs: 0 }
      }
    },

    startPart: async (folder, part) => {
      const { call } = await connected()
      await call('SetRecordDirectory', { recordDirectory: folder })
      await call('SetProfileParameter', { parameterCategory: 'Output', parameterName: 'FilenameFormatting', parameterValue: `video-${part}` })
      await call('StartRecord')
      await waitUntil('start of recording', async () => (await recordStatus())['outputActive'], 5000)
    },

    finishPart: async () => {
      await (await connected()).call('StopRecord')
      await waitUntil('end of recording', async () => !(await recordStatus())['outputActive'], 15000)
    },

    picture: async ({ width, height }, format) => {
      const { imageData } = await (await connected()).call('GetSourceScreenshot', { sourceName: gameScene, imageFormat: format, imageWidth: width, imageHeight: height })
      return Buffer.from(String(imageData).split(',')[1] ?? '', 'base64')
    },
  }
}
