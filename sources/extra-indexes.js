// Public, standard anime sources for Kuro. No tracker credentials are used.
import utils from './index-utils.cjs'

const { episodeOf, getText, seasonOf } = utils

const TRACKERS = {
  neko: 'https://tracker.nekobt.to/api/tracker/public/announce',
  nyaa: 'http://nyaa.tracker.wf:7777/announce',
  open: 'udp://tracker.opentrackr.org:1337/announce',
  stealth: 'udp://open.stealth.si:80/announce'
}

async function getJson (address, params) {
  const url = new URL(address)
  url.search = new URLSearchParams(params)
  const body = await getText(url, 6500)
  if (!body) throw new Error('Empty response from index')
  return JSON.parse(body)
}

function release (title, hash, seeders, source, fileEpisode) {
  if (typeof title !== 'string' || !/^[a-f0-9]{40}$/i.test(hash || '') || !(Number(seeders) > 0)) return null
  // Electron's Chromium decoder can't reliably play Hi10P H.264.
  if (/hi10|10[\s-]?bit/i.test(title) && /x264|h\.?264|\bavc\b/i.test(title)) return null
  const link = new URL('magnet:?')
  link.searchParams.set('xt', `urn:btih:${hash.toLowerCase()}`)
  link.searchParams.set('dn', title.slice(0, 250))
  for (const [key, tracker] of Object.entries(TRACKERS)) {
    if (key !== 'neko' || source === 'nekoBT') link.searchParams.append('tr', tracker)
  }
  // Preserve the unescaped xt prefix for existing clients and party links.
  return { title, hash: hash.toLowerCase(), link: link.href.replace('urn%3Abtih%3A', 'urn:btih:'), seeders: Number(seeders), source, fileEpisode }
}

async function neko ({ anilistId, episode }, single) {
  if (!Number.isSafeInteger(anilistId) || anilistId <= 0) return []
  const params = { media_id: `anilist-${anilistId}`, sort_by: 'seeders', limit: single ? 50 : 1 }
  const search = async () => {
    const { error, data } = await getJson('https://nekobt.to/api/v1/torrents/search', params)
    if (error || !data) throw new Error('Invalid search response')
    return data
  }
  let data = await search()
  let mappedEpisode, tracked
  if (!single) {
    for (const row of data.media?.anilist?.entries || []) {
      if (Number(row.anilist_id) !== anilistId || (row.ratio != null && Number(row.ratio) !== 1)) continue
      if (row.dst_start == null || row.src_start == null || episode < row.dst_start || episode > (row.dst_end ?? Infinity)) continue
      const candidate = Number(row.src_start) + episode - Number(row.dst_start)
      if (candidate > (row.src_end ?? Infinity)) continue
      tracked = data.media.episodes?.find(e => Number(e.season) === Number(row.season) && Number(e.episode) === candidate)
      if (tracked?.id != null) { mappedEpisode = candidate; break }
    }
    if (tracked?.id == null) return []
    params.episode_ids = tracked.id
    params.limit = 60
    data = await search()
  }
  return (data.results || [])
    .filter(item => single || item.media_episode_ids?.some(id => String(id) === String(tracked.id)))
    .map(item => release(item.title, item.infohash, item.seeders, 'nekoBT', mappedEpisode))
    .filter(Boolean)
}

// Android's embedded Node may lack Unicode property escapes.
const wordSeparators = (() => {
  try { return new RegExp('[^\\p{L}\\p{N}]+', 'gu') } catch {
    return /[\s\u0000-\/:-@\[-\x60{-\x7f\u2000-\u206f\u3000-\u303f]+/g
  }
})()
const normalize = name => (name || '').normalize('NFKC').toLowerCase().replace(wordSeparators, ' ').trim()
const stripTags = name => (name || '').replace(/\[[^\]]*\]/g, ' ')

async function tosho ({ titles = [], episode }, single) {
  const names = [...new Set(titles.filter(name => typeof name === 'string' && normalize(name).length >= 3))].slice(0, 2)
  const season = Math.max(1, ...names.map(seasonOf))
  const aliases = names.map(normalize)
  const matches = name => {
    const clean = normalize(stripTags(name))
    return aliases.some(alias => clean === alias || clean.startsWith(`${alias} `))
  }
  const lists = await Promise.allSettled(names.map(async title => {
    const { ok, data } = await getJson('https://feed.animetosho.net/json/v1/search', { q: title, limit: 65 })
    if (!ok || !Array.isArray(data)) throw new Error('Invalid search response')
    return data
  }))
  if (lists.length && lists.every(result => result.status === 'rejected')) throw lists[0].reason
  return lists.flatMap(result => result.status === 'fulfilled' ? result.value : []).flatMap(item => {
    const series = item.series
    const known = matches(series?.title) && Number(series?.tvdb_season ?? 1) === season
    if (!known && (!matches(item.title) || seasonOf(item.title) !== season)) return []
    const range = /(?:^|[^\d])(\d{1,4})\s*[-~–]\s*(\d{1,4})(?![\dpa-z])/i.exec(item.title)
    const batch = range && Number(range[1]) <= episode && episode <= Number(range[2])
    const exact = !item.is_batch && (known && Number(series.episode_number) === episode || episodeOf(item.title) === episode)
    if (!single && !exact && !batch && !(known && item.is_batch && !range)) return []
    const result = release(item.title, item.info_hash, item.seeders, 'Anime Tosho')
    return result ? [result] : []
  })
}

export default {
  name: 'nekoBT + Anime Tosho',
  async search (query) {
    if (query.isAdult !== false) return []
    const single = query.format === 'MOVIE' || query.episodes === 1
    const results = await Promise.allSettled([neko(query, single), tosho(query, single)])
    const unique = new Map()
    for (const result of results) {
      if (result.status !== 'fulfilled') { console.warn('[additional anime index]', result.reason.message); continue }
      for (const item of result.value) {
        if (!unique.has(item.hash) || item.seeders > unique.get(item.hash).seeders) {
          const previous = unique.get(item.hash)
          unique.set(item.hash, { ...item, fileEpisode: item.fileEpisode ?? previous?.fileEpisode })
        }
      }
    }
    return [...unique.values()]
  }
}
