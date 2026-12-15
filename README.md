<div align="center">

<img src="icons/icon-128.png" width="96" alt="CloudPad icon">

# CloudPad

**Play Xbox Cloud Gaming with a keyboard and mouse.**

A free, open-source Chrome extension that turns your keyboard and mouse into a virtual Xbox controller on [xbox.com/play](https://www.xbox.com/play).

![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4)
![Chrome 116+](https://img.shields.io/badge/Chrome-116%2B-34A853)
![License: MIT](https://img.shields.io/badge/License-MIT-blue)
![No tracking](https://img.shields.io/badge/data%20collected-none-success)

</div>

> [!NOTE]
> CloudPad has been tested thoroughly on a local copy of the xCloud page, but **not yet on the real Xbox Cloud Gaming service**. Feedback from real games is very welcome: please [open an issue](../../issues).

---

## Contents

- [How it works](#how-it-works)
- [Features](#features)
- [Install](#install)
- [Quick start](#quick-start)
- [Default controls](#default-controls)
- [Try it without a subscription](#try-it-without-a-subscription)
- [Privacy](#privacy)
- [Project structure](#project-structure)
- [Limitations](#limitations)
- [License](#license)

## How it works

Xbox Cloud Gaming reads controllers through the browser's standard Gamepad API.
CloudPad adds one more controller to that API, a virtual pad that looks like a
standard Xbox controller, and drives it from your keyboard and mouse:

```
keys / mouse buttons / wheel ──► buttons and triggers
mouse movement ────────────────► right (or left) stick, with sensitivity and curve
WASD ──────────────────────────► left stick
```

The game only ever sees a normal controller, so every game that supports a controller works, with no game-specific setup.

## Features

| | |
|---|---|
| 🎮 **Every control can be bound** | A/B/X/Y, bumpers, triggers, stick clicks, D-pad, View, Menu, Guide, all 8 stick directions, and a **Walk** key that slows the left stick |
| ⌨️ **Every input can be used** | Any key except Esc, 5 mouse buttons, and the wheel in 4 directions. Up to 4 inputs per control. Physical key positions, so AZERTY and QWERTZ work |
| 🖱️ **Precise mouse aim** | Sensitivity, vertical ratio, invert Y, response curve, dead-zone compensation, smoothing and raw (unaccelerated) input |
| 📋 **Presets** | Shooter, Action / Adventure, Racing and Classic built in; create, duplicate, import, export and back up your own, with undo |
| 🕹️ **Per-game presets** | Link a preset to a game and it loads automatically when you launch that game |
| 🪟 **In-game overlay** | Notifications, a cheat sheet of your controls, live sensitivity tuning and an optional input display, all visible in fullscreen too |
| 🔒 **Fullscreen keyboard lock** | Shortcuts like Ctrl+W go to the game instead of closing your tab |
| 🎮 **Works with a real controller** | Use both at once (rumble included), or hide the real one |
| 🧪 **Offline tester** | See exactly what a game would receive, with no game or subscription needed |
| 🌍 **3 languages** | English, Spanish and Brazilian Portuguese, plus light and dark themes |

## Install

CloudPad is not on the Chrome Web Store yet. To install it from this repository:

1. [Download the ZIP](../../archive/refs/heads/main.zip) and extract it (or `git clone` this repo).
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder (the one with `manifest.json`).
4. Pin the CloudPad icon to keep the editor one click away.

Requires Chrome, Edge or another Chromium browser, **version 116 or newer**.

## Quick start

1. Open [xbox.com/play](https://www.xbox.com/play) and launch a game.
2. **Click the game** to capture the mouse. Press **Esc** to release it.
3. Hold **`** (the key above Tab) to see your controls.
4. Hold **\\** and use **↑/↓** (±1) or **→/←** (±10) to tune mouse sensitivity in game. It's saved when you let go.

Until the game stream is on screen (for example while you browse the library), your keyboard works normally on the page.

| Browser shortcut | Action |
|---|---|
| `Alt+Shift+K` | Turn CloudPad on / off |
| `Alt+Shift+.` / `Alt+Shift+,` | Next / previous preset |
| `Alt+Shift+H` | Show / hide the cheat sheet |

Change these at `chrome://extensions/shortcuts`.

## Default controls

The **Shooter** preset, which is active after install:

| Controller | Keys |
|---|---|
| Left stick | `W` `A` `S` `D` |
| Right stick | Mouse |
| A / B / X / Y | `Space` / `C`, `Left Ctrl` / `R`, `F` / `1`, mouse wheel |
| LB / RB | `Q` / `E`, `G` |
| LT / RT | Right click / Left click |
| Left / right stick click | `Left Shift` / `V` |
| D-pad | Arrow keys, `2` `3` `4` `5` |
| View / Menu / Guide | `Tab`, `M` / `Enter`, `P` / `Home` |

Every binding can be changed in the editor (click the CloudPad icon).

## Try it without a subscription

Open the editor → **⋮** menu → **Tester**. Click the capture area, then press keys
and move the mouse: the page shows the sticks, buttons and triggers a game would
receive, using the same code that runs on xbox.com.

## Privacy

- No network requests, no analytics, no accounts.
- Presets and settings are stored only in your browser (`chrome.storage.local`).
- It runs only on `www.xbox.com` and `play.xbox.com`.

## Project structure

```
manifest.json
background/            service worker: setup, badge, shortcuts
content/page-world.js  runs in the page: virtual gamepad, keyboard and mouse capture
content/bridge.js      extension side: settings, overlay, hotkeys, game detection
shared/                constants, controller logic, presets, translations
popup/                 the binding editor
pages/                 tester and welcome pages
lib/                   helpers for the extension pages
_locales/              en, es, pt_BR
icons/
```

> **Note for contributors:** `content/page-world.js` begins with copies of
> `shared/constants.js` and `shared/core.js`. Chrome injects a file only once per
> page, so the page's own JavaScript world needs a separate copy. If you change
> either shared file, make the same change in `page-world.js`.

## Limitations

- **Not yet verified on the real service.** See the note at the top.
- **Games with native keyboard and mouse support:** CloudPad leaves the site's own mouse capture alone but still maps your keys. Turn it off (`Alt+Shift+K`) for those games.
- **Esc can't be bound.** Browsers reserve it for releasing the mouse and leaving fullscreen.
- **Mouse capture needs a click.** Browsers only allow it after you click the page.
- **Keyboard lock works only in fullscreen.**

## License

[MIT](LICENSE) © 2026 Akshat96af

CloudPad is an independent project and is not affiliated with or endorsed by Microsoft. Xbox is a trademark of Microsoft.
