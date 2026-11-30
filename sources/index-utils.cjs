// Shared by the bundled index plugins. Android's Node may run without fetch.
async function getText (url, timeout = 15000) {
  const headers = { 'User-Agent': 'Mozilla/5.0 Kuro' }
  if (globalThis.fetch) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) })
    return res.ok ? res.text() : ''
  }
  const https = require('node:https')
  return new Promise(resolve => {
    const req = https.get(url, { headers, signal: AbortSignal.timeout(timeout) }, res => {
      if (res.statusCode !== 200) { res.resume(); return resolve('') }
      let body = ''
      res.setEncoding('utf8')
      res.on('data', chunk => { body += chunk })
      res.on('end', () => resolve(body))
      res.on('error', () => resolve(''))
    })
    req.on('error', () => resolve(''))
  })
}

function episodeOf (name) {
  const clean = name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
  const se = /S\d{1,2}E(\d{1,4})/i.exec(clean)
  if (se) return Number(se[1])
  const nums = [...clean.matchAll(/(?:^|[^a-z0-9])(?:e|ep|episode|#)?\s?(\d{1,4})(?:v\d)?(?=[^a-z0-9]|$)/gi)]
    .map(m => Number(m[1])).filter(n => ![480, 540, 576, 720, 1080, 1440, 2160, 264, 265].includes(n))
  return nums.length ? nums[nums.length - 1] : null
}

function seasonOf (name) {
  const match = /\bS(\d{1,2})(?=E\d|\b)|\b(\d{1,2})(?:st|nd|rd|th)\s+Season\b|\bSeason\s+(\d{1,2})\b/i.exec(name)
  return match ? Number(match[1] || match[2] || match[3]) : 1
}

module.exports = { getText, episodeOf, seasonOf }
