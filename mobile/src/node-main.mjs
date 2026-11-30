// Kuro's backend on Android (runs in nodejs-mobile). Same engine + sources as desktop, reached over the
// Capacitor bridge instead of Electron IPC. Messages: 'rpc' [id, method, args] -> 'rpc' [id, error, result].
import './polyfill.mjs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { createEngine, pickFile } from '../../server.js'
import { createSources, installBundled } from '../../shared.js'
import bundledSources from './bundled-sources.gen.mjs'

const req = createRequire(import.meta.url) // `bridge` is built into nodejs-mobile (CommonJS)
const { channel, getDataPath } = req('bridge')
const data = getDataPath()

const engine = createEngine({
  downloadDir: path.join(data, 'downloads'),
  onSubs: msg => {
    // fonts are binary; the bridge speaks JSON
    if (msg.type === 'font') msg = { ...msg, data: Buffer.from(msg.data).toString('base64') }
    channel.send('subs', msg)
  }
})
// Bundled sources are installed on startup while preserving user edits.
const sourcesDir = path.join(data, 'sources')
installBundled(sourcesDir, bundledSources)
const sources = createSources(sourcesDir)

const methods = {
  ping: () => 'pong',
  'sources.list': () => sources.list(),
  'sources.search': q => q?.isAdult === false ? sources.search(q) : [],
  'torrent.add': link => engine.add(String(link)),
  'torrent.addData': b64 => engine.add(Buffer.from(String(b64), 'base64')),
  'torrent.url': (hash, index) => engine.streamUrl(String(hash), Number(index)),
  'torrent.pick': (files, ep) => pickFile(files, ep)?.index ?? null,
  'torrent.stats': hash => engine.stats(hash),
  'torrent.stop': () => engine.stop()
}

channel.on('rpc', async (id, method, args) => {
  try {
    if (!methods[method]) throw new Error('unknown method ' + method)
    channel.send('rpc', id, null, (await methods[method](...(Array.isArray(args) ? args : []))) ?? null)
  } catch (e) {
    channel.send('rpc', id, e?.message || String(e), null)
  }
})
sources.list()
