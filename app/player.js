import JASSUB from './vendor/jassub.js'
import { $, esc, icon, title, fmtTime, fmtBytes, settings, progress, toast, airedEps, codecOk } from './util.js'

const P = $('#player'); const video = $('#video'); const st = $('#p-status'); const panel = $('#p-panel')
let ctx = {} // { media, episode, results, result, infoHash, files, fileIndex }
let session = 0
let statsTimer, idleTimer, lastSave = 0
let presenceStarted = false

function updatePresence (paused = false) {
  const media = ctx.media
  // Manually opened files and streams do not carry AniList metadata.
  let activity = presenceStarted ? { title: 'Watching anime', paused } : null
  if (presenceStarted && media?.isAdult === false) {
    const movie = media.format === 'MOVIE'
    const names = [media.title?.romaji, media.title?.english, media.title?.userPreferred, ...(media.synonyms || [])]
    const seasons = names.map(name => /\b(?:season\s*(\d+)|(\d+)(?:st|nd|rd|th)\s+season|s(\d+)(?=\b|e\d))/i.exec(name || ''))
    const match = seasons.find(Boolean)
    const episodeTitle = (media.streamingEpisodes || []).find(item =>
      Number(/^(?:Episode|Ep\.?)\s*(\d+)\b/i.exec(item?.title)?.[1]) === ctx.episode
    )?.title.replace(/^(?:Episode|Ep\.?)\s*\d+\s*[-:–—]?\s*/i, '')
    const start = Math.round(Date.now() - video.currentTime * 1000 / video.playbackRate)
    const end = start + Math.round(video.duration * 1000 / video.playbackRate)
    activity = {
      title: title(media), episode: ctx.episode, season: movie ? null : Number(match?.slice(1).find(Boolean) || 1),
      episodeTitle, poster: media.coverImage?.extraLarge || media.coverImage?.large,
      movie, paused, start, end
    }
  }
  kuro.presence?.update(activity).catch(() => {})
}

// ---------------- codec support ----------------
// Phones' WebView decoders often lack HEVC 10-bit / Hi10P (audio plays over a black picture), so ask this device
// and move releases it can't decode to the end. The codec is guessed from the release name.
const probe = c => { try { return MediaSource.isTypeSupported(`video/mp4; codecs="${c}"`) } catch { return true } }
const CAN = { hevc: probe('hvc1.1.6.L120.90'), hevc10: probe('hvc1.2.4.L120.90'), av1: probe('av01.0.08M.10'), hi10: probe('avc1.6E0028') }
const rank = list => list.map(r => ({ ...r, ok: codecOk(r.title, CAN) })).sort((a, b) => b.ok - a.ok) // stable: seeders order kept

// After a failure, play the next untried source (up to 4 in total) instead of stopping.
function fallback (text, sub) {
  const r = settings.get('autoplaySource') && !P.classList.contains('guest') && ctx.tried?.size < 4 && ctx.results?.find(x => !ctx.tried.has(x))
  if (!r) return fail(text, sub, ctx.results?.length ? [['sources', 'Other sources'], ['close', 'Back']] : [['close', 'Back']])
  toast(`${text}. Trying another source`)
  video.pause(); video.removeAttribute('src'); video.load()
  playResult(r)
}

// ---------------- flow ----------------
const query = (m, ep) => ({
  titles: [...new Set([m.title.romaji, m.title.english, m.title.userPreferred, ...(m.synonyms || [])].filter(Boolean))],
  episode: ep, anilistId: m.id, malId: m.idMal, episodes: m.episodes, format: m.format, isAdult: m.isAdult
})

