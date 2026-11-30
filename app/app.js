import { $, $$, esc, icon, title, settings, progress, toast, modal, airedEps } from './util.js'
import { watch } from './player.js'

import { currentSeason, homeQuery, searchQuery, detailQuery, plain, FORMAT, adultOn } from './anilist.js'
import { party, setPartyEnabled } from './party.js'
import { applyTheme, themeSettings, bindThemes } from './themes.js'

function setDiscordPresence (enabled) {
  kuro.presence?.setEnabled(enabled).catch(() => {})
}
setDiscordPresence(settings.get('discordPresence'))

// ---------------- components ----------------
function card (m, i = 0, extra = {}) {
  const meta = extra.meta ?? [FORMAT[m.format], m.seasonYear, m.episodes && `${m.episodes} ep`].filter(Boolean).join(' · ')
  return `<a class="card" href="#/anime/${m.id}" style="--i:${i};--c:${esc(m.coverImage?.color || '#ffffff')}">
    <div class="poster"><img loading="lazy" alt="" src="${esc(m.coverImage?.extraLarge || m.coverImage?.large)}">
      ${m.averageScore && !extra.prog ? `<span class="badge">${icon('star')}${m.averageScore / 10}</span>` : ''}
      ${m.isAdult ? '<span class="badge adult">18+</span>' : ''}
      ${extra.prog != null ? `<span class="card-prog"><i style="width:${Math.round(extra.prog * 100)}%"></i></span>` : ''}
    </div>
    <div class="card-title">${esc(title(m))}</div><div class="card-meta">${esc(meta)}</div></a>`
}
const row = (name, items) => items.length
  ? `<section class="row"><h2>${esc(name)}</h2><div class="rail">${items.join('')}</div>
     <button class="rail-btn prev" aria-label="Scroll left">${icon('chev')}</button><button class="rail-btn next" aria-label="Scroll right">${icon('chev')}</button></section>`
  : ''
const skeletonRow = () => `<section class="row"><div class="skel" style="width:160px;height:20px;margin-bottom:16px"></div><div class="rail">${'<div><div class="skel" style="aspect-ratio:2/3"></div></div>'.repeat(8)}</div></section>`

function continueCards () {
  return progress.all().filter(p => adultOn() || !p.media.isAdult).map((p, i) => {
    const done = p.d && p.t / p.d > 0.9
    const ep = done ? p.ep + 1 : p.ep
    if (done && ep > airedEps(p.media)) return null
    return card(p.media, i, { meta: done ? `Up next · Episode ${ep}` : `Episode ${ep} · ${Math.max(1, Math.round((p.d - p.t) / 60))} min left`, prog: done ? 0 : p.t / p.d })
  }).filter(Boolean)
}

async function searchResults (q) {
  const list = q ? (await searchQuery(q)).res.media : (await homeQuery()).trending.media
  return `${!q ? '<h2 style="margin-bottom:18px">Trending</h2>' : ''}
    ${list.length ? `<div class="grid">${list.map(card).join('')}</div>` : '<div class="empty">Nothing found.</div>'}`
}

