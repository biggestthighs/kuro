import { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, session } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createEngine, pickFile } from './server.js'
import { listThemes as readThemes, createSources } from './shared.js'
import { createDiscordPresence } from './discord-presence.js'

if (process.env.KURO_PROFILE) app.setPath('userData', process.env.KURO_PROFILE) // dev: run a second instance (party tests)
const here = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.join(here, 'app')
const themesDir = path.join(app.getPath('userData'), 'themes')
fs.mkdirSync(path.join(themesDir, 'assets'), { recursive: true })
const listThemes = () => readThemes(path.join(appDir, 'themes'), themesDir)
// bundled sources (sources/ in the repo) are copied into the user's folder on first run
const sources = createSources(path.join(app.getPath('userData'), 'sources'), path.join(here, 'sources'))
const sourcesDir = sources.dir

protocol.registerSchemesAsPrivileged([{ scheme: 'kuro', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])

let win
const presence = createDiscordPresence()
const engine = createEngine({
  downloadDir: path.join(os.tmpdir(), 'kuro'),
  onSubs: msg => win?.webContents.send('subs', msg)
})

// ---- IPC ----
ipcMain.handle('themes:list', () => listThemes())
ipcMain.handle('presence:update', (event, activity) => {
  if (event.sender === win?.webContents && event.senderFrame === event.sender.mainFrame) presence.update(activity)
})
ipcMain.handle('presence:enabled', (event, enabled) => {
  if (event.sender === win?.webContents && event.senderFrame === event.sender.mainFrame) presence.setEnabled(enabled)
})
ipcMain.handle('themes:open', () => shell.openPath(themesDir))
ipcMain.handle('sources:list', () => sources.list())
ipcMain.handle('sources:open', () => shell.openPath(sourcesDir))
ipcMain.handle('sources:search', (_, q) => sources.search(q))
ipcMain.handle('torrent:add', (_, link) => engine.add(String(link)))
ipcMain.handle('torrent:url', (_, hash, index) => engine.streamUrl(String(hash), Number(index)))
ipcMain.handle('torrent:pick', (_, files, ep) => pickFile(files, ep)?.index ?? null)
ipcMain.handle('torrent:stats', (_, hash) => engine.stats(hash))
ipcMain.handle('torrent:stop', () => engine.stop())
ipcMain.handle('local:open', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mkv', 'mp4', 'webm', 'm4v', 'mov'] }] })
  if (r.canceled || !r.filePaths[0]) return null
  return { name: path.basename(r.filePaths[0]), url: await engine.localUrl(r.filePaths[0]) }
})
ipcMain.handle('local:url', (_, p) => engine.localUrl(String(p)))
ipcMain.handle('torrent:file', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Torrent', extensions: ['torrent'] }] })
  if (r.canceled || !r.filePaths[0]) return null
  return engine.add(fs.readFileSync(r.filePaths[0]))
})

function createWindow () {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#000000',
    icon: path.join(appDir, 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#a3a3a3', height: 44 },
    show: false,
    webPreferences: { preload: path.join(here, 'preload.cjs'), sandbox: true, contextIsolation: true }
  })
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.loadURL('kuro://app/index.html')

  // dev hook: KURO_SHOT=<png path> saves a screenshot once the page settles, then quits
  if (process.env.KURO_SHOT) {
    win.webContents.on('console-message', (e, ...a) => console.log('[r]', e.message ?? a[1]))
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (process.env.KURO_EVAL) console.log('[eval]', JSON.stringify(await win.webContents.executeJavaScript(process.env.KURO_EVAL).catch(e => String(e))))
      setTimeout(async () => {
        fs.writeFileSync(process.env.KURO_SHOT, (await win.webContents.capturePage()).toPNG())
        app.quit()
      }, Number(process.env.KURO_WAIT || 2500))
    }, 2500))
  }
}

app.whenReady().then(async () => {
  protocol.handle('kuro', req => {
    const rel = decodeURIComponent(new URL(req.url).pathname)
    const file = path.normalize(path.join(appDir, rel))
    if (!file.startsWith(appDir)) return new Response('', { status: 403 })
    // Theme art: character images aren't redistributed with Kuro. Missing ones come from the user's own
    // %APPDATA%\kuro\themes\assets, else they fall back to the Kuro cat logo.
    if (rel.startsWith('/themes/assets/') && !fs.existsSync(file)) {
      const own = path.normalize(path.join(themesDir, 'assets', path.basename(rel)))
      if (own.startsWith(path.join(themesDir, 'assets')) && fs.existsSync(own)) return net.fetch(pathToFileURL(own).href)
      return net.fetch(pathToFileURL(path.join(appDir, 'logo.svg')).href)
    }
    return net.fetch(pathToFileURL(file).href)
  })
  // microphone only (voice chat), never camera/screen
  session.defaultSession.setPermissionRequestHandler((_, perm, cb, details) => cb(
    ['fullscreen', 'local-fonts', 'clipboard-sanitized-write'].includes(perm) ||
    (perm === 'media' && details.mediaTypes?.length > 0 && details.mediaTypes.every(t => t === 'audio'))
  ))
  await sources.list()
  createWindow()
})

app.on('window-all-closed', async () => {
  presence.close()
  await engine.stop()
  await engine.close()
  app.quit()
})
