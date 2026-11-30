const { contextBridge, ipcRenderer, webUtils } = require('electron')

const call = ch => (...a) => ipcRenderer.invoke(ch, ...a)
const listen = ch => fn => { const h = (_, m) => fn(m); ipcRenderer.on(ch, h); return () => ipcRenderer.off(ch, h) }

contextBridge.exposeInMainWorld('kuro', {
  sources: { list: call('sources:list'), open: call('sources:open'), search: call('sources:search') },
  torrent: { add: call('torrent:add'), url: call('torrent:url'), pick: call('torrent:pick'), stats: call('torrent:stats'), stop: call('torrent:stop'), file: call('torrent:file') },
  themes: { list: call('themes:list'), open: call('themes:open') },
  presence: { update: call('presence:update'), setEnabled: call('presence:enabled') },
  local: { open: call('local:open'), url: call('local:url'), pathFor: f => webUtils.getPathForFile(f) },
  onSubs: listen('subs')
})
