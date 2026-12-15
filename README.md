<div align="center">

<img src="docs/banner.svg" alt="CloudPad: play Xbox Cloud Gaming with keyboard and mouse" width="100%">

<h1>CloudPad</h1>

<h3>Play Xbox Cloud Gaming with a keyboard and mouse, right in your browser.</h3>

<p>A free, open-source Chrome &amp; Edge extension that turns your keyboard and mouse<br>into a virtual Xbox controller for <b>xCloud</b> and <b>Game Pass</b> cloud games.</p>

<p>
  <a href="https://github.com/Akshat96af/cloudpad/releases/latest"><img src="https://img.shields.io/github/v/release/Akshat96af/cloudpad?style=for-the-badge&label=download&color=22c3a6" alt="Download latest release"></a>
  <a href="https://github.com/Akshat96af/cloudpad/stargazers"><img src="https://img.shields.io/github/stars/Akshat96af/cloudpad?style=for-the-badge&color=ffc400" alt="GitHub stars"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-5b8cff?style=for-the-badge" alt="MIT license"></a>
</p>
<p>
  <img src="https://img.shields.io/badge/Chrome-116%2B-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome 116+">
  <img src="https://img.shields.io/badge/Edge-116%2B-0078D7?style=flat-square&logo=microsoftedge&logoColor=white" alt="Edge 116+">
  <img src="https://img.shields.io/badge/Manifest-V3-34A853?style=flat-square" alt="Manifest V3">
  <img src="https://img.shields.io/badge/data%20collected-none-2ea44f?style=flat-square" alt="No data collected">
  <img src="https://img.shields.io/badge/dependencies-0-2ea44f?style=flat-square" alt="Zero dependencies">
</p>

<p>
  <a href="https://github.com/Akshat96af/cloudpad/releases/latest"><b>Download</b></a> &nbsp;·&nbsp;
  <a href="#install-in-60-seconds">Install</a> &nbsp;·&nbsp;
  <a href="#default-controls">Controls</a> &nbsp;·&nbsp;
  <a href="#faq">FAQ</a> &nbsp;·&nbsp;
  <a href="https://github.com/Akshat96af/cloudpad/issues">Report a bug</a>
</p>

<br>

<img src="docs/screenshots/tester.png" alt="CloudPad controller tester: W, A, Space and left click turned into left stick, A button and right trigger" width="100%">

<sub>The built-in tester: <kbd>W</kbd> + <kbd>A</kbd> move the left stick, <kbd>Space</kbd> presses A, left click pulls the right trigger.</sub>

</div>

<br>

## Why I made this

Xbox Cloud Gaming lets you play Game Pass games in a browser, which is great,
until you realise it expects a controller. If you're on a laptop or a PC
without one, you're stuck.

CloudPad fixes that. It turns your **keyboard and mouse into a virtual Xbox
controller**, so you can aim with the mouse, move with WASD and play cloud games
like you would any PC game. There's nothing to install outside your browser, and it's free.

