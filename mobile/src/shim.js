// Android stand-in for Electron's preload: provides the same `window.kuro` API, backed by the Node process
// (capacitor-nodejs) plus a few Android niceties (file pickers, landscape fullscreen, back button).
import { NodeJS } from 'capacitor-nodejs'
import { App } from '@capacitor/app'
import { ScreenOrientation } from '@capacitor/screen-orientation'
import { StatusBar } from '@capacitor/status-bar'

document.documentElement.classList.add('mobile')

let seq = 0
const pending = new Map()
const subsListeners = new Set()

NodeJS.addListener('rpc', ({ args: [id, err, res] }) => {
  const p = pending.get(id)
  if (!p) return
  pending.delete(id)
  err ? p.reject(new Error(err)) : p.resolve(res)
})
NodeJS.addListener('subs', ({ args: [m] }) => {
  if (m?.type === 'font' && typeof m.data === 'string') m.data = Uint8Array.from(atob(m.data), c => c.charCodeAt(0))
  subsListeners.forEach(fn => fn(m))
})

const send = (method, args) => new Promise((resolve, reject) => {
  const id = ++seq
  pending.set(id, { resolve, reject })
  NodeJS.send({ eventName: 'rpc', args: [id, method, args] })
})
// Node starts alongside the WebView; ping until its listener answers
const ready = (async () => {
  await NodeJS.whenReady()
  for (;;) {
    const ok = await Promise.race([send('ping', []).then(() => true, () => true), new Promise(r => setTimeout(() => r(false), 700))])
    if (ok) return
  }
})()
const call = method => async (...args) => { await ready; return send(method, args) }

function pickFile (accept) {
  return new Promise(resolve => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept })
    input.onchange = () => resolve(input.files[0] || null)
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })
}
const toBase64 = async file => {
  const bytes = new Uint8Array(await file.arrayBuffer()); let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

let themes
window.kuro = {
  mobile: true,
  sources: { list: call('sources.list'), search: call('sources.search'), open: async () => {} },
  torrent: {
    add: call('torrent.add'),
    url: call('torrent.url'),
    pick: call('torrent.pick'),
    stats: call('torrent.stats'),
    stop: call('torrent.stop'),
    async file () {
      const f = await pickFile('.torrent,application/x-bittorrent')
      return f ? call('torrent.addData')(await toBase64(f)) : null
    }
  },
  local: {
    // a picked file plays straight from a blob URL (no subtitle extraction for local files on Android)
    async open () {
      const f = await pickFile('video/*,.mkv')
      return f ? { name: f.name, url: URL.createObjectURL(f) } : null
    },
    url: async () => null,
    pathFor: () => null
  },
  themes: {
    list: async () => (themes ??= await (await fetch('themes.json')).json()),
    open: async () => {}
  },
  onSubs: fn => { subsListeners.add(fn); return () => subsListeners.delete(fn) },
  // player fullscreen on a phone: landscape + hide the status bar
  async fullscreen (on) {
    document.documentElement.classList.toggle('fs', on)
    try {
      if (on) { await ScreenOrientation.lock({ orientation: 'landscape' }); await StatusBar.hide() } else { await ScreenOrientation.unlock(); await StatusBar.show() }
    } catch {}
    try { if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen(); else if (!on && document.fullscreenElement) await document.exitFullscreen() } catch {}
    document.dispatchEvent(new Event('fullscreenchange'))
  }
}

// Android back button: close whatever is on top, then go back, then leave the app
App.addListener('backButton', () => {
  const visible = sel => { const el = document.querySelector(sel); return el && !el.hidden }
  const esc = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  if (visible('#modal')) { document.querySelector('#modal').hidden = true; return }
  if (visible('#dock')) { document.querySelector('#dock').hidden = true; return }
  if (visible('#player')) return esc()
  if (location.hash && !/^#\/?(home)?$/.test(location.hash)) return history.back()
  App.minimizeApp()
})
