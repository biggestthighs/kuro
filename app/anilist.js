import { settings } from './util.js'

const MEDIA = 'id idMal isAdult title{romaji english native userPreferred} synonyms coverImage{extraLarge large color} bannerImage description(asHtml:false) episodes duration averageScore popularity genres format status season seasonYear nextAiringEpisode{episode airingAt}'
const cache = new Map()
async function gql (query, variables = {}) {
  const key = query + JSON.stringify(variables)
  if (cache.has(key)) return cache.get(key)
  const p = (async () => {
    for (let i = 0; i < 3; i++) {
      const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) })
      if (r.status === 429) { await new Promise(res => setTimeout(res, (Number(r.headers.get('Retry-After')) || 3) * 1000)); continue }
      const j = await r.json()
      if (j.errors) throw new Error(j.errors[0].message)
      return j.data
    }
    throw new Error('AniList rate limit, try again in a minute')
  })()
  cache.set(key, p)
  p.catch(() => cache.delete(key))
  return p
}
// 18+ filter: off (default) asks AniList for isAdult:false only; on includes everything
export const adultOn = () => settings.get('adult') === true
const page = (alias, args) => `${alias}: Page(perPage: 24) { media(type: ANIME, ${adultOn() ? '' : 'isAdult: false,'} ${args}) { ${MEDIA} } }`
export function currentSeason () {
  const d = new Date(); return { season: ['WINTER', 'WINTER', 'WINTER', 'SPRING', 'SPRING', 'SPRING', 'SUMMER', 'SUMMER', 'SUMMER', 'FALL', 'FALL', 'FALL'][d.getMonth()], year: d.getFullYear() }
}
export const homeQuery = () => gql(`query($season: MediaSeason, $year: Int) { ${page('trending', 'sort: TRENDING_DESC')} ${page('season', 'season: $season, seasonYear: $year, sort: POPULARITY_DESC')} ${page('popular', 'sort: POPULARITY_DESC')} ${page('top', 'sort: SCORE_DESC')} ${adultOn() ? page('hentai', 'genre: "Hentai", sort: POPULARITY_DESC') + page('adult', 'isAdult: true, genre_not_in: ["Hentai"], sort: POPULARITY_DESC') : ''} }`, currentSeason())
export const searchQuery = q => gql(`query($q: String) { ${page('res', 'search: $q, sort: SEARCH_MATCH')} }`, { q })
export const detailQuery = id => gql(`query($id: Int) { Media(id: $id) { ${MEDIA} studios(isMain: true) { nodes { name } } streamingEpisodes { title thumbnail }
  relations { edges { relationType node { id type format seasonYear isAdult title { english romaji userPreferred } coverImage { large extraLarge color } } } }
  recommendations(perPage: 14, sort: RATING_DESC) { nodes { mediaRecommendation { id format seasonYear averageScore episodes isAdult title { english romaji userPreferred } coverImage { large extraLarge color } } } } } }`, { id: Number(id) })

export const plain = html => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.trim()
export const FORMAT = { TV: 'TV', TV_SHORT: 'TV Short', MOVIE: 'Movie', SPECIAL: 'Special', OVA: 'OVA', ONA: 'ONA', MUSIC: 'Music' }
