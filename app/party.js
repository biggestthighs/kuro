// Watch party: serverless P2P rooms (WebRTC via Trystero; public Nostr relays only carry the encrypted handshake).
// Trust model: the room code embeds the host's userId, which Trystero verifies against the peer's signing key.
// Guests act only on messages from that verified host. The host validates and rate-limits everything guests send.
// Nothing received from a peer is ever executed or inserted as HTML (always esc()/textContent).
import { joinRoom, createUserIdentity } from './vendor/trystero.js'
import { $, $$, esc, icon, title, settings, toast, safeMagnet } from './util.js'
import { detailQuery } from './anilist.js'
import { watch, closePlayer } from './player.js'

const APP_ID = 'kuro-watch-party-v1'
const REACTS = ['😂', '😭', '💀', '❤️', '🔥', '😳', '🫠', '👀']
const B32 = 'abcdefghijklmnopqrstuvwxyz234567'
const CODE_RE = /^KURO-([a-z2-7]{10})-([0-9A-Za-z]{22})$/

const dock = $('#dock'); const body = $('#dock-body'); const video = $('#video')
let room = null; let A = {}
let me = null // { userId, isHost }
let host = null // { userId, peerId, name }
let code = ''; let limit = 4
let members = new Map() // userId -> { name, peer }
let queue = []; let now = null; let nowKey = ''
let chat = []
let mic = null; let micPeers = new Set(); let deaf = false
const streams = new Map() // userId -> MediaStream
let syncTimer, findTimer

