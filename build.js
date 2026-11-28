// Bundles JASSUB (subtitle renderer) for the renderer; it ships bare imports that browsers can't resolve.
import { build } from 'esbuild'
import { cpSync } from 'node:fs'

const src = 'node_modules/jassub/dist'
const out = 'app/vendor'
const opts = { bundle: true, format: 'esm', minify: true, logLevel: 'warning' }

await build({ ...opts, entryPoints: [`${src}/jassub.js`], outfile: `${out}/jassub.js` })
await build({ ...opts, entryPoints: [`${src}/worker/worker.js`], outfile: `${out}/worker/worker.js` })
// P2P rooms for watch parties (WebRTC, Nostr relays for signaling only)
await build({ ...opts, stdin: { contents: "export { joinRoom, createUserIdentity } from 'trystero'", resolveDir: '.' }, outfile: `${out}/trystero.js` })
cpSync(`${src}/wasm`, `${out}/wasm`, { recursive: true, filter: f => !/\.(map|d\.ts)$/.test(f) })
cpSync(`${src}/default.woff2`, `${out}/default.woff2`)
