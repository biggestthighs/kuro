// Theme effects. Trusted app code that a theme switches on with `@effect <name>` (themes themselves stay CSS-only).
// Everything pauses while the player is open or the window is hidden, and nothing runs with reduced motion.
import { $, settings } from './util.js'

const fx = $('#fx')
const top = Object.assign(document.createElement('div'), { id: 'fx-top' })
document.body.append(top)
const rand = (a, b) => a + Math.random() * (b - a)
const pick = a => a[Math.floor(Math.random() * a.length)]
const busy = () => document.hidden || !$('#player').hidden
let stop = null

function spawn (layer, cls, css, ms) {
  const el = document.createElement('i'); el.className = cls; el.style.cssText = css
  layer.append(el)
  if (ms) setTimeout(() => el.remove(), ms)
  return el
}

const EFFECTS = {
  // Motion values follow sakura.js by Jeroen Hammann (MIT): 10-14px petals, fall time = viewport height * 0.007 + 0..5 s,
  // a slow sideways "blow" over 10-30 s and a 2-4 s sway, one new petal every 300 ms. Colours sampled from petal photos.
  sakura () {
    const colors = [['#ffd9e3', '#ffeef3'], ['#ffc2d4', '#ffe3ec'], ['#f9a8c2', '#ffd6e2'], ['#fff3f6', '#ffdbe6']]
    const t = setInterval(() => {
      if (busy() || top.childElementCount > 48) return
      const h = rand(10, 15); const w = h - rand(0, 3.4)
      const fall = innerHeight * 0.007 + Math.round(rand(0, 5))
      const [c1, c2] = pick(colors)
      // like sakura.js, petals fall over the page (they never take clicks)
      const p = spawn(top, 'petal', `left:${rand(-100, innerWidth)}px;width:${w}px;height:${h}px;margin-top:${-rand(15, 35)}px;` +
        `border-radius:${rand(14, 23)}px ${rand(1, w / 4)}px;background:linear-gradient(120deg,${c1},${c2});` +
        `animation:petal-fall ${fall}s linear forwards, ${pick(['blow-soft-left', 'blow-medium-left', 'blow-soft-right', 'blow-medium-right'])} ${Math.max(fall, 30) - 20 + rand(0, 20)}s linear infinite, sway-${Math.floor(rand(0, 9))} ${rand(2, 4)}s linear infinite`)
      p.addEventListener('animationend', e => { if (e.animationName === 'petal-fall') p.remove() })
    }, 300)
    return () => clearInterval(t)
  },

  // little four-point twinkles in pink, baby blue and white
  sparkles () {
    const t = setInterval(() => {
      if (busy() || fx.childElementCount > 22) return
      const s = rand(8, 18)
      spawn(fx, 'sparkle', `left:${rand(0, innerWidth)}px;top:${rand(0, innerHeight)}px;width:${s}px;height:${s}px;background:${pick(['#ffafd7', '#9fd4ff', '#ffffff', '#ffd0e8'])};animation-duration:${rand(1.4, 2.6)}s`, 2700)
    }, 420)
    return () => clearInterval(t)
  },

  // a cat walked across your screen: paw prints follow the pointer, alternating left/right, pointing where it went
  paws () {
    let last = null; let dist = 0; let side = 1
    const onMove = e => {
      if (busy()) return
      if (!last) { last = { x: e.clientX, y: e.clientY }; return }
      const dx = e.clientX - last.x; const dy = e.clientY - last.y
      dist += Math.hypot(dx, dy); last = { x: e.clientX, y: e.clientY }
      if (dist < 64) return
      dist = 0; side = -side
      const a = Math.atan2(dy, dx)
      const ox = Math.cos(a + Math.PI / 2) * 9 * side; const oy = Math.sin(a + Math.PI / 2) * 9 * side
      spawn(fx, 'paw', `left:${e.clientX + ox - 9}px;top:${e.clientY + oy - 9}px;transform:rotate(${a + Math.PI / 2}rad)`, 1800)
    }
    addEventListener('pointermove', onMove)
    return () => removeEventListener('pointermove', onMove)
  },

  // click anywhere for a kiss: hearts burst out and a scribbled ":3" / "mwah" pops; slow hearts float in the back
  kisses () {
    const words = [':3', 'mwah', '>w<', 'hehe', ':3c', 'uwu']
    const onClick = e => {
      if (!$('#player').hidden || e.target.closest('input, textarea')) return
      for (let i = 0; i < 6; i++) {
        const a = rand(0, Math.PI * 2); const d = rand(40, 90)
        spawn(top, 'kiss-heart', `left:${e.clientX}px;top:${e.clientY}px;--tx:${Math.cos(a) * d}px;--ty:${Math.sin(a) * d - 20}px;--s:${rand(0.6, 1.2)}`, 900)
      }
      spawn(top, 'kiss-word', `left:${e.clientX}px;top:${e.clientY}px;--r:${rand(-14, 14)}deg`, 1100).textContent = pick(words)
    }
    const t = setInterval(() => {
      if (busy() || fx.childElementCount > 14) return
      spawn(fx, 'float-heart', `left:${rand(0, innerWidth)}px;--s:${rand(0.5, 1.3)};animation-duration:${rand(9, 16)}s`, 16500)
    }, 1300)
    addEventListener('click', onClick)
    return () => { removeEventListener('click', onClick); clearInterval(t) }
  }
}

let current = ''
export function setEffect (name) {
  current = name || ''
  stop?.(); stop = null
  fx.replaceChildren(); top.replaceChildren()
  if (EFFECTS[current] && settings.get('effects') !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches) stop = EFFECTS[current]()
}
export const refreshEffect = () => setEffect(current)
