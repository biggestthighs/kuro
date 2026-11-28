<p align="center"><img src="docs/logo.png" width="112" alt="Kuro logo: a winking white cat with a play-button nose"></p>

<h1 align="center">Kuro</h1>

<p align="center"><b>A local anime streaming app with no accounts, no servers and no ads.</b><br>
Browse anything on AniList, stream episodes straight from torrents with proper anime subtitles, and watch together with friends in private rooms.</p>

<p align="center"><img src="docs/home.png" alt="Kuro home screen: a big banner of a trending show above rows of posters" width="100%"></p>

---

## What is it?

Kuro is a desktop app for Windows that turns torrents into a Netflix-style anime library.

- **Browse** with metadata from [AniList](https://anilist.co): trending, this season, all-time favourites, details, episode lists, related shows.
- **Stream** an episode while it downloads. There's no waiting for the whole file, and it's cleaned up when you're done.
- **Subtitles** render exactly how fansubbers made them: typesetting, signs, fonts and karaoke (libass).
- **Watch together** in rooms with friends: the host controls playback, everyone stays in sync, and there's chat, reactions and voice.
- **Make it yours** with themes, from pure black to sakura petals falling across your screen.

Everything runs on your PC. There's no Kuro server, no login and no tracking.

## Download

1. Grab **`Kuro-win-x64.zip`** from the [latest release](../../releases/latest).
2. Unzip it anywhere and run **`Kuro.exe`**. Pin it to your taskbar if you like.
3. Windows SmartScreen may say it doesn't recognise the app, because it isn't code-signed. Click **More info â†’ Run anyway**.

## First steps

**1. Browse.** The home screen is ready to go. Search with the magnifier, and click any show for its page and episodes.

**2. Give Kuro something to stream.** Like [Hayase](https://hayase.watch), Kuro **doesn't come with any torrent sources**. You choose where episodes come from:

- **Source plugins** make the episode buttons work. Drop one into the sources folder (**Settings â†’ Sources â†’ Open sources folder**), then press **Reload sources**. Now clicking an episode finds a torrent and starts playing. [How to write one â†“](#source-plugins)
- **The link button** in the sidebar takes a magnet link, an info hash or a `.torrent` file.
- **Local files**: drag any `.mkv` / `.mp4` / `.webm` onto the window.

**3. Press play.** That's it. Your progress is saved, and the next episode is one click (or one key) away.

## Features

### Streaming that just works
- Plays while downloading. The best-seeded result starts automatically, and the layers button in the player switches sources.
- **Batch torrents** (a whole season in one torrent) play the right episode file automatically.
- Live speed, peers and progress in the corner while you watch.
- **Continue watching** remembers where you stopped and resumes there.

### Real anime subtitles
Embedded `.mkv` subtitles are read as the file streams and rendered by libass, including the attached fonts. Signs, positioning, styling and effects look the way the release intended. Pick a track, or turn subtitles off, from the **CC** button.

<p align="center"><img src="docs/player.png" alt="The player showing a styled sign at the top and an italic dialogue line at the bottom" width="85%"></p>

### Player keys
| Key | Action |
|---|---|
| Space / K | Play / pause |
| â† â†’ | 5 s back / forward |
| J / L | 10 s back / forward |
| â†‘ â†“ | Volume |
| M | Mute |
| F | Fullscreen |
| **S** | **Skip 1:25 (the opening)** |
| N | Next episode |
| Esc | Back |

### Themes
Open **Settings â†’ Appearance**. Every theme has its own colours, type, little hand-made details, and sometimes an effect:

| Theme | Vibe |
|---|---|
| **Kuro** | The default: pure black, clean, out of the way |
| **Femboy** | A pastel pink and baby-blue room, with thigh-high stripes on every progress bar and sparkles |
| **Catboy** | Catppuccin Mocha colours, chunky type and a rainbow strip. Cats leave paw prints where your mouse walks |
| **Boykisser** | A doodled-on notebook with marker handwriting and wobbly buttons. Click anywhere :3 |
| **Sakura** | Night hanami with a red æ¡œ stamp and petals that actually fall, flutter and drift |
| **Aurora** | Deep night with a slow aurora along the top |

<p align="center"><img src="docs/sakura.png" alt="The Sakura theme: a blossom branch over the banner and petals falling across the screen" width="100%"></p>

Some themes hide little surprises: hover the posters, look at the loading screen, visit Settings. Go find them.

**Make your own:** themes are plain CSS files. Copy one from `app/themes` in this repo, change the colours, and drop it into `%APPDATA%\kuro\themes`. A comment header gives it a name, a description, preview colours, and optionally one of the built-in effects (`sakura`, `sparkles`, `paws`, `kisses`). Themes can't run code, and anything in them that would load from the internet is blocked.

**Theme art:** the Femboy, Catboy and Boykisser themes are designed around character stickers. Kuro doesn't ship anyone's character art, so those spots show the Kuro cat until you add your own. Put images with these names into `%APPDATA%\kuro\themes\assets`:

| File | Used for |
|---|---|
| `femboy-logo.png`, `femboy-sticker.png`, `femboy-polaroid.jpg` | Femboy logo, banner sticker, the polaroid in Settings |
| `catboy-logo.png`, `catboy-sticker.png` | Catboy logo, banner and Settings sticker |
| `boykisser-logo.gif`, `boykisser-sticker.gif`, `boykisser-sticker2.gif` | Boykisser logo, the taped drawing, the loading animation |

Transparent PNGs look best as stickers, and GIFs animate.

### Watch party rooms
Click the **people icon** in the sidebar or the player.

<p align="center"><img src="docs/party.png" alt="The watch party panel open next to the home screen, with a room code, voice buttons, reactions and chat" width="100%"></p>

**Hosting:**
1. Enter your name, choose how many friends can join, and press **Create room**.
2. Copy the `KURO-â€¦` code and send it to your friends.
3. Play anything. Everyone's player opens on the same episode, and **you** control play, pause and seeking. If you're buffering, everyone waits for you.
4. Friends' suggestions show up in a list. Press â–¶ to play one, or âœ• to dismiss it. You can also remove people.

**Joining:**
1. Paste the code and press **Join**.
2. Open any show and click an episode to **suggest** it to the host.
3. Sit back. Playback follows the host automatically.

**Everyone gets:** chat (it pops up over the video too), floating emoji reactions, and voice chat (microphone only, with mute and deafen).

**How rooms stay private and safe:**
- There's no server. Friends connect to each other directly (peer to peer), and public relays only help the first handshake, which is encrypted with the room code.
- Only people with the code can join. The code also contains the host's cryptographic ID, so nobody can pretend to be the host.
- Guests can only send chat, suggestions and reactions. The host checks and rate-limits all of it, and nothing anyone sends is ever run or shown as raw HTML.
- Shared torrent links are rebuilt from scratch, so a host can't make your app connect somewhere sneaky, such as your home network.
- **Heads-up:** because the connection is direct, people in your room can see your IP address (torrent peers can too). Only share codes with people you trust.

### 18+ content
Go to **Settings â†’ Content â†’ 18+ content**. It's off by default, and turning it on asks you to confirm you're an adult.

- **When on:** search and browsing include adult titles, home gets **Hentai** and **Uncensored & 18+** rows, and adult titles carry an 18+ badge.
- **When off:** adult titles are filtered out everywhere (lists, related titles, recommendations, Continue Watching), and their pages are blocked.
- **In rooms:** a host with it off ignores 18+ suggestions. A guest with it off is never pulled into an 18+ episode, because their own app checks the title itself.

### And more
Drag-and-drop playback, resume prompts, a next-episode button that reuses batch torrents, theme effects that pause while you watch, smooth page transitions everywhereâ€¦ try things.

## Source plugins

A source is one small JavaScript file (an ES module) in `%APPDATA%\kuro\sources`:

```js
export default {
  name: 'My Source',
  // query: { titles: string[], episode: number, anilistId, malId, episodes, format }
  async search (query) {
    // look the episode up somewhere and return torrents
    return [{ title, link /* magnet, .torrent URL or info hash */, seeders, leechers, size /* bytes */, date }]
  }
}
```

Kuro asks every installed source at once, sorts the results by seeders, and plays the best one (you can turn that off in Settings). Plugins run with full access inside the app, so **only install sources you trust**.

## Privacy

Kuro only talks to:
- **AniList**, for show info and artwork.
- **Torrent peers and trackers**, for the episodes you play.
- **Your friends and public Nostr relays**, but only while you're in a watch-party room.

Settings, history and progress stay on your PC. Downloads go to a temp folder and are deleted when you close the player.

## Build from source

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/biggestthighs/kuro && cd kuro
npm install
npm start          # run in development
npm run dist       # build release/Kuro-win32-x64/Kuro.exe
npm test           # self-checks (add --net to also stream a test torrent)
```

The project layout:
- `main.js`: the window and the source and theme loaders.
- `server.js`: the torrent and local-file streaming server, which also extracts subtitles.
- `app/`: the whole interface: views, player, watch party, themes and effects.

## Credits

- [AniList](https://anilist.co) for metadata.
- [WebTorrent](https://webtorrent.io), [JASSUB](https://github.com/ThaUnknown/jassub) (libass) and [matroska-subtitles](https://github.com/mathiasvr/matroska-subtitles) for streaming and subtitles.
- [Trystero](https://github.com/dmotz/trystero) for watch-party rooms.
- Falling-petal motion adapted from [sakura.js](https://github.com/jhammann/sakura) by Jeroen Hammann (MIT).
- Catboy colours from [Catppuccin](https://catppuccin.com) (MIT).
- Fonts: Fredoka, Caveat, Baloo 2, Gochi Hand, Klee One and Nunito from Google Fonts (SIL OFL; licenses in `app/themes/assets/fonts`).
- Inspired by [Hayase](https://hayase.watch).

## License

[MIT](LICENSE). Kuro doesn't host, index or link to any content. What you stream is up to you, so respect the laws where you live.
