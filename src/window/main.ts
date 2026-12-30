import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, Menu, screen } from 'electron'
import { isOwnAddress, toPlace } from '../calc/window.ts'

// The window of the app. Electron runs this file, see src/io/window.ts. The recorder is another program and stays when this one ends.

/** Electron ends at once when something follows a web address on the command line, so everything has a name. */
const readArgument = (name: string): string => process.argv.find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? ''
const pageUrl = readArgument('page')
app.setPath('userData', readArgument('profile'))
const placeFile = join(app.getPath('userData'), 'place.json')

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

// Not awaited: Electron becomes ready only after this file has ended.
if (app.requestSingleInstanceLock()) {
  // The default menu would close the window with Ctrl+W.
  Menu.setApplicationMenu(null)
  app.whenReady().then(openWindow)
  app.on('window-all-closed', () => app.quit())
} else {
  app.quit()
}