// ---------------- validation ----------------
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null)
// strip control + bidi-override chars so names can't spoof or reorder text
const BAD = /[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g
const cleanName = s => (typeof s === 'string' && s.replace(BAD, '').trim().slice(0, 24)) || 'Anon'
const cleanText = s => (typeof s === 'string' ? s.replace(BAD, ' ').trim().slice(0, 400) : '')
const cleanCover = s => (typeof s === 'string' && /^https:\/\/s4\.anilist\.co\/[\w\-./]+$/.test(s) ? s : '')
const lastAt = new Map()
const allow = (key, ms) => { const t = Date.now(); if (t - (lastAt.get(key) || 0) < ms) return false; lastAt.set(key, t); return true }


// ---------------- room lifecycle ----------------
const randomSecret = () => [...crypto.getRandomValues(new Uint8Array(10))].map(b => B32[b & 31]).join('')
const myName = () => cleanName(settings.get('name') || 'Anon')

async function create (max) {
  const identity = await createUserIdentity()
  limit = max
  code = `KURO-${randomSecret()}-${identity.userId}`
  me = { userId: identity.userId, isHost: true }
  host = { userId: identity.userId, name: myName() }
  open(identity)
  sys('Party created. Share the code with your friends.')
}

async function join (c) {
  const m = CODE_RE.exec(c.trim())
  if (!m) return toast('That is not a valid party code')
  code = c.trim()
  host = { userId: m[2], peerId: null, name: 'Host' }
  me = { userId: null, isHost: false }
  open('none')
  sys('Looking for the host…')
  findTimer = setTimeout(() => { if (!host.peerId) sys("Still looking. Check the code, and make sure the host's app is open.") }, 25000)
}

function open (identity) {
  const [, secret, hostId] = CODE_RE.exec(code)
  room = joinRoom({ appId: APP_ID, password: code, identity, maxReceiveBytes: 64 * 1024 }, `${secret}-${hostId}`)
  room.getSelf().then(s => { me.userId = s.userId }).catch(() => {})
  const act = n => room.makeAction(n)
  A = { join: act('join'), state: act('state'), sync: act('sync'), chat: act('chat'), sug: act('suggest'), react: act('react'), kick: act('kick'), deny: act('deny') }
  room.onError(e => console.warn('[party]', e.code, e.message))
  room.onPeerStream((stream, ctx) => { streams.set(ctx.userId, stream); renderVoices() })
  if (me.isHost) hostHandlers(); else guestHandlers()
  render()
}

async function leave (reason) {
  clearTimeout(findTimer); clearInterval(syncTimer)
  if (me?.isHost === false) $('#player').classList.remove('guest')
  stopMic()
  try { await room?.leave() } catch {}
  room = null; me = null; host = null; code = ''; members = new Map(); queue = []; now = null; nowKey = ''; chat = []
  streams.clear(); renderVoices()
  render()
  if (reason) toast(reason)
}

const memberPeers = () => [...members.values()].map(m => m.peer)
const send = (a, data, target) => { if (room && (!Array.isArray(target) || target.length)) A[a].send(data, { target }).catch(() => {}) }

// ---------------- host ----------------
function hostHandlers () {
  A.join.onMessage((d, ctx) => {
    if (ctx.userId === me.userId || !allow('join' + ctx.userId, 1000)) return
    const existing = members.get(ctx.userId)
    if (!existing && members.size >= limit) return send('deny', { reason: 'full' }, ctx.peerId)
    members.set(ctx.userId, { name: cleanName(d?.name), peer: ctx.peerId })
    if (!existing) announce(`${cleanName(d?.name)} joined`)
    sendState(); sendSync(); offerMic()
  })
  A.chat.onMessage((d, ctx) => {
    const m = members.get(ctx.userId)
    if (!m || !allow('chat' + ctx.userId, 600)) return
    const text = cleanText(d?.text); if (!text) return
    addMsg(m.name, text)
    send('chat', { name: m.name, text }, memberPeers().filter(p => p !== ctx.peerId))
  })
  A.sug.onMessage(async (d, ctx) => {
    const m = members.get(ctx.userId)
    if (!m || !allow('sug' + ctx.userId, 2000) || queue.length >= 30) return
    const id = int(d?.anilistId, 1, 1e7); const ep = int(d?.episode, 1, 5000)
    if (!id || !ep || queue.some(q => q.anilistId === id && q.episode === ep)) return
    try {
      const media = (await detailQuery(id)).Media
      if (media.isAdult && settings.get('adult') !== true) return // host has 18+ off
      queue.push({ key: randomSecret(), anilistId: id, episode: ep, by: m.name, title: title(media), cover: cleanCover(media.coverImage?.large) })
      announce(`${m.name} suggested ${title(media)} · Episode ${ep}`)
      sendState(); render()
    } catch {}
  })
  A.react.onMessage((d, ctx) => {
    const m = members.get(ctx.userId); const k = int(d?.k, 0, REACTS.length - 1)
    if (!m || k == null || !allow('react' + ctx.userId, 300)) return
    floatReact(k, m.name)
    send('react', { k, name: m.name }, memberPeers().filter(p => p !== ctx.peerId))
  })
  room.onPeerLeave(ctx => {
    const m = members.get(ctx.userId)
    if (m && m.peer === ctx.peerId) { members.delete(ctx.userId); micPeers.delete(ctx.peerId); announce(`${m.name} left`); sendState() }
  })
  syncTimer = setInterval(sendSync, 2000)
}

const stateMsg = () => ({ v: 1, host: host.name, limit, members: [...members].map(([id, m]) => ({ id, peer: m.peer, name: m.name })), queue, now })
function sendState () { send('state', stateMsg(), memberPeers()); render() }
// a buffering host counts as paused, so guests wait instead of running ahead
function sendSync () { if (me?.isHost && now) send('sync', { key: nowKey, t: video.currentTime, paused: video.paused || video.readyState < 3 }, memberPeers()) }
function announce (text) { sys(text); send('chat', { sys: true, text }, memberPeers()) }

window.addEventListener('kuro:load', e => {
  if (!me?.isHost) return
  const d = e.detail; const magnet = safeMagnet(d.magnet)
  if (!magnet) { now = null; nowKey = ''; announce("The host is playing a local file, which can't be shared"); return sendState() }
  now = { anilistId: d.media?.id ?? null, episode: d.episode ?? null, magnet, fileIndex: d.fileIndex, name: cleanText(d.name).slice(0, 200) }
  nowKey = `${magnet.slice(20, 60)}:${d.fileIndex}`
  queue = queue.filter(q => !(q.anilistId === now.anilistId && q.episode === now.episode))
  announce(`Now playing: ${d.media ? `${title(d.media)} · Episode ${d.episode}` : now.name}`)
  sendState()
})
window.addEventListener('kuro:close', () => { if (me?.isHost && now) { now = null; nowKey = ''; sendState() } })
for (const ev of ['play', 'pause', 'seeked', 'waiting', 'playing']) video.addEventListener(ev, () => sendSync())

// ---------------- guest ----------------
function guestHandlers () {
  const fromHost = fn => (d, ctx) => { if (ctx.userId === host.userId) fn(d, ctx) }
  room.onPeerJoin(ctx => {
    if (ctx.userId !== host.userId) return
    host.peerId = ctx.peerId
    send('join', { name: myName() }, ctx.peerId)
  })
  room.onPeerLeave(ctx => { if (ctx.userId === host.userId && ctx.peerId === host.peerId) { host.peerId = null; sys('The host disconnected. Waiting for them to come back…') } })
  A.state.onMessage(fromHost(d => {
    if (!d || typeof d !== 'object') return
    const first = !members.size && !host.joined
    host.joined = true; clearTimeout(findTimer)
    host.name = cleanName(d.host); limit = int(d.limit, 1, 10) || limit
    members = new Map((Array.isArray(d.members) ? d.members.slice(0, 12) : []).filter(m => typeof m?.id === 'string' && typeof m?.peer === 'string').map(m => [m.id.slice(0, 64), { name: cleanName(m.name), peer: m.peer.slice(0, 64) }]))
    queue = (Array.isArray(d.queue) ? d.queue.slice(0, 30) : []).map(q => ({ key: String(q?.key).slice(0, 16), anilistId: int(q?.anilistId, 1, 1e7), episode: int(q?.episode, 1, 5000), by: cleanName(q?.by), title: cleanText(q?.title).slice(0, 200), cover: cleanCover(q?.cover) })).filter(q => q.anilistId && q.episode)
    if (first) sys(`Joined ${host.name}'s party`)
    const n = d.now && safeMagnet(d.now.magnet) ? { anilistId: int(d.now.anilistId, 1, 1e7), episode: int(d.now.episode, 1, 5000), magnet: safeMagnet(d.now.magnet), fileIndex: int(d.now.fileIndex, 0, 1e5), name: cleanText(d.now.name).slice(0, 200) } : null
    const key = n ? `${n.magnet.slice(20, 60)}:${n.fileIndex}` : ''
    if (key !== nowKey) { now = n; nowKey = key; startNow() }
    offerMic(); renderVoices(); render()
  }))
  A.sync.onMessage(fromHost(d => {
    if (!d || d.key !== nowKey || typeof d.t !== 'number' || !isFinite(d.t) || $('#player').hidden || video.readyState < 1) return
    const target = d.t + (d.paused ? 0 : 0.3)
    if (!video.seeking && Math.abs(video.currentTime - target) > 1.5) video.currentTime = target
    if (d.paused && !video.paused) video.pause()
    if (!d.paused && video.paused) video.play().catch(() => {})
  }))
  A.chat.onMessage(fromHost(d => (d?.sys ? sys(cleanText(d.text)) : addMsg(cleanName(d?.name), cleanText(d?.text)))))
  A.react.onMessage(fromHost(d => { const k = int(d?.k, 0, REACTS.length - 1); if (k != null) floatReact(k, cleanName(d?.name)) }))
  A.kick.onMessage(fromHost(() => leave('The host removed you from the party')))
  A.deny.onMessage(fromHost(() => leave('That party is full')))
}

async function startNow () {
  if (!now) { if (!$('#player').hidden && $('#player').classList.contains('guest')) closePlayer(); return }
  let media = null
  if (now.anilistId) try { media = (await detailQuery(now.anilistId)).Media } catch {}
  // checked against AniList ourselves, so a host can't slip an 18+ title past a guest who has it off
  if (media?.isAdult && settings.get('adult') !== true) return sys('The host is playing an 18+ title. Turn on 18+ content in Settings to watch along, then press Rejoin stream.')
  watch({ media, episode: now.episode, link: now.magnet, fileIndex: now.fileIndex, guest: true })
}

export const party = {
  isGuest: () => !!room && me?.isHost === false,
  suggest (media, episode) {
    if (!host?.peerId) return toast('Not connected to the host yet')
    send('sug', { anilistId: media.id, episode }, host.peerId)
    toast(`Suggested ${title(media)} · Episode ${episode} to ${host.name}`)
  }
}

// ---------------- voice ----------------
const voiceAllowed = uid => (me?.isHost ? members.has(uid) : uid === host?.userId || members.has(uid))
function offerMic () {
  if (!mic || !room) return
  const peers = me.isHost ? memberPeers() : [host.peerId, ...memberPeers()].filter(Boolean)
  const fresh = peers.filter(p => !micPeers.has(p))
  if (fresh.length) { room.addStream(mic, { target: fresh }).catch(() => {}); fresh.forEach(p => micPeers.add(p)) }
}
async function toggleMic () {
  if (mic) { stopMic(); return render() }
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
    micPeers = new Set(); offerMic()
  } catch { toast('Microphone access was blocked') }
  render()
}
function stopMic () {
  if (!mic) return
  try { room?.removeStream(mic) } catch {}
  mic.getTracks().forEach(t => t.stop()); mic = null; micPeers = new Set()
}
function renderVoices () {
  const box = $('#voices')
  for (const [uid, stream] of streams) {
    let a = box.querySelector(`[data-uid="${CSS.escape(uid)}"]`)
    if (!voiceAllowed(uid) || !stream.active) { a?.remove(); continue }
    if (!a) { a = document.createElement('audio'); a.dataset.uid = uid; a.autoplay = true; box.append(a) }
    if (a.srcObject !== stream) a.srcObject = stream
    a.muted = deaf
  }
}