export async function watch (c) {
  const s = ++session
  openUI(c)
  try {
    if (c.local) return load(c.local.url, c.local.name)
    if (c.link || c.torrentFile) {
      status('Connecting to peers')
      const info = c.torrentFile ? await kuro.torrent.file() : await kuro.torrent.add(c.link)
      if (s !== session) return
      if (!info) return close()
      return playInfo(info, s)
    }
    const all = await kuro.sources.list()
    const installed = all.filter(x => !x.error)
    if (!installed.length) {
      const broken = all.filter(x => x.error).map(x => `${x.name}: ${x.error}`).join(' · ')
      return fail(broken ? 'Sources failed to load' : 'No sources installed', broken || 'Add a source plugin in Settings, or use Open to stream a magnet link or file.', [['settings', 'Settings'], ['close', 'Back']])
    }
    status('Searching sources', `${title(c.media)} · Episode ${c.episode}`)
    ctx.results = rank(await kuro.sources.search(query(c.media, c.episode)))
    if (s !== session) return
    if (!ctx.results.length) return fail('No matching releases', `The installed sources returned no playable listings for episode ${c.episode}.`, [['retry', 'Retry'], ['settings', 'Sources settings'], ['close', 'Back']])
    if (!settings.get('autoplaySource')) { hideStatus(); return showSources() }
    return playResult(ctx.results[0], s)
  } catch (e) {
    if (s === session) fail('Playback failed', e.message, [['sources', 'Sources'], ['close', 'Back']])
  }
}

