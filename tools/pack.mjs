// Build Kuro.exe (`npm run dist`). Native .node addons are kept outside the asar so they can load.
// `npm run dist:public` leaves out third-party character art (not ours to redistribute) and writes to dist-public/.
import { packager } from '@electron/packager'

const isPublic = process.argv.includes('--public')
const outArg = process.argv.find(a => a.startsWith('--out='))?.slice(6) // e.g. while the normal build is running
export const THIRD_PARTY_ART = /^\/app\/themes\/assets\/(femboy-(logo|sticker|polaroid)|catboy-(logo|sticker)|boykisser-[\w-]+)\.\w+$/

const [path] = await packager({
  dir: '.',
  name: 'Kuro',
  executableName: 'Kuro',
  platform: 'win32',
  arch: 'x64',
  icon: 'build/icon.ico',
  out: outArg || (isPublic ? 'dist-public' : 'release'),
  overwrite: true,
  asar: { unpack: '**/*.node' },
  ignore: [/^\/(release[\w-]*|dist-public|tools|build|docs|mobile)($|\/)/, /^\/test\.js$/, /^\/README\.md$/, ...(isPublic ? [THIRD_PARTY_ART] : [])],
  win32metadata: { CompanyName: 'Kuro', FileDescription: 'Kuro', ProductName: 'Kuro', InternalName: 'Kuro', OriginalFilename: 'Kuro.exe' }
})
console.log('built', path)