// ---------------- views ----------------
let heroTimer
const views = {
  async home () {
    const d = await homeQuery()
    const heroes = d.trending.media.filter(m => m.bannerImage).slice(0, 6)
    const { season, year } = currentSeason()
    return `<div class="hero" id="hero">
      ${heroes.map((m, i) => `<div class="hero-slide${i ? '' : ' on'}" style="--c:${esc(m.coverImage?.color || '#fff')}">
        <img alt="" src="${esc(m.bannerImage)}">
        <div class="hero-body">
          <div class="hero-kicker">#${i + 1} Trending · ${esc([FORMAT[m.format], m.seasonYear, m.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · '))}</div>
          <h1>${esc(title(m))}</h1>
          <p>${esc(plain(m.description))}</p>
          <div class="btns"><button class="btn primary" data-play="${m.id}">${icon('play')}Watch now</button><a class="btn" href="#/anime/${m.id}">Details</a></div>
          <span class="hero-note"></span>
        </div></div>`).join('')}
      <span class="hero-sticker"></span>
      <div class="hero-dots">${heroes.map((_, i) => `<button data-dot="${i}" class="${i ? '' : 'on'}" aria-label="Slide ${i + 1}"></button>`).join('')}</div>
    </div>
    <div class="page flush">
      ${row('Continue watching', continueCards())}
      ${row('Trending now', d.trending.media.map(card))}
      ${row(`${season[0] + season.slice(1).toLowerCase()} ${year}`, d.season.media.map(card))}
      ${row('All-time popular', d.popular.media.map(card))}
      ${row('Top rated', d.top.media.map(card))}
      ${d.hentai ? row('Hentai · 18+', d.hentai.media.map(card)) : ''}
      ${d.adult ? row('Uncensored & 18+', d.adult.media.map(card)) : ''}
    </div>`
  },

  async search (params) {
    const q = params.get('q') || ''
    return `<div class="page"><div class="page-head"><h1>Search</h1></div>
      <div class="searchbar">${icon('search')}<input id="q" placeholder="Search anime" value="${esc(q)}" autocomplete="off" spellcheck="false"></div>
      <div id="search-results">${await searchResults(q)}</div></div>`
  },

  async library () {
    const cards = continueCards()
    return `<div class="page"><div class="page-head"><h1>Continue watching</h1></div>
      ${cards.length ? `<div class="grid">${cards.join('')}</div>` : '<div class="empty">Nothing here yet. Start an episode and it shows up here.</div>'}</div>`
  },

  async anime (params, id) {
    const m = (await detailQuery(id)).Media
    if (m.isAdult && !adultOn()) return kuro.mobile
      ? '<div class="page"><div class="empty">This title is unavailable in the Android catalog.</div></div>'
      : '<div class="page"><div class="empty">This title is 18+. Turn on 18+ content in Settings to see it.<br><br><a class="btn sm" href="#/settings">Settings</a></div></div>'
    const aired = airedEps(m)
    const thumbs = {}
    for (const e of m.streamingEpisodes || []) { const n = /(?:Episode|Ep\.?)\s*(\d+)/i.exec(e.title)?.[1]; if (n && !thumbs[n]) thumbs[n] = e }
    const total = Math.max(aired, m.episodes || 0)
    const p = progress.get(m.id)
    const resume = p ? (p.d && p.t / p.d > 0.9 ? Math.min(p.ep + 1, aired) : p.ep) : 1
    const eps = Array.from({ length: Math.min(total, 2000) }, (_, i) => {
      const n = i + 1; const th = thumbs[n]; const w = progress.ep(m.id, n)
      const name = th ? th.title.replace(/^(?:Episode|Ep\.?)\s*\d+\s*[-:.]?\s*/i, '') : `Episode ${n}`
      return `<button class="ep${w > 0.9 ? ' watched' : ''}${n > aired ? ' upcoming' : ''}" data-ep="${n}" style="--i:${Math.min(i, 30)}">
        <div class="ep-thumb">${th ? `<img loading="lazy" alt="" src="${esc(th.thumbnail)}">` : `<span class="num">${n}</span>`}<span class="playic">${icon('play')}</span>
        ${w > 0 && w <= 0.9 ? `<span class="card-prog"><i style="width:${Math.round(w * 100)}%"></i></span>` : ''}</div>
        <div class="ep-body"><div class="ep-n">Episode ${n}${n > aired ? ' · not aired' : ''}</div><div class="ep-t">${esc(name)}</div></div></button>`
    })
    const rel = m.relations.edges.filter(e => e.node.type === 'ANIME' && (adultOn() || !e.node.isAdult)).map((e, i) => card(e.node, i, { meta: e.relationType.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase()) }))
    const recs = m.recommendations.nodes.map(n => n.mediaRecommendation).filter(r => r && (adultOn() || !r.isAdult)).map(card)
    const air = m.nextAiringEpisode && new Date(m.nextAiringEpisode.airingAt * 1000)
    detailCache.set(m.id, m)
    return `<div style="--c:${esc(m.coverImage?.color || '#ffffff')}">
      <div class="banner${m.bannerImage ? '' : ' none'}">${m.bannerImage ? `<img alt="" src="${esc(m.bannerImage)}">` : ''}</div>
      <div class="page flush">
        <div class="detail">
          <div><div class="poster" style="--c:${esc(m.coverImage?.color || '#fff')}"><img alt="" src="${esc(m.coverImage?.extraLarge)}"></div></div>
          <div class="detail-info">
            <h1>${esc(title(m))}</h1>
            <div class="alt-title">${esc([m.title.romaji, m.title.native].filter(t => t && t !== title(m)).join('  ·  '))}</div>
            <div class="chips">
              ${m.averageScore ? `<span class="chip">${icon('star')}${m.averageScore / 10}</span>` : ''}
              ${[FORMAT[m.format], m.season && `${m.season[0] + m.season.slice(1).toLowerCase()} ${m.seasonYear}`, m.episodes && `${m.episodes} episodes`, m.duration && `${m.duration} min`, m.studios.nodes[0]?.name, m.status && m.status.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase())].filter(Boolean).map(x => `<span class="chip">${esc(x)}</span>`).join('')}
              ${m.genres.map(g => `<span class="chip dim">${esc(g)}</span>`).join('')}
            </div>
            <div class="desc" id="desc">${esc(plain(m.description)) || 'No description.'}</div>
            <div class="btns">
              <button class="btn primary" data-ep="${resume}">${icon('play')}${p ? 'Continue' : 'Play'} · Episode ${resume}</button>
              ${air ? `<span class="chip" style="height:44px;padding:0 18px">Episode ${m.nextAiringEpisode.episode} airs ${esc(air.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))} ${esc(air.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }))}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="section-title"><h2>Episodes</h2><span class="muted">${aired} available</span></div>
        ${party.isGuest() ? `<div class="party-hint">${icon('users')}You're in a watch party. Clicking an episode suggests it to the host.</div>` : ''}
        <div class="eps">${eps.join('')}</div>
        ${rel.length ? '<div style="height:52px"></div>' + row('Related', rel) : ''}
        ${recs.length ? row('More like this', recs) : ''}
      </div></div>`
  },

  async settings () {
    const list = await kuro.sources.list()
    const sw = (k, label, sub) => `<div class="set"><div class="set-l"><b>${label}</b><span>${sub}</span></div><button class="switch" role="switch" data-set="${k}" aria-checked="${settings.get(k)}" aria-label="${label}"></button></div>`
    return `<div class="page"><div class="page-head"><h1>Settings</h1></div>
      ${await themeSettings()}
      ${kuro.mobile ? '' : `<div class="set-group"><h2>Content</h2>
        <div class="set"><div class="set-l"><b>18+ content</b><span>Show adult titles (hentai and other explicit anime) in browsing and search. Off by default.</span></div><button class="switch" role="switch" id="adult-switch" aria-checked="${adultOn()}" aria-label="18+ content"></button></div>
      </div>`}
      <div class="set-group"><h2>Plugins</h2>
        ${sw('party', 'Watch party', 'Rooms with codes, host-controlled sync, suggestions, chat, reactions and voice')}
      </div>
      <div class="set-group"><h2>Sources</h2>
        ${list.length ? list.map(s => `<div class="set"><div class="set-l"><b class="${s.error ? '' : 'src-ok'}">${esc(s.name)}</b><span>${esc(s.file)}</span>${s.error ? `<div class="src-err">${esc(s.error)}</div>` : ''}</div></div>`).join('') : '<div class="set"><div class="set-l"><b>No sources installed</b><span>Kuro ships without sources. Drop source plugins into the sources folder, then reload.</span></div></div>'}
        <div class="btns" style="margin:14px 0 18px"><button class="btn sm" id="src-open">${icon('folder')}Open sources folder</button><button class="btn sm" id="src-reload">Reload sources</button></div>
        <pre class="code">// &lt;sources folder&gt;/my-source.js  (ES module, runs in the app's Node process)