async function playResult (r, s = ++session) {
  ctx.result = r
  ;(ctx.tried ??= new Set()).add(r)
  status('Connecting to peers', r.title)
  try {
    const info = await kuro.torrent.add(r.link)
    if (s === session) await playInfo(info, s)
  } catch (e) {
    if (s === session) fallback('Could not start this torrent', e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
  }
}

async function playInfo (info, s) {
  ctx.infoHash = info.infoHash; ctx.files = info.files
  ctx.magnet = info.magnet
  const forced = info.files[ctx.forceIndex]?.video ? ctx.forceIndex : null // watch-party guests follow the host's file
  const idx = forced ?? await kuro.torrent.pick(info.files, ctx.result?.fileEpisode ?? ctx.episode ?? null)
  if (s !== session) return
  if (idx == null) {
    if (!info.files.some(f => f.video)) return fail('No playable video', 'This torrent has no mkv/mp4/webm files.', [['sources', 'Other sources'], ['close', 'Back']])
    hideStatus(); return showFiles()
  }
  return playFile(idx)
}

async function playFile (idx) {
  ctx.fileIndex = idx
  load(await kuro.torrent.url(ctx.infoHash, idx), ctx.files[idx].name)
}

function load (url, name) {
  presenceStarted = false
  updatePresence()
  hidePanel()
  subs.reset(new URL(url).pathname.split('/').slice(2).join('/'))
  ctx.fileName = name
  $('#p-sub').textContent = [ctx.episode && `Episode ${ctx.episode}`, ctx.media && name].filter(Boolean).join('  ·  ')
  if (!ctx.media) $('#p-title').textContent = name
  $('#p-next').style.display = ctx.media && ctx.episode < airedEps(ctx.media) ? '' : 'none'
  status('Buffering', ctx.infoHash ? 'Waiting for the first pieces' : '')
  pic = { last: null, played: 0 }
  video.src = url
  video.play().catch(() => {})
  window.dispatchEvent(new CustomEvent('kuro:load', { detail: { media: ctx.media, episode: ctx.episode, magnet: ctx.infoHash ? ctx.magnet : null, fileIndex: ctx.fileIndex, name } }))
}

async function next () {
  const m = ctx.media
  if (!m || ctx.episode >= airedEps(m)) return
  saveProgress(true)
  const ep = ctx.episode + 1
  // batch torrent: next file is already here
  if (ctx.files?.filter(f => f.video).length > 1) {
    const mapped = ctx.result?.fileEpisode == null ? ep : ctx.result.fileEpisode + 1
    const idx = await kuro.torrent.pick(ctx.files, mapped)
    if (idx != null) {
      ctx.episode = ep
      if (ctx.result?.fileEpisode != null) ctx.result = { ...ctx.result, fileEpisode: mapped }
      return playFile(idx)
    }
  }
  watch({ media: m, episode: ep })
}

// ---------------- UI shell ----------------
function openUI (c) {
  presenceStarted = false
  updatePresence()
  hidePanel()
  if (P.hidden || ctx.media?.id !== c.media?.id) subs.reset(null)
  ctx = { media: c.media, episode: c.episode, forceIndex: c.fileIndex }
  P.classList.toggle('guest', !!c.guest)
  P.hidden = false
  $('#p-title').textContent = c.media ? title(c.media) : (c.local?.name || 'Stream')
  $('#p-sub').textContent = c.episode ? `Episode ${c.episode}` : ''
  $('#p-stats').textContent = ''
  $('#p-src').style.display = c.media ? '' : 'none'
  video.volume = settings.get('volume'); syncVol()
  clearInterval(statsTimer); statsTimer = setInterval(pollStats, 1000)
  wake()
}

export { close as closePlayer }
function close () {
  session++
  presenceStarted = false
  updatePresence()
  P.classList.remove('guest')
  window.dispatchEvent(new Event('kuro:close'))
  saveProgress(true)
  video.pause(); video.removeAttribute('src'); video.load()
  subs.reset(null)
  clearInterval(statsTimer)
  hidePanel()
  if (isFull()) fullscreen()
  P.hidden = true
  ctx = {}
  kuro.torrent.stop()
  window.dispatchEvent(new Event('kuro:progress'))
}

function status (text, sub = '', actions = []) {
  st.classList.add('on'); st.classList.remove('err')
  $('#p-status-text').textContent = text
  $('#p-status-sub').textContent = sub
  $('#p-status-actions').innerHTML = actions.map(([a, l]) => `<button class="btn sm" data-act="${a}">${esc(l)}</button>`).join('')
}
function fail (text, sub, actions) { status(text, sub, actions); st.classList.add('err'); P.classList.remove('idle') }
const hideStatus = () => st.classList.remove('on')

$('#p-status-actions').onclick = e => {
  const a = e.target.closest('[data-act]')?.dataset.act
  if (a === 'close') close()
  if (a === 'settings') { close(); location.hash = '#/settings' }
  if (a === 'sources') showSources()
  if (a === 'retry' && ctx.media) watch({ media: ctx.media, episode: ctx.episode })
}

async function pollStats () {
  if (!ctx.infoHash) return
  const s = await kuro.torrent.stats(ctx.infoHash)
  if (!s) return
  const line = `↓ ${fmtBytes(s.down)}/s   ${s.peers} peers   ${(s.progress * 100).toFixed(1)}%`
  $('#p-stats').textContent = line
  if (st.classList.contains('on') && !st.classList.contains('err')) $('#p-status-sub').textContent = line
}

// ---------------- panels ----------------
function showPanel (html, wide) {
  panel.innerHTML = html; panel.hidden = false; panel.classList.toggle('list-wide', !!wide)
  P.classList.remove('idle')
}
function hidePanel () { panel.hidden = true }

function showSources () {
  if (!ctx.results?.length) return toast('No sources for this episode')
  showPanel(`<h3>Sources · Episode ${ctx.episode}</h3>` + ctx.results.map((r, i) => `<button class="opt${r === ctx.result ? ' on' : ''}" data-res="${i}">
    <div class="opt-main"><div class="opt-title">${esc(r.title)}</div><div class="opt-meta">${esc([r.source, r.size && fmtBytes(r.size), r.date && new Date(r.date).toLocaleDateString(), r.ok === false && 'May not play on this device'].filter(Boolean).join('  ·  '))}</div></div>
    <div class="opt-seed">${r.seeders} / ${r.leechers}</div></button>`).join(''), true)
}
function showFiles () {
  showPanel('<h3>Pick a file</h3>' + ctx.files.filter(f => f.video).map(f => `<button class="opt${f.index === ctx.fileIndex ? ' on' : ''}" data-file="${f.index}">
    <div class="opt-main"><div class="opt-title">${esc(f.name)}</div><div class="opt-meta">${fmtBytes(f.length)}${f.episode != null ? ` · Episode ${f.episode}` : ''}</div></div></button>`).join(''), true)
}
function showSubs () {
  showPanel('<h3>Subtitles</h3>' + [`<button class="opt${subs.active == null ? ' on' : ''}" data-sub="off"><div class="opt-main"><div class="opt-title">Off</div></div></button>`]
    .concat(subs.tracks.map(t => `<button class="opt${t.number === subs.active ? ' on' : ''}" data-sub="${t.number}"><div class="opt-main"><div class="opt-title">${esc(t.name || t.language || `Track ${t.number}`)}</div><div class="opt-meta">${esc([t.language, t.type.toUpperCase()].filter(Boolean).join(' · '))}</div></div></button>`)).join('') +
    (subs.tracks.length ? '' : '<div class="opt-meta" style="padding:6px 12px 12px">No embedded subtitles found (yet). Tracks show up once the file header has loaded.</div>'))
}
panel.onclick = e => {
  const r = e.target.closest('[data-res]'); const f = e.target.closest('[data-file]'); const s = e.target.closest('[data-sub]')
  if (r) playResult(ctx.results[Number(r.dataset.res)])
  if (f) playFile(Number(f.dataset.file))
  if (s) { subs.userPicked = true; subs.select(s.dataset.sub === 'off' ? null : Number(s.dataset.sub)); hidePanel() }
}

// ---------------- subtitles (JASSUB / libass) ----------------
const SRT_HEADER = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Liberation Sans,68,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3.4,1.2,2,140,140,64,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`
const srtToAss = t => t.replace(/\r?\n/g, '\\N').replace(/<i>/gi, '{\\i1}').replace(/<\/i>/gi, '{\\i0}').replace(/<b>/gi, '{\\b1}').replace(/<\/b>/gi, '{\\b0}').replace(/<[^>]+>/g, '')

const subs = {
  key: null, tracks: [], chunks: new Map(), fonts: [], active: null, js: null, userPicked: false,
  reset (key) {
    this.js?.destroy().catch(() => {})
    Object.assign(this, { key, tracks: [], chunks: new Map(), fonts: [], active: null, js: null, userPicked: false })
    $('#p-cc').classList.remove('on')
  },
  chunk (track, readOrder, s) {
    const t = this.tracks.find(x => x.number === track)
    const text = t && /ass|ssa/.test(t.type)
      ? [readOrder, s.layer ?? 0, s.style, s.name, s.marginL, s.marginR, s.marginV, s.effect, s.text].join(',')
      : `${readOrder},0,Default,,0,0,0,,${srtToAss(s.text)}`
    return [text, s.time, s.duration]
  },
  preferred () {
    const lang = settings.get('subLang')
    if (!this.tracks.length || lang === 'none') return null
    const score = t => (t.language === lang || (!t.language && lang === 'eng') ? 2 : 0) + (/sign|song|forced/i.test(t.name || '') ? 0 : 1)
    return this.tracks.reduce((a, b) => (score(b) > score(a) ? b : a)).number
  },
  async select (num) {
    this.js?.destroy().catch(() => {}); this.js = null
    this.active = num
    $('#p-cc').classList.toggle('on', num != null)
    if (num == null) return
    const t = this.tracks.find(x => x.number === num)
    const js = this.js = new JASSUB({ video, subContent: /ass|ssa/.test(t.type) && t.header ? t.header : SRT_HEADER, fonts: this.fonts.slice() })
    try { await js.ready } catch (e) { toast('Subtitle renderer failed: ' + e.message); return }
    if (this.js !== js) return
    for (const c of this.chunks.get(num) || []) js.renderer.processChunk(...c).catch(() => {})
  },
  onMessage (m) {
    if (m.key !== this.key) return
    if (m.type === 'tracks') {
      this.tracks = m.tracks
      if (!this.userPicked && this.active == null) this.select(this.preferred())
    } else if (m.type === 'sub') {
      const c = this.chunk(m.track, m.readOrder, m.sub)
      if (!this.chunks.has(m.track)) this.chunks.set(m.track, [])
      this.chunks.get(m.track).push(c)
      if (m.track === this.active && this.js?.renderer) this.js.renderer.processChunk(...c).catch(() => {})
    } else if (m.type === 'font') {
      this.fonts.push(m.data)
      this.js?.renderer?.addFonts([m.data]).catch(() => {})
    }
  }
}
kuro.onSubs(m => subs.onMessage(m))

// ---------------- progress ----------------
function saveProgress (force) {
  if (!ctx.media || !video.duration || video.currentTime < 5) return
  if (!force && Date.now() - lastSave < 5000) return
  lastSave = Date.now()
  progress.save(ctx.media, ctx.episode, video.currentTime, video.duration)
}

// ---------------- video events ----------------
video.addEventListener('loadedmetadata', () => {
  const p = ctx.media && progress.get(ctx.media.id)
  if (p && p.ep === ctx.episode && p.t > 20 && p.t / p.d < 0.92) { video.currentTime = p.t; toast(`Resumed at ${fmtTime(p.t)}`) }
})
video.addEventListener('waiting', () => { if (!video.paused) status('Buffering', $('#p-stats').textContent) })
video.addEventListener('playing', () => {
  hideStatus()
  presenceStarted = true
  updatePresence()
})
video.addEventListener('canplay', () => { if (!st.classList.contains('err')) hideStatus() })
video.addEventListener('error', () => {
  if (!video.getAttribute('src')) return
  fallback("This video can't be played", 'Unsupported codec or container (for example AC3/DTS audio, or HEVC without hardware decoding). Try another release.')
})
// Audio over a black picture: the decoder took the file but produces no frames. Checked after 4 s of visible playback.
let pic = null
video.addEventListener('timeupdate', () => {
  if (!pic || document.hidden || video.paused) return
  const d = pic.last == null ? 0 : video.currentTime - pic.last
  pic.last = video.currentTime
  if (d > 0 && d < 1) pic.played += d
  if (pic.played < 4) return
  const frames = video.getVideoPlaybackQuality?.().totalVideoFrames
  pic = null
  if (video.videoWidth === 0 || frames === 0) fallback('No picture on this device', "This device can't decode this release's video (often HEVC 10-bit or Hi10P). Try another release.")
})
video.addEventListener('play', syncPlay)
video.addEventListener('pause', () => { syncPlay(); saveProgress(true); wake(); updatePresence(true) })
video.addEventListener('seeked', () => updatePresence(video.paused))
video.addEventListener('ratechange', () => updatePresence(video.paused))
video.addEventListener('ended', () => { presenceStarted = false; updatePresence() })
video.addEventListener('ended', () => { saveProgress(true); if (settings.get('autoplayNext') && !P.classList.contains('guest')) next() })
video.addEventListener('timeupdate', () => { syncSeek(); saveProgress() })
video.addEventListener('progress', syncSeek)
video.addEventListener('volumechange', syncVol)

function syncPlay () { $('#p-play use').setAttribute('href', video.paused ? '#i-play' : '#i-pause') }
function syncVol () {
  const v = video.muted ? 0 : video.volume
  $('#p-vol').value = v; $('#p-vol').style.setProperty('--p', v * 100 + '%')
  $('#p-mute use').setAttribute('href', v === 0 ? '#i-mute' : '#i-vol')
}
function syncSeek (ratio) {
  const d = video.duration || 0; const t = typeof ratio === 'number' ? ratio * d : video.currentTime
  const pct = d ? (t / d) * 100 : 0
  $('#seek-fill').style.width = pct + '%'; $('#seek-thumb').style.left = pct + '%'
  $('#p-time').textContent = `${fmtTime(t)} / ${fmtTime(d)}`
  let buf = 0
  for (let i = 0; i < video.buffered.length; i++) if (video.buffered.start(i) <= video.currentTime + 1) buf = Math.max(buf, video.buffered.end(i))
  $('#seek-buf').style.width = d ? (buf / d) * 100 + '%' : 0
}

// ---------------- controls ----------------
const toggle = () => (video.paused ? video.play().catch(() => {}) : video.pause())
const seekBy = s => { video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + s)) }
// whole page goes fullscreen so the party dock and reactions stay visible over the video
// Android supplies kuro.fullscreen (landscape lock + hidden system bars)
const isFull = () => !!document.fullscreenElement || document.documentElement.classList.contains('fs')
const fullscreen = () => (kuro.fullscreen ? kuro.fullscreen(!isFull()) : document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
const touch = matchMedia('(hover: none)').matches

$('#p-close').onclick = close
$('#p-play').onclick = toggle
$('#p-next').onclick = next
$('#p-skip').onclick = () => seekBy(85)
$('#p-fs').onclick = fullscreen
$('#p-cc').onclick = () => (panel.hidden || !panel.querySelector('[data-sub]') ? showSubs() : hidePanel())
$('#p-src').onclick = () => (panel.hidden || !panel.querySelector('[data-res]') ? showSources() : hidePanel())
$('#p-mute').onclick = () => { video.muted = !video.muted }
$('#p-vol').oninput = e => { video.muted = false; video.volume = Number(e.target.value); settings.set('volume', video.volume) }
if (!touch) {
  $('#stage').onclick = () => (!panel.hidden ? hidePanel() : P.classList.contains('guest') || toggle())
  $('#stage').ondblclick = fullscreen
} else {
  // phones: tap shows/hides the controls, double-tap the left/right half skips 10 s (like most mobile players)
  let lastTap = 0; let tapTimer
  $('#stage').onclick = e => {
    if (!panel.hidden) return hidePanel()
    const now = Date.now()
    if (now - lastTap < 300 && !P.classList.contains('guest')) {
      clearTimeout(tapTimer); lastTap = 0
      const left = e.clientX < innerWidth / 2
      seekBy(left ? -10 : 10); toast(left ? '« 10s' : '10s »', 700)
      return
    }
    lastTap = now
    tapTimer = setTimeout(() => (P.classList.contains('idle') ? wake() : P.classList.add('idle')), 260)
  }
}
document.addEventListener('fullscreenchange', () => $('#p-fs use').setAttribute('href', isFull() ? '#i-unfull' : '#i-full'))

const seek = $('#seek')
const ratioAt = e => { const r = seek.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) }
seek.onpointermove = e => {
  const x = ratioAt(e); const tip = $('#seek-tip')
  tip.textContent = fmtTime(x * (video.duration || 0)); tip.style.left = x * 100 + '%'
  if (seek.classList.contains('drag')) syncSeek(x)
}
seek.onpointerdown = e => { seek.setPointerCapture(e.pointerId); seek.classList.add('drag'); syncSeek(ratioAt(e)) }
seek.onpointerup = e => { seek.classList.remove('drag'); if (video.duration) video.currentTime = ratioAt(e) * video.duration }

function wake () {
  P.classList.remove('idle')
  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => { if (!video.paused && panel.hidden && !st.classList.contains('err')) P.classList.add('idle') }, 2600)
}
P.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') wake() })
P.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !e.target.closest('#stage')) wake() })

document.addEventListener('keydown', e => {
  if (P.hidden || e.target.matches('input:not([type=range]), textarea')) return
  const k = e.key.toLowerCase()
  const acts = {
    ' ': toggle, k: toggle, f: fullscreen, m: () => { video.muted = !video.muted }, s: () => seekBy(85), n: next,
    arrowleft: () => seekBy(-5), arrowright: () => seekBy(5), j: () => seekBy(-10), l: () => seekBy(10),
    arrowup: () => { video.volume = Math.min(1, video.volume + 0.05); settings.set('volume', video.volume) },
    arrowdown: () => { video.volume = Math.max(0, video.volume - 0.05); settings.set('volume', video.volume) },
    escape: () => (!panel.hidden ? hidePanel() : isFull() ? fullscreen() : close())
  }
  if (P.classList.contains('guest') && !['f', 'm', 'arrowup', 'arrowdown', 'escape'].includes(k)) return // host controls playback
  if (acts[k]) { e.preventDefault(); acts[k](); wake() }
})
window.addEventListener('beforeunload', () => saveProgress(true))