// ---------------- chat / reactions ----------------
function addMsg (name, text, isSys) {
  if (!text) return
  chat.push({ name, text, sys: isSys }); if (chat.length > 200) chat.shift()
  const log = $('#chat-log')
  if (log) {
    const el = document.createElement('div'); el.className = 'msg' + (isSys ? ' sys' : '')
    if (!isSys) { const b = document.createElement('b'); b.textContent = name; el.append(b) }
    el.append(text); log.append(el); log.scrollTop = log.scrollHeight
  }
  // show in the player when the dock is closed
  if (dock.hidden && !$('#player').hidden) {
    const f = document.createElement('div'); f.className = 'msg' + (isSys ? ' sys' : '')
    if (!isSys) { const b = document.createElement('b'); b.textContent = name; f.append(b) }
    f.append(text); $('#feed').append(f)
    setTimeout(() => f.classList.add('gone'), 6000); setTimeout(() => f.remove(), 6700)
    while ($('#feed').children.length > 4) $('#feed').firstChild.remove()
  }
}
const sys = text => addMsg('', text, true)

function sendChat () {
  const inp = $('#chat-text'); const text = cleanText(inp.value)
  if (!text || !room) return
  inp.value = ''
  if (me.isHost) { addMsg(host.name, text); send('chat', { name: host.name, text }, memberPeers()) } else if (host.peerId) { addMsg(myName(), text); send('chat', { text }, host.peerId) } else toast('Not connected to the host yet')
}

