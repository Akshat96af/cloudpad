/*
 * CloudPad - shared constants.
 *
 * Loaded in every context: the service worker and extension pages (as an
 * ES-module side-effect import), content scripts and the page world (as a
 * classic script) and Node unit tests (as CommonJS). It defines no top-level
 * bindings, so it is safe to inject twice into the same world.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.CloudPad = root.CloudPad || {};
    root.CloudPad.constants = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Standard Gamepad mapping: the position in this list is the button index. */
  const BUTTONS = Object.freeze([
    'A', 'B', 'X', 'Y',
    'LB', 'RB', 'LT', 'RT',
    'VIEW', 'MENU',
    'LS', 'RS',
    'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT',
    'GUIDE',
  ]);

  const BUTTON_INDEX = Object.freeze(
    BUTTONS.reduce((acc, name, i) => { acc[name] = i; return acc; }, {})
  );

  /** Digital stick directions: stick 0 = left (axes 0,1), stick 1 = right (axes 2,3). */
  const STICK_DIRECTIONS = Object.freeze({
    LS_UP: { stick: 0, axis: 1, sign: -1 },
    LS_DOWN: { stick: 0, axis: 1, sign: 1 },
    LS_LEFT: { stick: 0, axis: 0, sign: -1 },
    LS_RIGHT: { stick: 0, axis: 0, sign: 1 },
    RS_UP: { stick: 1, axis: 1, sign: -1 },
    RS_DOWN: { stick: 1, axis: 1, sign: 1 },
    RS_LEFT: { stick: 1, axis: 0, sign: -1 },
    RS_RIGHT: { stick: 1, axis: 0, sign: 1 },
  });

  /** Hold-to-modify targets. LS_WALK scales the keyboard part of the left stick. */
  const MODIFIER_TARGETS = Object.freeze(['LS_WALK']);

  /** Editor groups, in display order. Every bindable target appears exactly once. */
  const TARGET_GROUPS = Object.freeze([
    { id: 'leftStick', targets: ['LS_UP', 'LS_DOWN', 'LS_LEFT', 'LS_RIGHT', 'LS', 'LS_WALK'] },
    { id: 'rightStick', targets: ['RS_UP', 'RS_DOWN', 'RS_LEFT', 'RS_RIGHT', 'RS'] },
    { id: 'face', targets: ['A', 'B', 'X', 'Y'] },
    { id: 'shoulders', targets: ['LB', 'RB', 'LT', 'RT'] },
    { id: 'dpad', targets: ['DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT'] },
    { id: 'system', targets: ['VIEW', 'MENU', 'GUIDE'] },
  ].map(Object.freeze));

  const ALL_TARGETS = Object.freeze(TARGET_GROUPS.flatMap((g) => g.targets));

  /** English fallbacks; the UI translates through `target_<NAME>` messages. */
  const TARGET_LABELS = Object.freeze({
    A: 'A', B: 'B', X: 'X', Y: 'Y',
    LB: 'Left bumper (LB)', RB: 'Right bumper (RB)',
    LT: 'Left trigger (LT)', RT: 'Right trigger (RT)',
    VIEW: 'View', MENU: 'Menu', GUIDE: 'Xbox button',
    LS: 'Left stick click (LS)', RS: 'Right stick click (RS)',
    DPAD_UP: 'D-pad up', DPAD_DOWN: 'D-pad down', DPAD_LEFT: 'D-pad left', DPAD_RIGHT: 'D-pad right',
    LS_UP: 'Left stick up', LS_DOWN: 'Left stick down', LS_LEFT: 'Left stick left', LS_RIGHT: 'Left stick right',
    RS_UP: 'Right stick up', RS_DOWN: 'Right stick down', RS_LEFT: 'Right stick left', RS_RIGHT: 'Right stick right',
    LS_WALK: 'Walk (hold to slow the left stick)',
  });

  /** Compact labels for the cheat sheet and input display. */
  const TARGET_SHORT = Object.freeze({
    A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT',
    VIEW: 'View', MENU: 'Menu', GUIDE: 'Xbox', LS: 'LS', RS: 'RS',
    DPAD_UP: 'D↑', DPAD_DOWN: 'D↓', DPAD_LEFT: 'D←', DPAD_RIGHT: 'D→',
    LS_UP: 'LS↑', LS_DOWN: 'LS↓', LS_LEFT: 'LS←', LS_RIGHT: 'LS→',
    RS_UP: 'RS↑', RS_DOWN: 'RS↓', RS_LEFT: 'RS←', RS_RIGHT: 'RS→',
    LS_WALK: 'Walk',
  });

  /** Mouse button codes; the position is MouseEvent.button. */
  const MOUSE_BUTTON_CODES = Object.freeze(['MouseLeft', 'MouseMiddle', 'MouseRight', 'MouseBack', 'MouseForward']);
  const WHEEL_CODES = Object.freeze(['WheelUp', 'WheelDown', 'WheelLeft', 'WheelRight']);

  /** Keys that may never be bound. Escape always releases the mouse. */
  const FORBIDDEN_CODES = Object.freeze(['Escape', 'Unidentified', '']);

  const LIMITS = Object.freeze({
    maxBindingsPerTarget: 4,
    maxProfiles: 60,
    maxNameLength: 60,
    maxRecentGames: 20,
    sensitivity: [1, 100],
    yRatio: [0.25, 4],
    antiDeadzone: [0, 0.6],
    curve: [0.4, 2.5],
    smoothingMs: [4, 80],
    walkFactor: [0.1, 0.9],
  });

  const EVENTS = Object.freeze({
    TO_PAGE: 'cloudpad:to-page',
    TO_EXT: 'cloudpad:to-ext',
    ENGINE_SHUTDOWN: 'cloudpad:engine-shutdown',
    BRIDGE_SHUTDOWN: 'cloudpad:bridge-shutdown',
  });

  /** While the sensitivity hotkey is held, these keys change the value by this much. */
  const ADJUST_STEPS = Object.freeze({ ArrowUp: 1, ArrowDown: -1, ArrowRight: 10, ArrowLeft: -10 });

  /** The id Chrome reports for an XInput pad; cloud-gaming sites recognise it. */
  const VIRTUAL_PAD_ID = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';

  const LANGUAGES = Object.freeze(['en', 'es', 'pt_BR']);

  const KEY_LABELS = Object.freeze({
    Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', CapsLock: 'Caps Lock',
    ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt', AltRight: 'R-Alt', MetaLeft: 'L-Win', MetaRight: 'R-Win', ContextMenu: 'Menu key',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
    Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: 'Intl \\',
    IntlRo: 'Intl Ro', IntlYen: 'Intl ¥',
    Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
    NumLock: 'Num Lock', ScrollLock: 'Scroll Lock', Pause: 'Pause', PrintScreen: 'Print Screen',
    NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /',
    NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter', NumpadEqual: 'Num =', NumpadComma: 'Num ,',
    MouseLeft: 'Left click', MouseRight: 'Right click', MouseMiddle: 'Middle click',
    MouseBack: 'Mouse back', MouseForward: 'Mouse forward',
    WheelUp: 'Wheel up', WheelDown: 'Wheel down', WheelLeft: 'Wheel left', WheelRight: 'Wheel right',
  });

  function isMouseCode(code) {
    return MOUSE_BUTTON_CODES.includes(code) || WHEEL_CODES.includes(code);
  }

  function isWheelCode(code) {
    return WHEEL_CODES.includes(code);
  }

  /** True for KeyboardEvent.code values and our mouse codes; false for forbidden or malformed ones. */
  function isValidInputCode(code) {
    if (typeof code !== 'string' || FORBIDDEN_CODES.includes(code)) return false;
    if (isMouseCode(code)) return true;
    return /^[A-Z][A-Za-z0-9]{1,31}$/.test(code);
  }

  /**
   * Human-readable label for an input code.
   * @param {string} code
   * @param {{layoutMap?: Map<string,string>, translate?: (key: string) => string}} [opts]
   *   layoutMap: from navigator.keyboard.getLayoutMap(), shows the user's real key caps.
   *   translate: returns a translated name for `key_<code>`, or '' when there is none.
   */
  function inputLabel(code, opts) {
    const o = opts || {};
    if (typeof code !== 'string') return '';
    if (o.translate) {
      const tr = o.translate('key_' + code);
      if (tr) return tr;
    }
    if (o.layoutMap && typeof o.layoutMap.get === 'function' && !isMouseCode(code)) {
      const ch = o.layoutMap.get(code);
      if (ch && ch.trim() && /^(Key|Digit|Backquote|Minus|Equal|Bracket|Backslash|Semicolon|Quote|Comma|Period|Slash|Intl)/.test(code)) {
        return ch.length === 1 ? ch.toUpperCase() : ch;
      }
    }
    if (KEY_LABELS[code]) return KEY_LABELS[code];
    let m = /^Key([A-Z])$/.exec(code);
    if (m) return m[1];
    m = /^Digit([0-9])$/.exec(code);
    if (m) return m[1];
    m = /^Numpad([0-9])$/.exec(code);
    if (m) return 'Num ' + m[1];
    return code.replace(/([a-z])([A-Z0-9])/g, '$1 $2');
  }

  /**
   * Extracts the game from an Xbox Cloud Gaming URL such as
   * https://www.xbox.com/en-US/play/launch/some-game/9NBLGGH1234X
   * @returns {{id: string, slug: string|null, title: string}|null}
   */
  function parseGameFromUrl(href) {
    let url;
    try { url = new URL(href); } catch (e) { return null; }
    if (!/(^|\.)xbox\.com$/i.test(url.hostname)) return null;
    const m = /\/launch\/([^/?#]+)(?:\/([^/?#]+))?/i.exec(url.pathname);
    if (!m) return null;
    let slug = safeDecode(m[1]).toLowerCase();
    let productId = m[2] && /^[A-Za-z0-9]{12}$/.test(m[2]) ? m[2].toUpperCase() : null;
    if (!productId && /^[A-Za-z0-9]{12}$/.test(m[1]) && /\d/.test(m[1])) {
      productId = m[1].toUpperCase();
      slug = null;
    }
    const id = productId || slug;
    if (!id || id.length > 120) return null;
    return { id, slug, title: slug ? titleFromSlug(slug) : id };
  }

  function safeDecode(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function titleFromSlug(slug) {
    return slug
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => (/^\d+$/.test(w) || w.length < 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
      .join(' ')
      .slice(0, 80);
  }

  /** True when a URL is part of Xbox Cloud Gaming rather than the store or other xbox.com pages. */
  function isPlayUrl(href) {
    let url;
    try { url = new URL(href); } catch (e) { return false; }
    if (/^play\.xbox\.com$/i.test(url.hostname)) return true;
    if (!/(^|\.)xbox\.com$/i.test(url.hostname)) return false;
    return /(^|\/)play(\/|$)/i.test(url.pathname);
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  return Object.freeze({
    BUTTONS, BUTTON_INDEX, STICK_DIRECTIONS, MODIFIER_TARGETS, TARGET_GROUPS, ALL_TARGETS,
    TARGET_LABELS, TARGET_SHORT, MOUSE_BUTTON_CODES, WHEEL_CODES, FORBIDDEN_CODES, LIMITS,
    EVENTS, ADJUST_STEPS, VIRTUAL_PAD_ID, LANGUAGES, KEY_LABELS,
    isMouseCode, isWheelCode, isValidInputCode, inputLabel, parseGameFromUrl, titleFromSlug,
    isPlayUrl, clamp,
  });
});
