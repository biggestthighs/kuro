// Self-check for the streaming helpers. `node test.js` (pure), `node test.js --net` also streams a CC-licensed torrent (Sintel).
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import { parseRange, episodeOf, pickFile, createEngine } from './server.js'

assert.deepEqual(parseRange('bytes=0-', 100), { start: 0, end: 99 })
assert.deepEqual(parseRange('bytes=10-19', 100), { start: 10, end: 19 })
assert.deepEqual(parseRange('bytes=90-500', 100), { start: 90, end: 99 })
assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 })
assert.equal(parseRange('bytes=100-', 100), false)
assert.equal(parseRange(undefined, 100), null)

assert.equal(episodeOf('[SubsPlease] Frieren - 05 (1080p) [ABCD1234].mkv'), 5)
assert.equal(episodeOf('Show.S01E12.1080p.WEB.x264.mkv'), 12)
assert.equal(episodeOf('[Group] Show - 03v2 [1080p].mkv'), 3)
assert.equal(episodeOf('Show Episode 104 1080p.mp4'), 104)
assert.equal(episodeOf('[Group] Movie [BD 1080p].mkv'), null)

const batch = [1, 2, 3].map(n => ({ index: n, name: `[G] Show - 0${n} [1080p].mkv`, length: 100 })).concat({ index: 9, name: 'readme.txt', length: 5 })
assert.equal(pickFile(batch, 2).index, 2)
assert.equal(pickFile(batch, 7), null)
assert.equal(pickFile([{ index: 0, name: 'a.mkv', length: 5 }, { index: 1, name: 'b.txt', length: 9 }], 4).index, 0)
const { safeMagnet, codecOk } = await import('./app/util.js')
const phone = { hevc: true, hevc10: false, av1: false, hi10: false }
assert.equal(codecOk('[Judas] Show (Season 1) [BD 1080p][HEVC x265 10bit][Eng-Subs] (Batch)', phone), false)
assert.equal(codecOk('[Group] Show - 01 [1080p x265]', phone), true)
assert.equal(codecOk('[Z4ST1N] Show - 01 (Web+TV 1080p Hi10P AAC)', phone), false)
assert.equal(codecOk('[Group] Show [AV1] [Opus] [10bit]', phone), false)
assert.equal(codecOk('[SubsPlease] Show - 01 (1080p) [ABCD1234].mkv', phone), true)
assert.equal(codecOk('[Judas] Show [HEVC x265 10bit]', { ...phone, hevc10: true }), true)
const hash = '08ada5a7a6183aae1e09d831df6748d566095a10'
const evil = `magnet:?xt=urn:btih:${hash}&dn=Sintel&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337&tr=http%3A%2F%2F192.168.1.1%2Fannounce&tr=http%3A%2F%2Flocalhost%3A8080&tr=file%3A%2F%2F%2Fetc&ws=http%3A%2F%2F10.0.0.5%2F&xs=http%3A%2F%2Fevil.example%2Fx.torrent`
const clean = safeMagnet(evil)
assert.ok(clean.startsWith(`magnet:?xt=urn:btih:${hash}&dn=Sintel`))
assert.ok(clean.includes('tracker.opentrackr.org'))
assert.ok(!/192\.168|localhost|file|ws=|xs=|10\.0\.0/.test(decodeURIComponent(clean)), clean)
assert.equal(safeMagnet('https://evil.example/x.torrent'), null)
assert.equal(safeMagnet('magnet:?xt=urn:btih:nothex'), null)
// built-in sources: installed, updated when untouched, never overwritten once the user edits them
const { installBundled } = await import('./shared.js')
const fs = await import('node:fs')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuro-src-'))
const read = () => fs.readFileSync(path.join(dir, 'a.js'), 'utf8')
installBundled(dir, { 'a.js': 'v1' }); assert.equal(read(), 'v1')
installBundled(dir, { 'a.js': 'v2' }); assert.equal(read(), 'v2', 'untouched file follows the new version')
fs.writeFileSync(path.join(dir, 'a.js'), 'mine')
installBundled(dir, { 'a.js': 'v3' }); assert.equal(read(), 'mine', 'user edits are kept')
fs.rmSync(path.join(dir, 'bundled.json')); fs.writeFileSync(path.join(dir, 'b.js'), '// header\nold')
installBundled(dir, { 'b.js': '// header\nnew' })
assert.equal(fs.readFileSync(path.join(dir, 'b.js'), 'utf8'), '// header\nnew', 'pre-manifest copy we shipped gets updated')
fs.rmSync(dir, { recursive: true, force: true })
console.log('helpers ok')

if (process.argv.includes('--net')) {
  const engine = createEngine({ downloadDir: path.join(os.tmpdir(), 'kuro-test') })
  const magnet = 'magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10&dn=Sintel&tr=udp%3A%2F%2Fexplodie.org%3A6969&tr=udp%3A%2F%2Ftracker.opentrackr.org%3A1337&tr=wss%3A%2F%2Ftracker.webtorrent.dev&ws=https%3A%2F%2Fwebtorrent.io%2Ftorrents%2F'
  const info = await engine.add(magnet)
  const idx = pickFile(info.files, null).index
  const url = await engine.streamUrl(info.infoHash, idx)
  const r = await fetch(url, { headers: { Range: 'bytes=1000-1999' } })
  assert.equal(r.status, 206)
  assert.equal((await r.arrayBuffer()).byteLength, 1000)
  assert.equal((await fetch(url.replace(/\/[0-9a-f]{32}\//, '/bad/'))).status, 403)
  console.log('stream ok:', info.files[idx].name)
  await engine.stop(); await engine.close()
}
