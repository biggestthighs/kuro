// Assemble mobile/www for Capacitor: the shared desktop UI (../app), a themes manifest, the Android bridge
// (kuro-shim.js) and the bundled Node backend (www/nodejs) that nodejs-mobile runs on the phone.
// Run `node build.js` in the repo root first (it builds app/vendor).
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { listThemes } from '../shared.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const www = path.join(here, 'www')
if (!fs.existsSync(path.join(root, 'app', 'vendor', 'jassub.js'))) throw new Error('run `node build.js` in the repo root first')

fs.rmSync(www, { recursive: true, force: true })
fs.cpSync(path.join(root, 'app'), www, { recursive: true })
fs.writeFileSync(path.join(www, 'themes.json'), JSON.stringify(listThemes(path.join(root, 'app', 'themes'))))

await build({ entryPoints: [path.join(here, 'src', 'shim.js')], bundle: true, format: 'iife', minify: true, target: 'es2020', outfile: path.join(www, 'kuro-shim.js'), logLevel: 'warning' })
const index = path.join(www, 'index.html')
fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace('<script type="module" src="app.js"></script>', '<script src="kuro-shim.js"></script>\n<script type="module" src="app.js"></script>'))

const nodeDir = path.join(www, 'nodejs')
await build({
  entryPoints: [path.join(here, 'src', 'node-main.mjs')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  outfile: path.join(nodeDir, 'main.mjs'),
  alias: { 'webrtc-polyfill': path.join(here, 'src', 'webrtc-stub.mjs') },
  // optional native addons with no Android build: their require() is wrapped in try/catch by the packages
  external: ['bridge', 'bufferutil', 'utf-8-validate', 'utp-native', 'fs-native-extensions', 'node-datachannel'],
  // CommonJS packages inside an ESM bundle still call require() for Node built-ins
  banner: { js: "import { createRequire as __kuroRequire } from 'node:module'; const require = __kuroRequire(import.meta.url);" },
  logLevel: 'warning'
})
fs.writeFileSync(path.join(nodeDir, 'package.json'), JSON.stringify({ name: 'kuro-node', version: '1.0.0', type: 'module', main: 'main.mjs' }, null, 2))
fs.cpSync(path.join(root, 'sources'), path.join(nodeDir, 'sources'), { recursive: true })
fs.writeFileSync(path.join(nodeDir, 'sources', 'package.json'), '{ "type": "module" }\n')
console.log('www ready:', (fs.statSync(path.join(nodeDir, 'main.mjs')).size / 1024 / 1024).toFixed(1), 'MB node bundle')