function floatReact (k, name) {
  const el = document.createElement('div'); el.className = 'floater'
  el.style.left = 8 + Math.random() * 80 + '%'
  el.style.setProperty('--dx', (Math.random() * 120 - 60).toFixed(0) + 'px')
  el.style.setProperty('--rot', (Math.random() * 40 - 20).toFixed(0) + 'deg')
  el.textContent = REACTS[k]
  if (name) { const s = document.createElement('small'); s.textContent = name; el.append(s) }
  $('#react-layer').append(el); setTimeout(() => el.remove(), 2900)
}
function react (k) {
  if (!room || !allow('myreact', 250)) return
  floatReact(k, me.isHost ? host.name : myName())
  if (me.isHost) send('react', { k, name: host.name }, memberPeers()); else if (host.peerId) send('react', { k }, host.peerId)
}

// ---------------- dock UI ----------------
const hue = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)
const avatar = name => `<span class="avatar" style="background:hsl(${hue(name)} 70% 75%)">${esc(name[0]?.toUpperCase() || '?')}</span>`

function render () {
  $('#party-btn').querySelector('.party-dot')?.remove()
  if (room) $('#party-btn').insertAdjacentHTML('beforeend', '<span class="party-dot"></span>')
  if (!room) {
    body.classList.remove('chatting')
    body.innerHTML = `<div><h4>Your name</h4><input class="field" id="pd-name" maxlength="24" spellcheck="false" value="${esc(myName())}"></div>
      <div><h4>Host a party</h4><label class="lbl" for="pd-limit">How many friends can join</label>
        <select class="field" id="pd-limit">${[1, 2, 3, 4, 5, 6, 8, 10].map(n => `<option value="${n}"${n === 4 ? ' selected' : ''}>${n} ${n === 1 ? 'friend' : 'friends'}</option>`).join('')}</select>
        <button class="btn primary" id="pd-create">${icon('users')}Create room</button></div>
      <div class="or">or</div>
      <div><h4>Join a party</h4><input class="field" id="pd-code" placeholder="KURO-…" spellcheck="false"><button class="btn" id="pd-join">Join</button></div>
      <p class="note">You connect directly to the other people in the party (peer to peer), so they can see your IP address, the same way torrent peers can. Only share codes with people you trust.</p>`
    $('#pd-name').onchange = e => settings.set('name', cleanName(e.target.value))
    $('#pd-create').onclick = () => { settings.set('name', cleanName($('#pd-name').value)); create(Number($('#pd-limit').value)) }
    $('#pd-join').onclick = () => { settings.set('name', cleanName($('#pd-name').value)); join($('#pd-code').value) }
    $('#pd-code').onkeydown = e => e.key === 'Enter' && $('#pd-join').click()
    return
  }
  if (!$('#pd-main')) {
    body.classList.add('chatting')
    body.innerHTML = `<div id="pd-main" class="pd-main"></div>
      <div><h4>React</h4><div class="reacts">${REACTS.map((r, i) => `<button data-react="${i}" title="React">${r}</button>`).join('')}</div></div>
      <div class="chat"><h4>Chat</h4><div class="chat-log" id="chat-log"></div>
        <div class="chat-in"><input class="field" id="chat-text" maxlength="400" placeholder="Say something" spellcheck="false"><button class="icon-btn" id="chat-send" title="Send">${icon('send')}</button></div></div>`
    const history = chat; chat = []; history.forEach(x => addMsg(x.name, x.text, x.sys))
    $$('[data-react]', body).forEach(b => { b.onclick = () => react(Number(b.dataset.react)) })
    $('#chat-send').onclick = sendChat
    $('#chat-text').onkeydown = e => { if (e.key === 'Enter') sendChat(); e.stopPropagation() }
  }
  const people = [`<div class="member">${avatar(host.name)}<span class="nm">${esc(host.name)}</span><span class="tag">host</span></div>`]
    .concat([...members].map(([id, m]) => `<div class="member">${avatar(m.name)}<span class="nm">${esc(m.name)}${id === me.userId ? ' (you)' : ''}</span>${me.isHost ? `<button class="icon-btn" data-kick="${esc(id)}" title="Remove">${icon('x')}</button>` : ''}</div>`))
  const q = queue.map(s => `<div class="q-item">${s.cover ? `<img alt="" src="${esc(s.cover)}">` : ''}<div class="q-t"><b>${esc(s.title)}</b><span>Episode ${s.episode} · ${esc(s.by)}</span></div>
      ${me.isHost ? `<button class="icon-btn" data-qplay="${esc(s.key)}" title="Play">${icon('play')}</button><button class="icon-btn" data-qdrop="${esc(s.key)}" title="Dismiss">${icon('x')}</button>` : ''}</div>`).join('')
  $('#pd-main').innerHTML = `
    ${me.isHost ? `<div><h4>Room code</h4><div class="codebox"><code>${esc(code)}</code><button class="icon-btn" id="pd-copy" title="Copy">${icon('copy')}</button></div></div>` : ''}
    <div><h4>People · ${members.size + 1}/${limit + 1}</h4>${people.join('')}${!me.isHost && !host.joined ? '<p class="note">Connecting to the host…</p>' : ''}</div>
    <div><h4>Voice</h4><div class="voice-row"><button class="btn sm${mic ? ' live' : ''}" id="pd-mic">${icon(mic ? 'mic' : 'micoff')}${mic ? 'Mic on' : 'Join voice'}</button><button class="btn sm${deaf ? ' live' : ''}" id="pd-deaf">${icon('headphones')}${deaf ? 'Deafened' : 'Deafen'}</button></div></div>
    ${now ? `<div><h4>Now playing</h4><p class="note">${esc(now.name || 'Episode ' + now.episode)}</p>${!me.isHost ? '<button class="btn sm" id="pd-rejoin">Rejoin stream</button>' : ''}</div>` : ''}
    <div><h4>Suggestions</h4>${q || `<p class="note">${me.isHost ? 'Nothing yet. Friends can open any anime and click an episode to suggest it.' : 'Open any anime and click an episode to suggest it to the host.'}</p>`}</div>
    <button class="btn sm" id="pd-leave">${me.isHost ? 'End party' : 'Leave party'}</button>`
  const main = $('#pd-main')
  $('#pd-copy', main)?.addEventListener('click', () => navigator.clipboard.writeText(code).then(() => toast('Code copied')))
  $('#pd-mic', main).onclick = toggleMic
  $('#pd-deaf', main).onclick = () => { deaf = !deaf; renderVoices(); render() }
  $('#pd-leave', main).onclick = () => leave()
  $('#pd-rejoin', main)?.addEventListener('click', startNow)
  $$('[data-kick]', main).forEach(b => { b.onclick = () => { const m = members.get(b.dataset.kick); if (!m) return; send('kick', {}, m.peer); members.delete(b.dataset.kick); announce(`${m.name} was removed`); sendState() } })
  $$('[data-qplay]', main).forEach(b => {
    b.onclick = async () => {
      const s = queue.find(x => x.key === b.dataset.qplay); if (!s) return
      const media = (await detailQuery(s.anilistId)).Media
      watch({ media, episode: s.episode })
    }
  })
  $$('[data-qdrop]', main).forEach(b => { b.onclick = () => { queue = queue.filter(x => x.key !== b.dataset.qdrop); sendState() } })
}

const toggleDock = () => { dock.hidden = !dock.hidden; if (!dock.hidden) render() }
$('#party-btn').onclick = toggleDock
$('#p-party').onclick = toggleDock
$('#dock-close').onclick = () => { dock.hidden = true }
window.addEventListener('beforeunload', () => { room?.leave() })
export function setPartyEnabled (on) {
  $('#party-btn').style.display = on ? '' : 'none'
  $('#p-party').style.display = on ? '' : 'none'
  if (!on) { dock.hidden = true; if (room) leave() }
}
setPartyEnabled(settings.get('party') !== false)
