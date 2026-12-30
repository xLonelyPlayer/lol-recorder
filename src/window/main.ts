import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, Menu, screen } from 'electron'
import { isOwnAddress, readArgument, toPlace } from '../calc/window.ts'
import { startRecorder } from './start.ts'

// The window of the app. Electron runs this file, see src/io/window.ts. The recorder is another program and stays when this one ends.

const pageUrl = readArgument(process.argv, 'page')
const profileDir = readArgument(process.argv, 'profile')
const placeFile = join(profileDir, 'place.json')

const readPlace = (): unknown => {
  try {
    return JSON.parse(readFileSync(placeFile, 'utf8'))
  } catch {
    return null
  }
}

const openWindow = (): void => {
  const { isMaximized, ...bounds } = toPlace(readPlace(), screen.getAllDisplays().map(display => display.workArea))
  const window = new BrowserWindow({
    ...bounds, minWidth: 480, minHeight: 400, show: false, backgroundColor: '#16262c', icon: join(import.meta.dirname, '..', '..', 'web', 'icon.ico'),
    // The page draws the title bar, with room for the buttons of Windows. Colors and height are those of #toolbar in web/style.css.
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#20363d', symbolColor: '#e8efec', height: 40 },
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  const page = window.webContents
  page.setWindowOpenHandler(() => ({ action: 'deny' }))
  page.on('will-navigate', event => { if (!isOwnAddress(event.url, pageUrl)) event.preventDefault() })
  // The video asks for the whole screen. The page needs nothing else.
  page.session.setPermissionRequestHandler((_page, permission, answer) => answer(permission === 'fullscreen'))
  window.once('ready-to-show', () => isMaximized ? window.maximize() : window.show())
  window.on('close', () => writeFileSync(placeFile, JSON.stringify({ ...window.getNormalBounds(), isMaximized: window.isMaximized() })))
  app.on('second-instance', () => {
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  void window.loadURL(pageUrl)
}

const showPage = (): void => {
  app.setPath('userData', profileDir)
  if (!app.requestSingleInstanceLock()) return app.quit()
  // The default menu would close the window with Ctrl+W.
  Menu.setApplicationMenu(null)
  // Not awaited: Electron becomes ready only after this file has ended.
  app.whenReady().then(openWindow)
  app.on('window-all-closed', () => app.quit())
}

// A double click on the exe of a release names no page. The recorder that it starts opens the window with one.
if (pageUrl) showPage()
else startRecorder()
