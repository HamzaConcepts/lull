# Lull

Mix a sound, run a focus session, keep a ledger.

Lull is a small web app for working in quiet. It generates ambient sound live in the browser (no audio files), times focus sessions, and logs every finished session. The interface is built around one idea: a **cyanotype**, a sun-printed blue photograph. The sun crosses the plate as your session passes, and the print develops from pale to deep blue.

## Run it

No build step and no dependencies. Either:

```bash
# Option 1: open the file
open index.html          # macOS; on Windows/Linux just double-click index.html

# Option 2: a local server (recommended)
python3 -m http.server 8080
# then visit http://localhost:8080
```

Works in current Chrome, Edge, Firefox and Safari. Sound needs a click first (browser rule), which the Play and Start buttons provide.

## Pages

| Page | What it does |
| --- | --- |
| **Mix** | Six synthesised layers (rain, wind, waves, embers, hum, glass) with level sliders, volume, a "stop after" sleep timer, five built-in presets, and your own saved presets. The ridges on the plate rise with each layer and pulse with the live loudness. |
| **Focus** | Name one thing, choose 15 to 90 minutes or your own length, start. The sun crosses the plate and the print develops. Pause, resume, finish early or discard. The timer survives page changes and reloads. When the sun sets, rate the session and add a note. |
| **Ledger** | Summary sentence, a week of seven "prints" that darken with minutes focused, entries grouped by day with ratings and notes, add a past session, remove with undo, filter, CSV export, sample data. |

Also: light and dark themes (follows your system, switchable), keyboard-friendly controls, `prefers-reduced-motion` support, responsive down to phone width.

## How it is built

```
index.html            page shell
css/style.css         design tokens, layout, components
fonts/                IM Fell English + Hanken Grotesk (SIL OFL), bundled so it works offline
js/util.js            helpers, toast
js/stats.js           pure ledger maths (week buckets, streaks, CSV)       <- unit tested
js/focus-core.js      pure focus-session state machine                     <- unit tested
js/store.js           localStorage persistence
js/audio.js           Web Audio synthesis engine
js/horizon.js         canvas "plate" (brushed edge, ridges, sun, exposure)
js/views/             mix.js, focus.js, ledger.js
js/app.js             hash router, theme, sleep timer, global clock
tests/                Node unit tests
```

Plain HTML, CSS and JavaScript with classic scripts, so it runs from `file://` as well as from a server. Data stays in your browser's localStorage under the key `lull.v1`. Nothing is sent anywhere.

## Test it

```bash
npm test        # or: node tests/stats.test.js && node tests/focus.test.js
```

That runs 24 unit tests covering the ledger maths and every focus-session transition (start, pause, resume, early finish, completion, clamping, CSV escaping).

Browser checks run before packaging (headless Chromium, desktop and 390px mobile): all three pages render without console errors; presets, custom presets and sleep timer work; each of the six sound layers produces audible output and the full mix stays below clipping; a focus session runs, pauses, resumes, completes and writes to the ledger; HTML in user text is escaped; add, remove, undo, filter, export and clear all work; settings persist across reloads; the app loads from `file://`; no horizontal overflow on mobile.

Manual checklist for your own run-through:

1. Mix: press Play, raise Rain and Hum, hover a layer and watch its ridge brighten.
2. Focus: choose "custom 1 min", type a task, press Start, wait for the chime, rate it, save.
3. Ledger: confirm the entry appears, press Download CSV, then Remove and Undo.
4. Reload the page and confirm your mix and ledger are still there.

## Deploy

It is a static folder, so any static host works:

- **Netlify**: drag the project folder onto app.netlify.com/drop.
- **GitHub Pages**: push the folder to a repository, then Settings, Pages, deploy from the main branch.
- **Vercel**: `npx vercel` in the folder, accept the defaults (no build command, output directory `.`).

## Credits

Fonts: IM Fell English (Igino Marini) and Hanken Grotesk (Hanken Design Co.), both under the SIL Open Font License; licences are in `fonts/`.
