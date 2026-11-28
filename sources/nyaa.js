// Kuro source plugin: Nyaa (nyaa.si), "Anime - English-translated" category, via its public RSS search.
// Prefers single-episode releases; falls back to season batches that contain the episode.
const TRACKERS = [
  'http://nyaa.tracker.wf:7777/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://tracker.torrent.eu.org:451/announce'
]
const UNITS = { B: 1, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4 }
const tag = (item, name) => (new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(item)?.[1] || '').trim()
const decode = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")

// fetch where it exists; plain https otherwise (stripped-down Node builds, e.g. on Android)
async function getText (url) {
  const headers = { 'User-Agent': 'Mozilla/5.0 Kuro' }
  if (globalThis.fetch) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) })
    return res.ok ? res.text() : ''
  }
  const https = await import('node:https')
  return new Promise(resolve => {
    const req = https.get(url, { headers, timeout: 15000 }, res => {
      if (res.statusCode !== 200) { res.resume(); return resolve('') }
      let body = ''; res.setEncoding('utf8')
      res.on('data', c => { body += c }); res.on('end', () => resolve(body))
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', () => resolve(''))
  })
}

async function rss (q) {
  const xml = await getText(`https://nyaa.si/?page=rss&c=1_2&f=0&q=${encodeURIComponent(q)}`)
  if (!xml) return []
  return xml.split('<item>').slice(1).map(item => {
    const [, num, unit] = /([\d.]+)\s*(\w+)/.exec(tag(item, 'nyaa:size')) || []
    return {
      title: decode(tag(item, 'title')),
      hash: tag(item, 'nyaa:infoHash').toLowerCase(),
      seeders: Number(tag(item, 'nyaa:seeders')) || 0,
      leechers: Number(tag(item, 'nyaa:leechers')) || 0,
      size: Math.round(Number(num) * (UNITS[unit] || 1)) || 0,
      date: tag(item, 'pubDate')
    }
  }).filter(r => /^[0-9a-f]{40}$/.test(r.hash) && r.seeders > 0)
}

// same rule Kuro uses to pick files from batches: last standalone number once [tags]/(info)/resolutions are gone
export function episodeOf (name) {
  const clean = name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
  const se = /S\d{1,2}E(\d{1,4})/i.exec(clean)
  if (se) return Number(se[1])
  const nums = [...clean.matchAll(/(?:^|[^a-z0-9])(?:e|ep|episode|#)?\s?(\d{1,4})(?:v\d)?(?=[^a-z0-9]|$)/gi)]
    .map(m => Number(m[1])).filter(n => ![480, 540, 576, 720, 1080, 1440, 2160, 264, 265].includes(n))
  return nums.length ? nums[nums.length - 1] : null
}
const isEpisode = (title, ep) => episodeOf(title) === ep
// "2nd Season", "Season 2", "S2", "S02E05" -> 2 ; nothing -> 1
export function seasonOf (s) {
  const m = /\bS(\d{1,2})(?=E\d|\b)|\b(\d{1,2})(?:st|nd|rd|th)\s+Season\b|\bSeason\s+(\d{1,2})\b/i.exec(s)
  return m ? Number(m[1] || m[2] || m[3]) : 1
}
// releases Kuro can't use: dub-only (anime is watched subbed) and 10-bit H.264 (Chromium can't decode Hi10P)
const playable = t => !(/\b(english\s*dub|eng\s*dub|dubbed)\b/i.test(t) && !/dual|multi-?audio/i.test(t)) &&
  !(/hi10|10[\s-]?bit/i.test(t) && /x264|h\.?264|\bavc\b/i.test(t))
// "(01-28)", "01 ~ 12", "S01 [Batch]" that covers the episode
const batchCovers = (title, ep) => {
  const m = /(\d{1,4})\s*[-~]\s*(\d{1,4})/.exec(title.replace(/\b(480|720|1080|2160)p\b/gi, ''))
  if (m) return ep >= Number(m[1]) && ep <= Number(m[2])
  return /batch|complete/i.test(title)
}

export default {
  name: 'Nyaa',
  async search ({ titles = [], episode = 1, episodes, format }) {
    const single = format === 'MOVIE' || episodes === 1
    // AniList gives each season its own entry; the season number lives in one of its titles ("... 2nd Season")
    const season = Math.max(1, ...titles.map(seasonOf))
    const seen = new Set()
    const singles = []; const batches = []
    for (const t of titles.slice(0, 3)) {
      // no \p{L}: Android's Node is built without Unicode property support. Keep letters/digits (incl. non-ASCII) and a little punctuation.
      const name = t.replace(/[^\w\s'!.\-À-￿]/g, ' ').replace(/\s+/g, ' ').trim()
      if (!name) continue
      const found = single
        ? await rss(name)
        : [...await rss(`${name} ${String(episode).padStart(2, '0')}`), ...await rss(`${name} batch`)]
      for (const r of found) {
        if (seen.has(r.hash)) continue
        seen.add(r.hash)
        if (!playable(r.title) || (!single && seasonOf(r.title) !== season)) continue
        if (single || isEpisode(r.title, episode)) singles.push(r)
        else if (batchCovers(r.title, episode)) batches.push(r)
      }
      if (singles.length >= 3) break // the romaji title usually finds everything
    }
    const pick = singles.length ? singles : batches
    return pick.map(r => ({
      title: r.title,
      link: `magnet:?xt=urn:btih:${r.hash}&dn=${encodeURIComponent(r.title)}${TRACKERS.map(t => `&tr=${encodeURIComponent(t)}`).join('')}`,
      seeders: r.seeders,
      leechers: r.leechers,
      size: r.size,
      date: r.date
    }))
  }
}
