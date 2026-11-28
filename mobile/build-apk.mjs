// Build the signed release APK into mobile/Kuro.apk. Expects JAVA_HOME (JDK 21) and the Android SDK
// (ANDROID_HOME, or sdk.dir in android/local.properties). Run after `npm run sync`.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const android = path.join(here, 'android')
const gradlew = path.join(android, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')
const r = spawnSync(`"${gradlew}"`, ['assembleRelease', '--console=plain'], { cwd: android, stdio: 'inherit', shell: true })
if (r.status !== 0) process.exit(r.status || 1)
const out = path.join(android, 'app', 'build', 'outputs', 'apk', 'release')
const apk = fs.readdirSync(out).find(f => f.endsWith('.apk'))
if (!apk) throw new Error('no APK produced in ' + out)
if (apk.includes('unsigned')) console.warn('warning: APK is unsigned (no android/keystore.properties); phones will refuse to install it')
fs.copyFileSync(path.join(out, apk), path.join(here, 'Kuro.apk'))
console.log('built', path.join(here, 'Kuro.apk'), (fs.statSync(path.join(here, 'Kuro.apk')).size / 1024 / 1024).toFixed(1), 'MB')
