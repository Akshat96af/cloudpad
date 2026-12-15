# CloudPad: keyboard and mouse for cloud gaming

CloudPad is a Chrome (Manifest V3) extension for playing Xbox Cloud Gaming
(xbox.com/play) with a keyboard and mouse. The page sees a standard Xbox-style
gamepad, and CloudPad turns your keys, mouse buttons, wheel and mouse movement
into that gamepad's buttons and sticks.

It is an independent project, written from scratch. It has no affiliation with
or endorsement from Microsoft. Xbox is a trademark of Microsoft.

## Install (load unpacked)

1. Open `chrome://extensions` (in Edge, `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder (the one containing `manifest.json`).
3. The welcome page opens. Pin the CloudPad icon to keep the editor one click away.

You need Chrome or another Chromium browser, version 116 or newer. It was tested
on Chromium 160.

## Play

1. Open https://www.xbox.com/play and launch a game. Until the game stream is on screen
   (for example in the game library), the keyboard works as usual on the page.
2. Click the stream once to capture the mouse. Press **Esc** to release it.
3. Hold **`** (the key above Tab) to see your controls.
4. To tune mouse speed in game, hold **\\**: ↑/↓ change it by 1 and →/← by 10.
   The new value is saved to the active preset when you let go.

| Browser shortcut | Action |
| --- | --- |
| Alt+Shift+K | Turn CloudPad on/off |
| Alt+Shift+. / Alt+Shift+, | Next / previous preset |
| Alt+Shift+H | Show/hide the controls (cheat sheet) |

You can change these shortcuts at `chrome://extensions/shortcuts`. The in-game keys
(` and \\) are set under Settings in the editor.

## Features

- **Every gamepad control can be bound:** A/B/X/Y, LB/RB, LT/RT, both stick clicks,
  the D-pad, View, Menu and Guide, and all eight stick directions. There is also a
  **Walk** modifier that slows the left stick while you hold it.
- **Every input can be used:** any keyboard key except Esc, five mouse buttons
  (left, middle, right, back, forward), and the wheel in all four directions.
  - Keys are stored as physical key positions, so AZERTY, QWERTZ and other layouts work.
    The editor shows the labels printed on *your* keyboard.
  - A control can have up to 4 inputs, and one input can drive several controls.
- **Presets:**
  - Built in: Shooter (default), Action / Adventure, Racing and Classic (arrow keys).
  - You can create, duplicate, rename, delete, import and export your own,
    and save a full backup.
  - Preset edits can be undone (Ctrl+Z or the Undo button).
- **Mouse aiming on either stick:**
  - Sensitivity, vertical ratio and invert Y.
  - Response curve, dead-zone compensation and smoothing.
  - Raw (unaccelerated) mouse input.
- **Opposite keys** (A+D at once): last pressed wins, or they cancel out.
- **Per-game presets:** CloudPad remembers the games you launch. You can link a
  preset to a game, and it loads automatically next time.
- **In-game overlay:** notifications, a cheat sheet, the sensitivity adjuster, and an
  optional input display (sticks, pressed buttons or both, in either bottom corner).
  The overlay also stays visible in fullscreen.
- **Fullscreen keyboard lock:** shortcuts like Ctrl+W go to the game instead of the
  browser. Hold Esc to leave fullscreen.
- **Real controller support:** a connected controller can be merged with the virtual
  one, and its rumble still works. You can also hide it and use only keyboard and mouse.
- **Offline tester** (editor menu → Tester): shows exactly what a game would read from
  the virtual controller. No game or subscription needed.
- **Languages:** English, Spanish and Brazilian Portuguese, with a language override
  in Settings. Light, dark or automatic theme.
- **Privacy:** CloudPad makes no network requests and collects no data. Presets and
  settings stay in the browser (`chrome.storage.local`). It only runs on www.xbox.com
  and play.xbox.com.

## Test it without an Xbox subscription

Open the editor → menu → **Tester**. Click the capture area, then press keys, click and
move the mouse. The page draws the sticks, buttons and triggers a game would see,
using the same script that runs on xbox.com.

## Project layout

```
manifest.json
background/        service worker: storage setup, badge, shortcuts, re-injection
content/page-world.js   runs in the page: virtual gamepad, keyboard and mouse capture
content/bridge.js       extension side: settings, overlay, hotkeys, game detection
shared/            code shared by every part (constants, controller logic, presets, i18n)
popup/             the editor
pages/             tester and welcome pages, shared theme
lib/               helpers for the extension pages
_locales/          English, Spanish and Brazilian Portuguese texts
icons/
```

`content/page-world.js` starts with copies of `shared/constants.js` and
`shared/core.js`: Chrome loads a file only once per frame, so the page world needs its
own copy. If you change either shared file, make the same change there.

## Limitations

- **Not verified on the real service.** CloudPad has not been tested against the real
  Xbox Cloud Gaming site. It relies on the site reading controllers through the standard
  `navigator.getGamepads()` API, which a mock page reproduces in the tests. If a site
  update breaks it, the offline tester and the end-to-end tests help to separate
  CloudPad bugs from site changes.
- **Native keyboard and mouse games.** When the site captures the mouse itself, CloudPad
  leaves that capture alone, but it still turns your bound keys into controller input.
  In games that already support keyboard and mouse on xCloud, turn CloudPad off
  (Alt+Shift+K) so the two do not fight over your keys.
- **Esc is reserved.** Browsers always use Esc to release the mouse and leave fullscreen,
  so it cannot be bound.
- **Mouse capture needs a click.** Browsers only allow capturing the mouse after a click
  on the page.
- **Keyboard lock needs fullscreen.** Browser shortcuts can only be captured in fullscreen.

## License

Not chosen yet. Add a `LICENSE` file (for example MIT, with your name) before you
publish the project; without one, others have no right to reuse the code.