export default {
  name: 'My Source',
  // query: { titles: string[], episode: number, anilistId, malId, episodes, format }
  async search (query) {
    // link: magnet, .torrent URL or info hash · size in bytes
    return [{ title, link, seeders, leechers, size, date }]
  }
}</pre>
      </div>
      <div class="set-group"><h2>Playback</h2>
        ${kuro.presence ? sw('discordPresence', 'Discord Rich Presence', 'Show Kuro in Discord from launch and update your activity during playback') : ''}
        ${sw('autoplaySource', 'Auto-pick best source', 'Start the source with the most seeders right away')}
        ${sw('autoplayNext', 'Autoplay next episode', 'Continue with the next episode when one ends')}
        <div class="set"><div class="set-l"><b>Subtitle language</b><span>ISO 639-2 code picked first when a file has several tracks</span></div><input class="field" id="sublang" style="width:90px" value="${esc(settings.get('subLang'))}" spellcheck="false"></div>
      </div>
      <div class="set-group"><h2>Data</h2>
        <div class="set"><div class="set-l"><b>Watch history</b><span>Continue watching and episode progress, stored on this PC only</span></div><button class="btn sm" id="clear-hist">Clear</button></div>
      </div></div>`
  }
}
const detailCache = new Map()

// ---------------- router ----------------
let navId = 0
async function route () {
  const id = ++navId
  const [path, qs] = (location.hash.slice(2) || 'home').split('?')
  const [name, arg] = path.split('/')
  const view = views[name] || views.home
  const lb = $('#loadbar'); lb.className = 'loadbar'; void lb.offsetWidth; lb.classList.add('on')
  const isFirst = !$('#view').firstChild
  if (isFirst && name === 'home') $('#view').innerHTML = `<div class="page" style="padding-top:120px">${skeletonRow().repeat(3)}</div>`
  let html
  try { html = await view(new URLSearchParams(qs), arg) } catch (e) {
    html = `<div class="page"><div class="empty">Could not load: ${esc(e.message)}<br><br><button class="btn sm" data-retry>Retry</button></div></div>`
  }
  lb.classList.replace('on', 'done')
  if (id !== navId) return
  const swap = () => {
    clearInterval(heroTimer)
    document.documentElement.dataset.route = views[name] ? name : 'home'
    const v = $('#view'); v.innerHTML = html
    if (!(name === 'search' && qs)) v.scrollTo({ top: 0, behavior: 'instant' })
    bind(name)
  }
  const keepFocus = name === 'search' && document.activeElement?.id === 'q'
  if (document.startViewTransition && !keepFocus && !isFirst) document.startViewTransition(swap)
  else swap()
  $$('.side [data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === name))
  moveIndicator()
}
function moveIndicator () {
  const a = $('.side a.active'); const ind = $('#nav-ind')
  if (!a) { ind.style.opacity = 0; return }
  ind.style.opacity = 1; ind.style.transform = `translateY(${a.offsetTop + 12}px)`
}

function bind (name) {
  const v = $('#view')
  $$('.rail', v).forEach(r => {
    const row = r.parentElement
    row.querySelector('.prev').onclick = () => r.scrollBy({ left: -r.clientWidth * 0.85 })
    row.querySelector('.next').onclick = () => r.scrollBy({ left: r.clientWidth * 0.85 })
  })
  if (name === 'home' || !name) {
    const slides = $$('.hero-slide', v); const dots = $$('[data-dot]', v); let cur = 0
    const show = i => { cur = i; slides.forEach((s, j) => s.classList.toggle('on', j === i)); dots.forEach((d, j) => d.classList.toggle('on', j === i)) }
    const start = () => { clearInterval(heroTimer); heroTimer = setInterval(() => !document.hidden && show((cur + 1) % slides.length), 9000) }
    dots.forEach(d => { d.onclick = () => { show(Number(d.dataset.dot)); start() } })
    if (slides.length > 1) start()
  }
  if (name === 'search') {
    const q = $('#q', v); q.focus(); q.setSelectionRange(q.value.length, q.value.length)
    // update only the results while typing (re-rendering the page would replace the input and eat keystrokes);
    // replaceState keeps the URL in sync without firing hashchange
    q.oninput = () => {
      clearTimeout(q.t)
      q.t = setTimeout(async () => {
        const term = q.value.trim()
        history.replaceState(null, '', term ? `#/search?q=${encodeURIComponent(term)}` : '#/search')
        try {
          const html = await searchResults(term)
          if (q.value.trim() === term) $('#search-results', v).innerHTML = html
        } catch (e) { $('#search-results', v).innerHTML = `<div class="empty">Could not search: ${esc(e.message)}</div>` }
      }, 350)
    }
  }
  if (name === 'anime') {
    $('#desc', v)?.addEventListener('click', e => e.currentTarget.classList.toggle('open')) // absent on the 18+ blocked page
  }
  if (name === 'settings') {
    $$('[data-set]', v).forEach(b => {
      b.onclick = () => {
        const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on); settings.set(b.dataset.set, on)
        if (b.dataset.set === 'party') setPartyEnabled(on)
        if (b.dataset.set === 'discordPresence') setDiscordPresence(on)
      }
    })
    $('#adult-switch', v)?.addEventListener('click', e => {
      const sw = e.currentTarget
      if (adultOn()) { settings.set('adult', false); sw.setAttribute('aria-checked', false); return toast('18+ content hidden') }
      const { el, close } = modal(`<h2>Show 18+ content?</h2><p>This shows explicit adult anime (nudity and sex) in browsing, search and recommendations. Only turn it on if you're 18 or older.</p>
        <div class="btns"><button class="btn sm" data-close>Cancel</button><button class="btn sm primary" id="adult-yes">I'm 18 or older</button></div>`)
      $('#adult-yes', el).onclick = () => { settings.set('adult', true); sw.setAttribute('aria-checked', true); close(); toast('18+ content on') }
    })
    bindThemes(v)
    $('#sublang', v).onchange = e => settings.set('subLang', e.target.value.trim().toLowerCase())
    $('#src-open', v).onclick = () => kuro.sources.open()
    $('#src-reload', v).onclick = async () => { await kuro.sources.list(); route(); toast('Sources reloaded') }
    $('#clear-hist', v).onclick = () => { progress.clear(); toast('Watch history cleared') }
  }
}

