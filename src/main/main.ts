import { app, BrowserWindow, ipcMain, Menu, nativeTheme, session, shell } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { inbox } from './service'
import { sampleInbox } from './sample'
import * as mail from './mail'
import type { Bridge } from '../shared'

const demo = process.argv.includes('--sample')
if (demo) app.setPath('userData', join(app.getPath('appData'), 'Inbox Zero Samples'))
const entry = pathToFileURL(join(__dirname, 'index.html')).href
function createWindow() {
  const window = new BrowserWindow({
    title: 'Inbox Zero',
    width: 1320,
    height: 850,
    minWidth: 980,
    minHeight: 640,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1c21' : '#fcfbf8',
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (e) => e.preventDefault())
  window.once('ready-to-show', () => window.show())
  void window.loadURL(entry)
}

app.whenReady().then(() => {
  // Keep ⌘R with the inbox. Reloading the renderer would discard pending undo timers.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
    ]),
  )
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false))
  const bridge: Bridge = {
    ...inbox(demo ? sampleInbox() : mail, demo),
    settings: () =>
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Automation'),
  }
  for (const [name, fn] of Object.entries(bridge)) {
    ipcMain.handle(name, (event, ...args: unknown[]) => {
      if (event.senderFrame?.url !== entry || event.senderFrame !== event.sender.mainFrame)
        throw new Error('Unexpected sender.')
      return Reflect.apply(fn, undefined, args)
    })
  }
  createWindow()
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow()
  })
})
app.on('window-all-closed', () => app.quit())
