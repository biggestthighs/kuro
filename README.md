<p align="center"><img src="docs/logo.png" width="112" alt="Kuro logo: a winking white cat with a play-button nose"></p>

<h1 align="center">Kuro</h1>

<p align="center"><b>Anime streaming for Windows and Android with no accounts, no servers and no ads.</b><br>
Browse anything on AniList, stream episodes straight from torrents with proper anime subtitles, and watch together in private rooms.</p>

<p align="center"><img src="docs/home.png" alt="Kuro home screen: a big banner of a trending show above rows of posters" width="100%"></p>

> **Private repo.** This build includes the theme character art and a built-in Nyaa source, so it's for us only. Please don't re-upload it publicly.

---

## What is it?

Kuro turns torrents into a Netflix-style anime library.

- **Browse** with metadata from [AniList](https://anilist.co): trending, this season, all-time favourites, details, episode lists, related shows.
- **Stream** an episode while it downloads. There's no waiting for the whole file, and it's cleaned up when you're done.
- **Subtitles** render exactly how fansubbers made them: typesetting, signs, fonts and karaoke (libass).
- **Watch together** in rooms: the host controls playback, everyone stays in sync, and there's chat, reactions and voice.
- **Make it yours** with themes, from pure black to sakura petals falling across your screen.

Everything runs on your own device. There's no Kuro server, no login and no tracking.

## Install

Grab the files from the [latest release](../../releases/latest).

### Windows
1. Download **`Kuro-win-x64.zip`**, unzip it anywhere, and run **`Kuro.exe`**.
2. Windows SmartScreen may say it doesn't recognise the app, because it isn't code-signed. Click **More info → Run anyway**.

### Android
1. On your phone, open this repo's **Releases** page in your browser. You need to be signed in to GitHub, since the repo is private.
2. Download **`Kuro.apk`** and open it.
3. Android will ask to allow installing apps from your browser. Allow it, then tap **Install**.
4. Updates install over the old version. Your history and settings stay.

It runs on any 64-bit Android phone, which is basically every phone from the last several years.

## First steps

**1. Browse.** The home screen is ready to go. Search with the magnifier, and tap any show for its page and episodes.

**2. Press an episode.** Kuro comes with a **Nyaa** source built in. It finds a release for that episode, prefers single-episode files, picks the right season, and skips releases Kuro can't play. Then playback starts. The layers button in the player switches to a different release.

**3. Or bring your own.** The link button takes a magnet link, an info hash or a `.torrent` file. On Windows you can also drag any video onto the window.

## Features

### Streaming that just works
- Plays while downloading. The best-seeded result starts automatically.
- **Batch torrents** (a whole season in one torrent) play the right episode file automatically.
- Live speed, peers and progress in the corner while you watch.
- **Continue watching** remembers where you stopped and resumes there.

### Real anime subtitles
Embedded `.mkv` subtitles are read as the file streams and rendered by libass, including the attached fonts. Signs, positioning and styling look the way the release intended. Pick a track, or turn subtitles off, from the **CC** button.

<p align="center"><img src="docs/player.png" alt="The player showing a styled sign at the top and an italic dialogue line at the bottom" width="85%"></p>

### Player controls
| Windows | Android | Action |
|---|---|---|
| Space / K | tap ▶ | Play / pause |
| ← → | double-tap left / right | 5 s back / forward (10 s on phones) |
| J / L | | 10 s back / forward |
| ↑ ↓ | volume buttons | Volume |
| **S** | **Skip 1:25** | **Skip the opening** |
| N | ⏭ | Next episode |
| F | ⛶ | Fullscreen (phones turn sideways) |
| Esc | back button | Back |

### Themes
Open **Settings → Appearance**. Every theme has its own colours, type, little hand-made details, and sometimes an effect:

| Theme | Vibe |
|---|---|
| **Kuro** | The default: pure black, clean, out of the way |
| **Femboy** | Astolfo's room: pastel pink and baby blue, stickers, thigh-high stripes on every progress bar, sparkles |
| **Catboy** | Catppuccin Mocha colours, chunky type and a rainbow strip. Cats leave paw prints where you move |
| **Boykisser** | A doodled-on notebook with marker handwriting, wobbly buttons and the boykisser himself. Click anywhere :3 |
| **Sakura** | Night hanami with a red 桜 stamp and petals that actually fall, flutter and drift |
| **Aurora** | Deep night with a slow aurora along the top |

<p align="center"><img src="docs/sakura.png" alt="The Sakura theme: a blossom branch over the banner and petals falling across the screen" width="100%"></p>

Some themes hide little surprises: hover the posters, look at the loading screen, visit Settings. Go find them.

**Make your own (Windows):** themes are plain CSS files. Copy one from `app/themes`, change the colours, and drop it into `%APPDATA%\kuro\themes`. Themes can't run code, and anything in them that would load from the internet is blocked.

### Watch party rooms
Tap the **people icon** in the sidebar (Windows), the bottom bar (Android) or the player. Windows and Android can share a room.

<p align="center"><img src="docs/party.png" alt="The watch party panel open next to the home screen, with a room code, voice buttons, reactions and chat" width="100%"></p>

**Hosting:**
1. Enter your name, choose how many friends can join, and press **Create room**.
2. Copy the `KURO-…` code and send it to your friends.
3. Play anything. Everyone's player opens on the same episode, and **you** control play, pause and seeking. If you're buffering, everyone waits for you.
4. Friends' suggestions show up in a list. Press ▶ to play one, or ✕ to dismiss it. You can also remove people.

**Joining:**
1. Paste the code and press **Join**.
2. Open any show and press an episode to **suggest** it to the host.
3. Sit back. Playback follows the host automatically.

**Everyone gets:** chat (it pops up over the video too), floating emoji reactions, and voice chat (microphone only, with mute and deafen; Android asks for mic permission the first time).

**Privacy:**
- There's no server. Friends connect directly (peer to peer), and only people with the code can join.
- The code contains the host's cryptographic ID, so nobody can pretend to be the host. Everything guests send is checked and rate-limited.
- **Heads-up:** people in your room can see your IP address (torrent peers can too). Only share codes with people you trust.

### 18+ content
Go to **Settings → Content → 18+ content**. It's off by default, and turning it on asks you to confirm you're an adult.

- **When on:** search and browsing include adult titles, home gets **Hentai** and **Uncensored & 18+** rows, and adult titles carry an 18+ badge.
- **When off:** adult titles are filtered out everywhere, and their pages are blocked.
- **In rooms:** a guest with it off is never pulled into an 18+ episode, because their own app checks the title itself.

### And more
A resume prompt, a next-episode button that reuses batch torrents, theme effects that pause while you watch, smooth transitions everywhere… try things.

## Android notes
- The engine is the same as on Windows. Node.js runs inside the app (nodejs-mobile), so episodes stream on the phone itself with no PC needed.
- Torrents connect to regular BitTorrent peers. WebRTC-only peers are skipped on Android, which rarely matters for anime releases.
- Local video files play, but their embedded subtitles aren't extracted on Android. Torrents get full subtitles.
- If a release won't play, it's usually HEVC video that your phone can't decode. Pick another release from the layers button.

## Source plugins

A source is one small JavaScript file (an ES module) in `%APPDATA%\kuro\sources` on Windows. The built-in one is `sources/nyaa.js` in this repo.

```js
export default {
  name: 'My Source',
  // query: { titles: string[], episode: number, anilistId, malId, episodes, format }
  async search (query) {
    return [{ title, link /* magnet, .torrent URL or info hash */, seeders, leechers, size /* bytes */, date }]
  }
}
```

Kuro asks every source at once, sorts the results by seeders, and plays the best one (you can turn that off in Settings). Plugins run with full access inside the app, so **only install sources you trust**.

## Build from source

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/biggestthighs/kuro && cd kuro
npm install
npm start          # run in development
npm run dist       # build release/Kuro-win32-x64/Kuro.exe
npm test           # self-checks (add --net to also stream a test torrent)
```

**Android APK:** you also need JDK 21 and the Android SDK (platform 36, build-tools 36, NDK 27, CMake 3.22). Point `mobile/android/local.properties` at the SDK, and add your own signing key in `mobile/android/keystore.properties`.

```bash
node build.js                 # in the repo root (builds app/vendor)
cd mobile && npm install
npm run apk                   # -> mobile/Kuro.apk
```

The project layout:
- `server.js`: the streaming engine, shared by Windows and Android.
- `shared.js`: the theme and source loaders.
- `main.js` and `preload.cjs`: the Windows (Electron) app.
- `app/`: the whole interface, used by both versions.
- `mobile/`: the Android shell. `src/shim.js` is the Android version of the app API, `src/node-main.mjs` is the backend on the phone, and `build-mobile.mjs` assembles everything.

## Credits

- [AniList](https://anilist.co) for metadata.
- [WebTorrent](https://webtorrent.io), [JASSUB](https://github.com/ThaUnknown/jassub) (libass) and [matroska-subtitles](https://github.com/mathiasvr/matroska-subtitles) for streaming and subtitles.
- [Trystero](https://github.com/dmotz/trystero) for watch-party rooms.
- [Capacitor](https://capacitorjs.com) and [Capacitor-NodeJS](https://github.com/hampoelz/Capacitor-NodeJS) (nodejs-mobile) for Android.
- Falling-petal motion adapted from [sakura.js](https://github.com/jhammann/sakura) by Jeroen Hammann (MIT).
- Catboy colours from [Catppuccin](https://catppuccin.com) (MIT).
- Fonts: Fredoka, Caveat, Baloo 2, Gochi Hand, Klee One and Nunito from Google Fonts (SIL OFL; licenses in `app/themes/assets/fonts`).
- Theme art, which belongs to its artists and is used here privately:
  - The boykisser cat by Mauzymice.
  - Astolfo by xeren3 and hiirotaka.
  - Felix by awz.
  - The catboy logo by Htt0oo.
  - The catboy sticker is *Tales of Asteria* art (Bandai Namco).
- Inspired by [Hayase](https://hayase.watch).

## License

The code is [MIT](LICENSE). The theme art is **not** covered by that license. Kuro doesn't host or index any content; what you stream is up to you.
