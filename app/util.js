export const $ = (s, el = document) => el.querySelector(s)
export const $$ = (s, el = document) => [...el.querySelectorAll(s)]
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const icon = (name, cls = '') => `<svg class="${cls}"><use href="#i-${name}"/></svg>`
export const title = m => m.title?.english || m.title?.userPreferred || m.title?.romaji || m.title?.native || 'Untitled'

export const fmtTime = s => {
  if (!isFinite(s)) return '0:00'
  s = Math.floor(s)
  const h = Math.floor(s / 3600); const m = Math.floor(s / 60) % 60; const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}
export const fmtBytes = b => {
  if (!b) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; const i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)))
  return `${(b / 1024 ** i).toFixed(i > 1 ? 1 : 0)} ${u[i]}`
}

// localStorage wrappers; history is not critical, so a broken store just starts empty
function read (k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
function write (k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }

const DEFAULTS = { autoplaySource: true, autoplayNext: true, subLang: 'eng', volume: 1, party: true, theme: 'kuro', name: '', effects: true, adult: false, discordPresence: true }

// Rebuild a magnet from its info hash + hostname trackers only. Drops web seeds / .torrent URLs (no arbitrary HTTP fetches)
// and IP-literal or local trackers, so a watch-party host can't point your client at your LAN.
export function safeMagnet (m) {
  if (typeof m !== 'string' || m.length > 8000 || !m.startsWith('magnet:?')) return null
  const p = new URLSearchParams(m.slice(8))
  const h = /^urn:btih:([0-9a-f]{40}|[a-z2-7]{32})$/i.exec(p.get('xt') || '')
  if (!h) return null
  let out = `magnet:?xt=urn:btih:${h[1].toLowerCase()}`
  const dn = p.get('dn'); if (dn) out += `&dn=${encodeURIComponent(dn.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').slice(0, 200))}`
  for (const tr of p.getAll('tr').slice(0, 20)) {
    try {
      const u = new URL(tr)
      if (!['udp:', 'wss:', 'http:', 'https:'].includes(u.protocol)) continue
      if (/^(localhost|.*\.local|.*\.internal|[\d.]+|\[.*\])$/i.test(u.hostname)) continue
      out += `&tr=${encodeURIComponent(tr)}`
    } catch {}
  }
  return out
}
export const settings = {
  get: k => ({ ...DEFAULTS, ...read('kuro.settings', {}) })[k],
  set: (k, v) => write('kuro.settings', { ...read('kuro.settings', {}), [k]: v })
}

// progress: per anime { id, ep, t, d, at, media } ; eps: "id:ep" -> watched fraction
export const progress = {
  all: () => Object.values(read('kuro.progress', {})).sort((a, b) => b.at - a.at),
  get: id => read('kuro.progress', {})[id],
  ep: (id, ep) => read('kuro.eps', {})[`${id}:${ep}`] || 0,
  save (media, ep, t, d) {
    const all = read('kuro.progress', {})
    all[media.id] = { id: media.id, ep, t, d, at: Date.now(), media: slim(media) }
    write('kuro.progress', all)
    const eps = read('kuro.eps', {}); eps[`${media.id}:${ep}`] = d ? Math.min(1, t / d) : 0; write('kuro.eps', eps)
  },
  clear () { write('kuro.progress', {}); write('kuro.eps', {}) }
}
const slim = m => ({ id: m.id, isAdult: !!m.isAdult, title: m.title, coverImage: m.coverImage, bannerImage: m.bannerImage, episodes: m.episodes, nextAiringEpisode: m.nextAiringEpisode, format: m.format, seasonYear: m.seasonYear })

export function toast (msg, ms = 3200) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on')
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms)
}

export function modal (html) {
  const m = $('#modal'); $('#modal-card').innerHTML = html; m.hidden = false
  const close = () => { m.hidden = true }
  m.onclick = e => { if (e.target === m || e.target.closest('[data-close]')) close() }
  return { el: $('#modal-card'), close }
}

// episodes available to watch: total if finished, else last aired
// Can a device with decoder support `can` ({ hevc, hevc10, av1, hi10 }) play this release? Codec guessed from its name.
export function codecOk (name, can) {
  const ten = /10[\s-]?bits?|hi10|main\s?10/i.test(name)
  if (/\bav1\b/i.test(name)) return can.av1
  if (/hevc|x265|h\.?265/i.test(name)) return ten ? can.hevc10 : can.hevc
  if (/hi10/i.test(name) || (ten && /x264|h\.?264|\bavc\b/i.test(name))) return can.hi10
  return true
}

export const airedEps =m => m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : (m.episodes || m.streamingEpisodes?.length || 1)
