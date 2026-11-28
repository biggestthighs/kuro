// Torrent + local file streaming over a loopback HTTP server, with mkv subtitle extraction on the fly.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { pipeline } from 'node:stream'
import WebTorrent from 'webtorrent'
import { SubtitleStream } from 'matroska-subtitles'

export const VIDEO_EXT = /\.(mkv|mp4|webm|m4v|mov)$/i
const MIME = { mkv: 'video/webm', webm: 'video/webm', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4' }

// Parse "bytes=a-b" against a file size. Returns null (whole file), {start,end}, or false (unsatisfiable).
export function parseRange (header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '')
  if (!m) return null
  let start, end
  if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1 } // suffix range
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1) }
  return start > end || start >= size ? false : { start, end }
}

// Pick the file for an episode from a (batch) torrent: last standalone number in the name, ignoring tags/resolutions.
export function episodeOf (name) {
  const clean = name.replace(/\.[^.]+$/, '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
  const se = /S\d{1,2}E(\d{1,4})/i.exec(clean)
  if (se) return Number(se[1])
  const nums = [...clean.matchAll(/(?:^|[^a-z0-9])(?:e|ep|episode|#)?\s?(\d{1,4})(?:v\d)?(?=[^a-z0-9]|$)/gi)]
    .map(m => Number(m[1])).filter(n => ![480, 540, 576, 720, 1080, 1440, 2160, 264, 265].includes(n))
  return nums.length ? nums[nums.length - 1] : null
}

export function pickFile (files, episode) {
  const videos = files.filter(f => VIDEO_EXT.test(f.name))
  if (!videos.length) return null
  if (episode != null && videos.length > 1) {
    const hit = videos.find(f => episodeOf(f.name) === episode)
    if (hit) return hit
    return null // ambiguous batch: let the user choose
  }
  return videos.reduce((a, b) => (b.length > a.length ? b : a))
}

export function createEngine ({ downloadDir, onSubs = () => {} }) {
  const client = new WebTorrent()
  const token = crypto.randomBytes(16).toString('hex')
  const subState = new Map() // stream key -> { last parser, seen lines per track }
  let current = null // infoHash of the torrent being watched

  function subtitleTap (key, start) {
    let st = subState.get(key)
    if (!st) subState.set(key, st = { base: null, seen: new Map() })
    const s = new SubtitleStream()
    if (start > 0) {
      if (!st.base) return null // nothing known about tracks yet
      // shortcut: copy parser metadata instead of SubtitleStream(prev), which end()s the old stream mid-pipe
      Object.assign(s, { subtitleTracks: st.base.subtitleTracks, timecodeScale: st.base.timecodeScale, unstable: true })
    } else {
      st.base = s
      s.once('tracks', tracks => onSubs({ key, type: 'tracks', tracks }))
    }
    s.on('subtitle', (sub, track) => {
      let seen = st.seen.get(track)
      if (!seen) st.seen.set(track, seen = new Set())
      const id = sub.time + '|' + sub.text
      if (seen.has(id)) return // seeks re-read the same blocks
      seen.add(id)
      onSubs({ key, type: 'sub', track, readOrder: seen.size, sub })
    })
    s.on('file', f => { if (/font|ttf|otf/i.test(f.mimetype + f.filename)) onSubs({ key, type: 'font', name: f.filename, data: f.data }) })
    return s
  }

  function send (req, res, { size, name, open, key }) {
    const range = parseRange(req.headers.range, size)
    if (range === false) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end() }
    const { start, end } = range || { start: 0, end: size - 1 }
    res.writeHead(range ? 206 : 200, {
      'Content-Type': MIME[name.split('.').pop().toLowerCase()] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` })
    })
    if (req.method === 'HEAD') return res.end()
    const src = open({ start, end })
    const tap = /\.mkv$/i.test(name) && subtitleTap(key, start)
    const done = () => {}
    tap ? pipeline(src, tap, res, done) : pipeline(src, res, done)
  }

  const server = http.createServer(async (req, res) => {
    const [, tok, kind, a, b] = decodeURIComponent(req.url.split('?')[0]).split('/')
    if (tok !== token) { res.writeHead(403); return res.end() } // only our own window knows the token
    try {
      if (kind === 't') {
        const torrent = await client.get(a)
        const file = torrent?.files[Number(b)]
        if (!file) { res.writeHead(404); return res.end() }
        return send(req, res, { size: file.length, name: file.name, key: `t/${a}/${b}`, open: o => file.createReadStream(o) })
      }
      if (kind === 'l') {
        const p = path.resolve(Buffer.from(a, 'base64url').toString())
        if (!VIDEO_EXT.test(p)) { res.writeHead(403); return res.end() }
        const { size } = await fs.promises.stat(p)
        return send(req, res, { size, name: p, key: `l/${a}`, open: o => fs.createReadStream(p, o) })
      }
      res.writeHead(404); res.end()
    } catch (e) {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }
  })

  const ready = new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
  const base = async () => `http://127.0.0.1:${await ready}/${token}`

  const describe = (t) => ({
    infoHash: t.infoHash,
    name: t.name,
    magnet: t.magnetURI,
    files: t.files.map((f, index) => ({ index, name: f.name, length: f.length, episode: episodeOf(f.name), video: VIDEO_EXT.test(f.name) }))
  })

  return {
    // Add (or reuse) a torrent; drops the previously watched one and its data.
    async add (link, timeoutMs = 90000) {
      const existing = await client.get(link)
      const torrent = existing || client.add(link, { path: downloadDir, deselect: true })
      if (current && current !== torrent.infoHash) {
        const old = current
        client.remove(old, { destroyStore: true }).catch(() => {})
        for (const k of subState.keys()) if (k.startsWith(`t/${old}/`)) subState.delete(k)
      }
      if (!torrent.ready) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('No peers found for this torrent (timed out fetching metadata).')), timeoutMs)
          torrent.once('ready', () => { clearTimeout(timer); resolve() })
          torrent.once('error', e => { clearTimeout(timer); reject(e) })
        })
      }
      current = torrent.infoHash
      return describe(torrent)
    },
    async streamUrl (infoHash, index) {
      const torrent = await client.get(infoHash)
      torrent.files.forEach((f, i) => (i === index ? f.select() : f.deselect()))
      subState.delete(`t/${infoHash}/${index}`)
      return `${await base()}/t/${infoHash}/${index}`
    },
    async localUrl (file) {
      subState.delete(`l/${Buffer.from(file).toString('base64url')}`)
      return `${await base()}/l/${Buffer.from(file).toString('base64url')}`
    },
    async stats (infoHash) {
      const t = infoHash && await client.get(infoHash)
      if (!t) return null
      return { down: t.downloadSpeed, up: t.uploadSpeed, peers: t.numPeers, progress: t.progress }
    },
    resetSubs (key) { subState.delete(key) },
    async stop () {
      if (current) await client.remove(current, { destroyStore: true }).catch(() => {})
      current = null
    },
    close: () => new Promise(resolve => { server.close(); client.destroy(() => resolve()) })
  }
}
