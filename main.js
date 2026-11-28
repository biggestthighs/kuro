import { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, session } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createEngine, pickFile } from './server.js'

if (process.env.KURO_PROFILE) app.setPath('userData', process.env.KURO_PROFILE) // dev: run a second instance (party tests)
const here = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.join(here, 'app')
const sourcesDir = path.join(app.getPath('userData'), 'sources')
fs.mkdirSync(sourcesDir, { recursive: true })
if (!fs.existsSync(path.join(sourcesDir, 'package.json'))) fs.writeFileSync(path.join(sourcesDir, 'package.json'), '{ "type": "module" }\n')
const themesDir = path.join(app.getPath('userData'), 'themes')
fs.mkdirSync(path.join(themesDir, 'assets'), { recursive: true })

// Themes are plain CSS (no code). User themes also get remote url()/@import stripped so they can't phone home.
function listThemes () {
  const out = []
  for (const [dir, builtin] of [[path.join(appDir, 'themes'), true], [themesDir, false]]) {
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.css'))) {
      let css = fs.readFileSync(path.join(dir, f), 'utf8')
      if (!builtin) css = css.replace(/@import[^;]*;/gi, '').replace(/url\(\s*(['"]?)(?!data:)[^)]*\)/gi, 'none')
      const meta = k => (new RegExp(`@${k}\\s+([^\\n*]+)`).exec(css)?.[1] || '').trim()
      out.push({
        id: (builtin ? '' : 'user:') + f.slice(0, -4),
        name: meta('name') || f.slice(0, -4),
        description: meta('description'),
        colors: meta('colors').split(/\s+/).filter(c => /^#[0-9a-f]{3,8}$/i.test(c)).slice(0, 4),
        order: Number(meta('order')) || 99,
        effect: meta('effect'),
        logo: /^(themes\/assets\/[\w.-]+|logo\.svg)$/.test(meta('logo')) ? meta('logo') : '',
        css
      })
    }
  }
  return out.sort((a, b) => a.order - b.order)
}

protocol.registerSchemesAsPrivileged([{ scheme: 'kuro', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])

let win
const engine = createEngine({
  downloadDir: path.join(os.tmpdir(), 'kuro'),
  onSubs: msg => win?.webContents.send('subs', msg)
})

// ---- source plugins: user-installed ESM files in <userData>/sources ----
let sources = []
async function loadSources () {
  const files = fs.readdirSync(sourcesDir).filter(f => /\.m?js$/.test(f))
  sources = []
  for (const f of files) {
    try {
      const url = pathToFileURL(path.join(sourcesDir, f)).href + '?v=' + Date.now() // bust import cache on reload
      const mod = (await import(url)).default
      if (typeof mod?.search !== 'function') throw new Error('missing search()')
      sources.push({ file: f, name: String(mod.name || f), search: mod.search })
    } catch (e) {
      sources.push({ file: f, name: f, error: e.message })
    }
  }
  return sources.map(({ file, name, error }) => ({ file, name, error }))
}

async function searchSources (query) {
  const results = await Promise.all(sources.filter(s => s.search).map(async s => {
    try {
      const list = await Promise.race([s.search(query), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000))])
      return (Array.isArray(list) ? list : []).filter(r => r && typeof r.link === 'string').map(r => ({
        title: String(r.title || r.link).slice(0, 300),
        link: r.link,
        seeders: Number(r.seeders) || 0,
        leechers: Number(r.leechers) || 0,
        size: Number(r.size) || 0,
        date: r.date ? String(r.date) : '',
        source: s.name
      }))
    } catch (e) {
      console.warn(`[source ${s.name}]`, e.message)
      return []
    }
  }))
  return results.flat().sort((a, b) => b.seeders - a.seeders)
}

// ---- IPC ----
ipcMain.handle('themes:list', () => listThemes())
ipcMain.handle('themes:open', () => shell.openPath(themesDir))
ipcMain.handle('sources:list', () => loadSources())
ipcMain.handle('sources:open', () => shell.openPath(sourcesDir))
ipcMain.handle('sources:search', (_, q) => searchSources(q))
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
  await loadSources()
  createWindow()
})

app.on('window-all-closed', async () => {
  await engine.stop()
  await engine.close()
  app.quit()
})
