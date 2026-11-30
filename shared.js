// Electron-free pieces shared by the desktop app (main.js) and the Android Node process (mobile/src/node-main.mjs).
import path from 'node:path'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import crypto from 'node:crypto'

// Themes are plain CSS (no code). User themes also get remote url()/@import stripped so they can't phone home.
export function listThemes (builtinDir, userDir) {
  const out = []
  for (const [dir, builtin] of [[builtinDir, true], [userDir, false]]) {
    if (!dir || !fs.existsSync(dir)) continue
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.css'))) {
      let css = fs.readFileSync(path.join(dir, f), 'utf8')
      if (!builtin) css = css.replace(/@import[^;]*;/gi, '').replace(/url\(\s*(['"]?)(?!data:)[^)]*\)/gi, 'none')
      const meta = k => (new RegExp(`@${k}\\s+([^\\n*]+)`).exec(css)?.[1] || '').trim()
      out.push({
        id: (builtin ? '' : 'user:') + f.slice(0, -4),
        name: meta('name') || f.slice(0, -4),
        description: meta('description'),
        colors: meta('colors').split(/\s+/).filter(c => /^#[0-9a-f]{3,8}$/i.test(c)).slice(0, 4),
        order: Number(meta('order')) || 99,
        effect: meta('effect'),
        logo: /^(themes\/assets\/[\w.-]+|logo\.svg)$/.test(meta('logo')) ? meta('logo') : '',
        css
      })
    }
  }
  return out.sort((a, b) => a.order - b.order)
}

// Built-in sources ({ 'nyaa.js': code }) are written into `dir` and updated with new app versions,
// but a file the user edited is never overwritten (bundled.json remembers the hash of what we wrote).
export function installBundled (dir, files) {
  fs.mkdirSync(dir, { recursive: true })
  const hash = s => crypto.createHash('sha256').update(s).digest('hex')
  const manifestPath = path.join(dir, 'bundled.json')
  let manifest = {}
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) } catch {}
  for (const [file, code] of Object.entries(files)) {
    const target = path.join(dir, file)
    const text = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null
    const current = text === null ? null : hash(text)
    // no record yet but same header line: an older copy we shipped before bundled.json existed
    const oursUnrecorded = !manifest[file] && text !== null && text.split('\n')[0] === code.split('\n')[0]
    if (current === null || ((current === manifest[file] || oursUnrecorded) && current !== hash(code))) {
      fs.writeFileSync(target, code)
      manifest[file] = hash(code)
    }
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
}

// Source plugins: ESM files in `dir`, plus the built-in ones from `bundledDir`.
export function readBundledSources (dir) {
  return Object.fromEntries(fs.readdirSync(dir)
    .filter(file => /\.[cm]?js$/.test(file))
    .map(file => [file, fs.readFileSync(path.join(dir, file), 'utf8')]))
}

export function createSources (dir, bundledDir) {
  fs.mkdirSync(dir, { recursive: true })
  if (!fs.existsSync(path.join(dir, 'package.json'))) fs.writeFileSync(path.join(dir, 'package.json'), '{ "type": "module" }\n')
  if (bundledDir && fs.existsSync(bundledDir)) {
    installBundled(dir, readBundledSources(bundledDir))
  }
  let sources = []
  async function list () {
    const next = [] // built locally: overlapping list() calls must not interleave into one array
    for (const f of fs.readdirSync(dir).filter(f => /\.m?js$/.test(f))) {
      try {
        const url = pathToFileURL(path.join(dir, f)).href + '?v=' + Date.now() // bust import cache on reload
        const mod = (await import(url)).default
        if (typeof mod?.search !== 'function') throw new Error('missing search()')
        next.push({ file: f, name: String(mod.name || f), search: mod.search })
      } catch (e) {
        next.push({ file: f, name: f, error: e.message })
      }
    }
    sources = next
    return sources.map(({ file, name, error }) => ({ file, name, error }))
  }
  async function search (query) {
    const results = await Promise.all(sources.filter(s => s.search).map(async s => {
      try {
        const found = await Promise.race([s.search(query), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000))])
        return (Array.isArray(found) ? found : []).filter(r => r && typeof r.link === 'string').map(r => ({
          title: String(r.title || r.link).slice(0, 300),
          link: r.link,
          seeders: Number(r.seeders) || 0,
          leechers: Number(r.leechers) || 0,
          size: Number(r.size) || 0,
          date: r.date ? String(r.date) : '',
          source: typeof r.source === 'string' ? r.source.slice(0, 80) : s.name,
          fileEpisode: Number.isSafeInteger(r.fileEpisode) && r.fileEpisode >= 0 ? r.fileEpisode : undefined
        }))
      } catch (e) {
        console.warn(`[source ${s.name}]`, e.message)
        return []
      }
    }))
    const hashes = new Map()
    return results.flat().sort((a, b) => b.seeders - a.seeders).filter(result => {
      if (!result.link.startsWith('magnet:?')) return true
      const hash = new URLSearchParams(result.link.slice(8)).get('xt')?.toLowerCase()
      if (!/^urn:btih:[a-f0-9]{40}$/.test(hash || '')) return true
      const previous = hashes.get(hash)
      if (previous) {
        previous.fileEpisode ??= result.fileEpisode
        return false
      }
      hashes.set(hash, result)
      return true
    })
  }
  return { dir, list, search }
}
