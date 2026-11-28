import { $, $$, esc, icon, settings } from './util.js'
import { setEffect, refreshEffect } from './effects.js'

const style = document.createElement('style')
style.id = 'theme'
document.head.append(style)
// apply the last theme synchronously so there's no flash of the default on startup
try { style.textContent = localStorage.getItem('kuro.themeCss') || '' } catch {}

let themes = []
const set = t => {
  style.textContent = t.css
  document.documentElement.dataset.theme = t.id
  setEffect(t.effect)
  try { localStorage.setItem('kuro.themeCss', t.css) } catch {}
}

export async function applyTheme (id) {
  themes = await kuro.themes.list()
  const t = themes.find(x => x.id === id) || themes.find(x => x.id === settings.get('theme')) || themes[0]
  if (!t) return
  if (id && t.id !== document.documentElement.dataset.theme && document.startViewTransition) document.startViewTransition(() => set(t))
  else set(t)
  settings.set('theme', t.id)
}

export async function themeSettings () {
  themes = await kuro.themes.list()
  const cur = settings.get('theme') || 'kuro'
  return `<div class="set-group"><h2>Appearance</h2>
    <div class="themes">${themes.map(t => {
      const [a = '#fff', b = a, c = b] = t.colors
      return `<button class="theme-card${t.id === cur ? ' on' : ''}" data-theme="${esc(t.id)}" style="--a:${esc(a)};--b:${esc(b)};--c:${esc(c)}">
        <div class="theme-prev">${t.logo ? `<img src="${esc(t.logo)}" alt="">` : ''}<i></i><i></i><i></i><i></i></div>
        <div class="theme-body"><b>${esc(t.name)}</b><span>${esc(t.description || (t.id.startsWith('user:') ? 'Your theme' : ''))}</span></div></button>`
    }).join('')}</div>
    <div class="set"><div class="set-l"><b>Theme effects</b><span>Falling petals, sparkles, paw prints and kisses (they pause while you watch)</span></div><button class="switch" role="switch" data-set="effects" aria-checked="${settings.get('effects') !== false}" aria-label="Theme effects"></button></div>
    <div class="btns"><button class="btn sm" id="theme-open">${icon('folder')}Open themes folder</button></div>
    <p class="note" style="margin-top:10px">Themes are plain CSS files. Copy one of the built-ins from the app's <code>app/themes</code> folder, change the colors, and drop it in the themes folder. Themes can't run code, and remote images or fonts in them are blocked.</p>
  </div>`
}

export function bindThemes (v) {
  $$('[data-theme]', v).forEach(b => {
    b.onclick = async () => {
      await applyTheme(b.dataset.theme)
      $$('[data-theme]', v).forEach(x => x.classList.toggle('on', x === b))
    }
  })
  $('#theme-open', v).onclick = () => kuro.themes.open()
  $('[data-set="effects"]', v).addEventListener('click', () => setTimeout(refreshEffect))
}
