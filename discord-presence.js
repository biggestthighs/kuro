import DiscordRPC from 'discord-rpc'

const APP_ID = '1576611282021261412'
const GITHUB = 'https://github.com/biggestthighs/kuro'
const GITHUB_BUTTON = { label: 'View on GitHub', url: GITHUB }
const BROWSING = { type: 3, details: 'Browsing anime', buttons: [GITHUB_BUTTON], instance: false }

function activityText (value, limit = 128) {
  return typeof value === 'string'
    ? [...value.replace(/[\x00-\x1f\x7f]/g, '').trim()].slice(0, limit).join('')
    : ''
}

function posterUrl (value) {
  if (typeof value !== 'string' || value.length > 300) return
  try {
    const url = new URL(value)
    if (url.origin === 'https://s4.anilist.co' && !url.username && !url.password) return url.href
  } catch {}
}

export function playbackActivity (value) {
  if (!value) return null
  const title = activityText(value.title)
  if (!title) return null
  const episode = Number.isSafeInteger(value.episode) && value.episode > 0 ? value.episode : null
  const season = Number.isSafeInteger(value.season) && value.season > 0 ? value.season : null
  const playback = value.movie === true ? 'Movie'
    : season && episode ? `S${season}E${episode}`
      : episode ? `Episode ${episode}` : ''
  const episodeTitle = activityText(value.episodeTitle)
  const poster = posterUrl(value.poster)
  const timestamps = value.paused !== true && Number.isSafeInteger(value.start) &&
    Number.isSafeInteger(value.end) && value.start > 0 && value.end > value.start &&
    value.end - value.start < 12 * 60 * 60 * 1000
    ? { start: value.start, end: value.end } : undefined
  return {
    type: 3,
    details: title,
    state: activityText([value.paused === true && 'Paused', playback, episodeTitle].filter(Boolean).join(' · ')) || 'Watching anime',
    ...(poster && { assets: { large_image: poster, large_text: title } }),
    ...(timestamps && { timestamps }),
    buttons: [GITHUB_BUTTON],
    instance: false
  }
}

export function createDiscordPresence (makeClient = () => new DiscordRPC.Client({ transport: 'ipc' })) {
  let client, timer
  let enabled = false
  let playback = null
  let desired = null
  let sent
  let running = false
  let closed = false

  function schedule () {
    if (closed || !desired || timer) return
    timer = setTimeout(() => { timer = undefined; void sync() }, 15000)
    timer.unref()
  }

  async function sync () {
    if (closed || running || (!desired && !client)) return
    running = true
    try {
      if (!client) {
        const next = makeClient()
        client = next
        next.once('disconnected', () => {
          if (client !== next) return
          client = undefined
          sent = undefined
          schedule()
        })
        await next.login({ clientId: APP_ID })
      }
      while (!closed && client && sent !== desired) {
        const current = desired
        const active = client
        try {
          await active.request('SET_ACTIVITY', { pid: process.pid, activity: current })
        } catch (error) {
          // Older desktop clients can reject the Watching activity type.
          if (!current || client !== active || !Number.isInteger(error.code)) throw error
          const { type, ...activity } = current
          await active.request('SET_ACTIVITY', { pid: process.pid, activity })
        }
        if (client === active) sent = current
      }
    } catch {
      const failed = client
      client = undefined
      sent = undefined
      try { await failed?.destroy() } catch {}
      schedule()
    } finally {
      running = false
    }
  }

  function refresh () {
    const next = enabled ? (playback ?? BROWSING) : null
    if (JSON.stringify(next) === JSON.stringify(desired)) return
    desired = next
    clearTimeout(timer)
    timer = undefined
    void sync()
  }

  return {
    setEnabled (value) {
      enabled = value === true
      refresh()
    },
    update (value) {
      playback = playbackActivity(value)
      refresh()
    },
    close () {
      closed = true
      clearTimeout(timer)
      if (client) void client.destroy().catch(() => {})
    }
  }
}
