// Render app/logo.svg to build/icon.png (512) and build/icon-256.png with Electron's own renderer: `electron tools/render-icon.cjs`
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '..')
app.whenReady().then(async () => {
  fs.mkdirSync(path.join(root, 'build'), { recursive: true })
  // `--foreground` renders the Android adaptive-icon foreground (tools/logo-foreground.svg) to build/icon-foreground.png
  const fg = process.argv.includes('--foreground')
  const svg = fs.readFileSync(fg ? path.join(root, 'tools', 'logo-foreground.svg') : path.join(root, 'app', 'logo.svg'), 'utf8')
  for (const size of [512]) { // smaller sizes: downscale build/icon.png (ffmpeg) for the .ico
    const win = new BrowserWindow({ width: size, height: size, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } })
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<html><body style="margin:0;background:transparent"><img style="display:block;width:${size}px;height:${size}px" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"></body></html>`))
    await new Promise(r => setTimeout(r, 400))
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size })
    fs.writeFileSync(path.join(root, 'build', fg ? 'icon-foreground.png' : 'icon.png'), img.resize({ width: size, height: size }).toPNG())
    win.destroy()
  }
  app.quit()
})