> [!NOTE]
> **Honest status:** CloudPad works end to end on a local copy of the xCloud page
> and has automated tests for keys, mouse, presets and the overlay. It has **not
> yet been tried by many people on the real Xbox Cloud Gaming service**. If you
> play with it, please [tell me how it went](https://github.com/Akshat96af/cloudpad/issues),
> good or bad. That's the most helpful thing you can do right now.

## Features

<table>
  <tr>
    <td width="33%" valign="top">
      <h4>Mouse aim that feels right</h4>
      Sensitivity, vertical ratio, invert Y, response curve, anti-deadzone, smoothing and raw (unaccelerated) input.
    </td>
    <td width="33%" valign="top">
      <h4>Bind anything to anything</h4>
      Any key except Esc, 5 mouse buttons and the scroll wheel. Up to 4 inputs per button. AZERTY and QWERTZ work too.
    </td>
    <td width="33%" valign="top">
      <h4>The whole controller</h4>
      A/B/X/Y, bumpers, analog triggers, stick clicks, D-pad, View, Menu, Guide, plus a Walk key for slow movement.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>Ready-made presets</h4>
      Shooter, Action / Adventure, Racing and Classic. Make your own, then import, export and back them up.
    </td>
    <td valign="top">
      <h4>Per-game presets</h4>
      Link a preset to a game and it switches on by itself when you launch that game.
    </td>
    <td valign="top">
      <h4>In-game overlay</h4>
      A cheat sheet of your controls, live sensitivity tuning and an optional input display, even in fullscreen.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>Keyboard lock</h4>
      In fullscreen, Ctrl+W and other shortcuts go to the game instead of closing your tab.
    </td>
    <td valign="top">
      <h4>Keep your real controller</h4>
      Use a controller and keyboard together (rumble still works), or hide the real one.
    </td>
    <td valign="top">
      <h4>Private by design</h4>
      No network requests, no analytics, no account. English, Spanish and Brazilian Portuguese, with light and dark themes.
    </td>
  </tr>
</table>

## Screenshots

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/popup-controls.png" alt="CloudPad binding editor showing WASD on the left stick" width="360"></td>
    <td width="50%" align="center"><img src="docs/screenshots/popup-mouse.png" alt="CloudPad mouse settings with sensitivity, response curve and anti-deadzone" width="360"></td>
  </tr>
  <tr>
    <td align="center"><b>Rebind any button</b><br><sub>Click +, press a key or mouse button, done.</sub></td>
    <td align="center"><b>Tune your aim</b><br><sub>Sensitivity, curve and anti-deadzone with a live graph.</sub></td>
  </tr>
</table>

## How it works

Xbox Cloud Gaming reads controllers through the browser's standard
[Gamepad API](https://developer.mozilla.org/docs/Web/API/Gamepad_API). CloudPad
adds one extra controller to that API and drives it from your keyboard and mouse:

```
keys / mouse buttons / wheel ──► buttons and triggers
mouse movement ────────────────► right stick (sensitivity, curve, smoothing)
WASD ──────────────────────────► left stick
```

The game just sees a normal Xbox controller, so **any game that supports a
controller works**. There are no per-game hacks and nothing gets injected into the game.

## Install in 60 seconds

CloudPad isn't on the Chrome Web Store yet, so you load it yourself. It's easy:

1. **[Download the latest release](https://github.com/Akshat96af/cloudpad/releases/latest)** (`cloudpad-v*.zip`) and unzip it.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and switch on **Developer mode** (top right).
3. Click **Load unpacked** and pick the unzipped folder (the one with `manifest.json`).
4. Pin the CloudPad icon to the toolbar. A welcome page opens to walk you through the rest.

Works in **Google Chrome, Microsoft Edge, Brave, Opera, Vivaldi** and other Chromium
browsers, version 116 or newer.

<details>
<summary><b>See the welcome page</b></summary>
<br>
<img src="docs/screenshots/welcome.png" alt="CloudPad welcome page with setup steps and shortcuts" width="100%">
</details>

## Quick start

1. Go to [xbox.com/play](https://www.xbox.com/play) and launch any game.
2. **Click the game** to lock the mouse. Press **Esc** to get it back.
3. Hold <kbd>`</kbd> (the key above Tab) to see your controls.
4. Mouse too fast or too slow? Hold <kbd>\\</kbd> and press <kbd>↑</kbd>/<kbd>↓</kbd> (±1) or <kbd>→</kbd>/<kbd>←</kbd> (±10). It saves when you let go.

While you're browsing the library, your keyboard works normally. CloudPad only
takes over once the game stream is on screen.

| Shortcut | What it does |
|---|---|
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd> | Turn CloudPad on / off |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>.</kbd> / <kbd>,</kbd> | Next / previous preset |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>H</kbd> | Show / hide the cheat sheet |

You can change these at `chrome://extensions/shortcuts`.

## Default controls

The **Shooter** preset is active after install, laid out like a typical PC shooter:

| Controller | Keyboard & mouse |
|---|---|
| Move (left stick) | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> |
| Look / aim (right stick) | Mouse |
| RT / LT | Left click / Right click |
| A | <kbd>Space</kbd> |
| B | <kbd>C</kbd>, <kbd>Left Ctrl</kbd> |
| X | <kbd>R</kbd>, <kbd>F</kbd> |
| Y | <kbd>1</kbd>, mouse wheel |
| LB / RB | <kbd>Q</kbd> / <kbd>E</kbd>, <kbd>G</kbd> |
| Left / right stick click | <kbd>Left Shift</kbd> / <kbd>V</kbd> |
| D-pad | Arrow keys, <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd> <kbd>5</kbd> |
| View / Menu / Guide | <kbd>Tab</kbd>, <kbd>M</kbd> / <kbd>Enter</kbd>, <kbd>P</kbd> / <kbd>Home</kbd> |

Don't like it? Click the CloudPad icon and rebind anything.

## Try it without a subscription

No Game Pass Ultimate? You can still see it working. Open the editor →
**⋮** menu → **Tester**, click the controller and press some keys. You'll see
the sticks, buttons and triggers a game would receive (like the screenshot at the
top), driven by the same code that runs on xbox.com.

## FAQ

<details>
<summary><b>Can you play Xbox Cloud Gaming with a keyboard and mouse?</b></summary>
<br>
A few xCloud games support keyboard and mouse natively, but most only accept a
controller. CloudPad makes your keyboard and mouse look like an Xbox controller,
so you can play the rest of the library too.
</details>

<details>
<summary><b>Is CloudPad free?</b></summary>
<br>
Yes. It's free and open source under the MIT license. There's no paid tier, no
account and no ads.
</details>

<details>
<summary><b>Is it safe? Can it get my account banned?</b></summary>
<br>
CloudPad only uses the browser's standard Gamepad API, the same API a real USB
controller goes through. It doesn't modify the game, the stream or Xbox's servers.
It makes no network requests, collects no data and only runs on <code>xbox.com</code>.
You can read every line of code in this repo. As with any third-party tool,
I can't speak for Microsoft's policies, so use it at your own discretion.
</details>

<details>
<summary><b>Will it work with Fortnite, Halo, Forza or other Game Pass games?</b></summary>
<br>
It should work with any game on xCloud that supports a controller, because the game
only sees a standard Xbox pad. Real-world reports are still coming in, so if you've tried
a specific game, please <a href="https://github.com/Akshat96af/cloudpad/issues">share how it went</a>.
</details>

<details>
<summary><b>Does it work in Edge, Brave or Opera? What about Firefox or Safari?</b></summary>
<br>
Any Chromium browser (Chrome, Edge, Brave, Opera, Vivaldi) version 116+ works.
Firefox and Safari aren't supported yet.
</details>

<details>
<summary><b>The mouse feels laggy or too sensitive. What should I do?</b></summary>
<br>
Hold <kbd>\</kbd> in game and use the arrow keys to adjust sensitivity live. In the
editor you can also try <b>raw input</b>, turn <b>smoothing</b> down and adjust the
<b>response curve</b> and <b>anti-deadzone</b>. Many games add their own dead zone,
and compensating for it makes small movements feel much snappier.
</details>

<details>
<summary><b>Why can't I bind Esc?</b></summary>
<br>
Browsers reserve Esc for releasing the mouse and leaving fullscreen. Extensions
can't override that.
</details>

## Known limitations

- **Not yet widely tested on the real service.** See the note at the top.
- **Games with built-in keyboard and mouse support:** CloudPad leaves the site's own mouse capture alone but still maps keys. Turn it off with <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd> for those games.
- **Mouse capture needs a click.** Browsers only allow it after you click the page.
- **Keyboard lock only works in fullscreen.**

## Roadmap

- [ ] Publish on the Chrome Web Store and Edge Add-ons
- [ ] Confirmed-working game list from player reports
- [ ] More built-in presets (fighting games, platformers)
- [ ] More languages (help wanted!)
- [ ] Firefox support

## Contributing

Bug reports, game test results, presets and translations are all welcome.

- **Found a bug or tested a game?** [Open an issue](https://github.com/Akshat96af/cloudpad/issues).
- **Want to translate?** Copy `_locales/en/messages.json` into a new folder for your language and send a pull request.
- **Changing code?** Note that `content/page-world.js` begins with copies of
  `shared/constants.js` and `shared/core.js`. Chrome injects a file only once per page,
  so the page's own JavaScript world needs its own copy. If you change either shared
  file, make the same change in `page-world.js`.

<details>
<summary><b>Project structure</b></summary>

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
docs/                  README images
```
</details>

## Star history

<a href="https://star-history.com/#Akshat96af/cloudpad&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Akshat96af/cloudpad&type=Date&theme=dark">
    <img src="https://api.star-history.com/svg?repos=Akshat96af/cloudpad&type=Date" alt="CloudPad star history chart" width="600">
  </picture>
</a>

---

<div align="center">

<h3>If CloudPad lets you play without a controller, a star would mean a lot.</h3>

It helps other PC and laptop players find it and keeps the project going.

<a href="https://github.com/Akshat96af/cloudpad/stargazers"><img src="https://img.shields.io/github/stars/Akshat96af/cloudpad?style=for-the-badge&label=Star%20CloudPad&color=ffc400" alt="Star CloudPad on GitHub"></a>

<br><br>

[MIT](LICENSE) © 2026 Akshat96af &nbsp;·&nbsp; <a href="#readme">Back to top</a>

<sub>CloudPad is an independent project and is not affiliated with or endorsed by Microsoft. Xbox, Xbox Cloud Gaming and Game Pass are trademarks of Microsoft.</sub>

</div>