// global click handling for play buttons / episodes
document.addEventListener('click', async e => {
  const ep = e.target.closest('[data-ep]'); const play = e.target.closest('[data-play]')
  if (e.target.closest('[data-retry]')) route()
  else if (ep && $('#view').contains(ep)) {
    const id = Number(location.hash.split('/')[2]); const m = detailCache.get(id)
    if (m && party.isGuest()) party.suggest(m, Number(ep.dataset.ep))
    else if (m) watch({ media: m, episode: Number(ep.dataset.ep) })
  } else if (play) {
    const m = (await detailQuery(play.dataset.play)).Media; detailCache.set(m.id, m)
    const p = progress.get(m.id)
    watch({ media: m, episode: p ? (p.d && p.t / p.d > 0.9 ? Math.min(p.ep + 1, airedEps(m)) : p.ep) : 1 })
  }
})
// image fade-in (load doesn't bubble, so capture)
document.addEventListener('load', e => { if (e.target.tagName === 'IMG') e.target.classList.add('in') }, true)
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.style.visibility = 'hidden' }, true)

// open magnet / torrent / local file
$('#open-btn').onclick = () => {
  const { el, close } = modal(`<h2>Open</h2><p>Paste a magnet link or info hash, or open a .torrent or a video on this PC.</p>
    <input class="field" id="mag" placeholder="magnet:?xt=urn:btih:..." spellcheck="false">
    <div class="btns"><button class="btn sm" id="o-local">${icon('file')}Local video</button><button class="btn sm" id="o-tor">${icon('folder')}.torrent file</button><button class="btn sm primary" id="o-go">Stream</button></div>`)
  const mag = $('#mag', el); mag.focus()
  const go = () => { const v = mag.value.trim(); if (!v) return; close(); watch({ link: v }) }
  mag.onkeydown = e => e.key === 'Enter' && go()
  $('#o-go', el).onclick = go
  $('#o-local', el).onclick = async () => { const f = await kuro.local.open(); if (f) { close(); watch({ local: f }) } }
  $('#o-tor', el).onclick = async () => { close(); watch({ torrentFile: true }) }
}

// drop a video file anywhere to play it
document.addEventListener('dragover', e => e.preventDefault())
document.addEventListener('drop', async e => {
  e.preventDefault()
  const f = e.dataTransfer.files[0]
  if (!f || !/\.(mkv|mp4|webm|m4v|mov)$/i.test(f.name)) return toast('Drop an mkv, mp4 or webm file')
  watch({ local: { name: f.name, url: await kuro.local.url(kuro.local.pathFor(f)) } })
})

window.addEventListener('hashchange', route)
window.addEventListener('resize', moveIndicator)
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) $('#modal').hidden = true })
window.addEventListener('kuro:progress', () => { if (/^#\/(home|library|anime)|^$/.test(location.hash)) route() })
applyTheme()
route()
