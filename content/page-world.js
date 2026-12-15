/* CloudPad page-world script: shared/constants.js + shared/core.js + the engine.
 * The first two parts are copies; if you edit shared/constants.js or shared/core.js,
 * make the same change here (Chrome loads a file only once per frame, so the page
 * world needs its own copy). */

/* ---- shared/constants.js ---- */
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

/* ---- shared/core.js ---- */
/*
 * CloudPad - the virtual controller.
 *
 * Pure logic, no DOM: it turns key/mouse input into the state of a standard
 * gamepad (17 buttons, 4 axes). Time is always passed in, so the behaviour is
 * deterministic and unit-testable. The page-world engine wires DOM events to it.
 */
(function (root, factory) {
  'use strict';
  const isNode = typeof module === 'object' && module.exports;
  const constants = isNode ? require('./constants.js') : root.CloudPad.constants;
  const api = factory(constants);
  if (isNode) {
    module.exports = api;
  } else {
    root.CloudPad.core = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  /** A wheel tick is held for at least this long, and observed by at least one poll. */
  const WHEEL_PRESS_MS = 50;
  /** Release gap between queued wheel ticks, so the game sees separate presses. */
  const WHEEL_GAP_MS = 40;
  /** Unobserved wheel presses are dropped after this (the page isn't polling). */
  const WHEEL_STALE_MS = 1000;
  /** Further ticks queued while a pulse is running. */
  const WHEEL_MAX_PENDING = 2;
  /**
   * Single mouse deltas are clamped to this size. A fast flick with a high-DPI
   * mouse and raw input can legitimately exceed it, and at this size the stick
   * is saturated anyway, so clamping only limits the effect of a glitch.
   */
  const MOUSE_CLAMP_PX = 800;
  /** Scroll distance per wheel tick after the first event of a burst (one mouse-wheel notch). */
  const WHEEL_TICK_PX = 100;
  /** A pause this long starts a new scroll burst; its first event ticks at once. */
  const WHEEL_IDLE_MS = 250;
  /** deltaMode multipliers: pixels, lines, pages (pages use the page height). */
  const LINE_PX = 33;
  /** Mouse samples older than this are discarded regardless of smoothing. */
  const MOUSE_HISTORY_MS = 250;
  /** Below this virtual stick deflection, a real controller's stick takes over. */
  const MERGE_STICK_EPSILON = 0.02;

  const BUTTON_COUNT = C.BUTTONS.length;

  /** Maps the 1-100 sensitivity scale to stick deflection per (px/ms) of mouse speed. */
  function sensitivityToGain(sensitivity) {
    const s = C.clamp(Number(sensitivity) || 1, C.LIMITS.sensitivity[0], C.LIMITS.sensitivity[1]);
    return 0.02 * Math.pow(200, (s - 1) / 99);
  }

  /**
   * Converts mouse velocity (px/ms) into a stick position with sensitivity,
   * vertical ratio, response curve and anti-deadzone applied. Radial: the
   * direction of movement is preserved exactly.
   * @returns {[number, number]}
   */
  function shapeMouse(vx, vy, mouse) {
    const gain = sensitivityToGain(mouse.sensitivity);
    const sx = vx * gain;
    const sy = vy * gain * mouse.yRatio * (mouse.invertY ? -1 : 1);
    const mag = Math.hypot(sx, sy);
    if (!(mag > 1e-6)) return [0, 0];
    const shaped = Math.pow(Math.min(mag, 1), mouse.curve);
    const out = Math.min(1, mouse.antiDeadzone + (1 - mouse.antiDeadzone) * shaped);
    return [(sx / mag) * out, (sy / mag) * out];
  }

  /** Scales a vector down to length 1 if it is longer. */
  function clampRadial(x, y) {
    const mag = Math.hypot(x, y);
    if (mag > 1) return [x / mag, y / mag];
    return [x, y];
  }

  function cleanAxis(v) {
    if (Math.abs(v) < 1e-4) return 0;
    // Truncate (not round) so a normalized diagonal never exceeds length 1.
    return Math.trunc(v * 1e5) / 1e5;
  }

  class VirtualController {
    /** @param {object|null} profile a normalized profile, or null for "no bindings" */
    constructor(profile) {
      /** @type {Map<string, number>} input code -> time it went down */
      this.down = new Map();
      /** Scroll burst being turned into wheel ticks. */
      this.scrollBurst = { code: null, px: 0, at: -Infinity };
      /** @type {Map<string, {phase: string, since: number, observed: boolean, pending: number, created: number}>} */
      this.wheels = new Map();
      /** @type {{t: number, dx: number, dy: number}[]} */
      this.samples = [];
      this.setProfile(profile);
    }

    setProfile(profile) {
      this.profile = profile || null;
      this.codesByTarget = new Map();
      this.targetsByCode = new Map();
      const bindings = (profile && profile.bindings) || {};
      for (const target of C.ALL_TARGETS) {
        const codes = Array.isArray(bindings[target]) ? bindings[target].filter(C.isValidInputCode) : [];
        this.codesByTarget.set(target, codes);
        for (const code of codes) {
          if (!this.targetsByCode.has(code)) this.targetsByCode.set(code, []);
          this.targetsByCode.get(code).push(target);
        }
      }
      this.mouse = (profile && profile.mouse) || { stick: 'none', sensitivity: 50, yRatio: 1, invertY: false, antiDeadzone: 0, curve: 1, smoothingMs: 20 };
      this.keyboard = (profile && profile.keyboard) || { socd: 'last', walkFactor: 0.5 };
      // Inputs that are no longer bound must not stay "held".
      for (const code of Array.from(this.down.keys())) if (!this.targetsByCode.has(code)) this.down.delete(code);
      for (const code of Array.from(this.wheels.keys())) if (!this.targetsByCode.has(code)) this.wheels.delete(code);
      if (this.mouse.stick === 'none') this.samples = [];
    }

    isBound(code) {
      return this.targetsByCode.has(code);
    }

    get usesMouseStick() {
      return this.mouse.stick === 'left' || this.mouse.stick === 'right';
    }

    /** @returns {boolean} true when the code is bound (the caller should swallow the event) */
    press(code, t) {
      if (!this.targetsByCode.has(code)) return false;
      if (!this.down.has(code)) this.down.set(code, t);
      return true;
    }

    /** @returns {boolean} true when the code was held */
    release(code) {
      return this.down.delete(code);
    }

    /** Queues one wheel "click". @returns {boolean} true when the wheel direction is bound */
    wheel(code, t) {
      if (!this.targetsByCode.has(code)) return false;
      const w = this.wheels.get(code);
      if (!w) {
        this.wheels.set(code, { phase: 'press', since: t, observed: false, pending: 0, created: t });
      } else {
        w.pending = Math.min(WHEEL_MAX_PENDING, w.pending + 1);
      }
      return true;
    }

    /**
     * Turns scrolling into wheel ticks: the first event of a burst ticks at once
     * (one notch of a normal wheel), later events add up and tick every
     * WHEEL_TICK_PX, so touchpads and high-resolution wheels do not flood the game.
     * @returns {number} ticks queued (0 when unbound or still accumulating)
     */
    scroll(code, px, t) {
      if (!this.targetsByCode.has(code) || !(px > 0)) return 0;
      const b = this.scrollBurst;
      let ticks = 0;
      if (code !== b.code || t - b.at > WHEEL_IDLE_MS) {
        b.code = code;
        b.px = 0;
        ticks = 1;
      } else {
        b.px += px;
        while (b.px >= WHEEL_TICK_PX) {
          b.px -= WHEEL_TICK_PX;
          ticks += 1;
        }
      }
      b.at = t;
      for (let i = 0; i < ticks; i += 1) this.wheel(code, t);
      return ticks;
    }

    /** @returns {boolean} true when the motion was used */
    addMouseMotion(dx, dy, t) {
      if (!this.usesMouseStick) return false;
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
      const biggest = Math.max(Math.abs(dx), Math.abs(dy));
      if (biggest > MOUSE_CLAMP_PX) {
        // Keep the direction, limit the size.
        dx = (dx / biggest) * MOUSE_CLAMP_PX;
        dy = (dy / biggest) * MOUSE_CLAMP_PX;
      }
      this.samples.push({ t, dx, dy });
      const cutoff = t - MOUSE_HISTORY_MS;
      while (this.samples.length && this.samples[0].t < cutoff) this.samples.shift();
      if (this.samples.length > 512) this.samples.splice(0, this.samples.length - 512);
      return true;
    }

    /** Mouse speed in px/ms averaged over the smoothing window. */
    mouseVelocity(t) {
      const windowMs = C.clamp(this.mouse.smoothingMs || 20, C.LIMITS.smoothingMs[0], C.LIMITS.smoothingMs[1]);
      const from = t - windowMs;
      let sx = 0;
      let sy = 0;
      for (let i = this.samples.length - 1; i >= 0; i -= 1) {
        const s = this.samples[i];
        if (s.t <= from) break;
        if (s.t > t + 1) continue;
        sx += s.dx;
        sy += s.dy;
      }
      return [sx / windowMs, sy / windowMs];
    }

    releaseAll() {
      this.down.clear();
      this.wheels.clear();
      this.samples = [];
      this.scrollBurst = { code: null, px: 0, at: -Infinity };
    }

    /** Called when the mouse is released (pointer lock lost). */
    releaseMouse() {
      for (const code of Array.from(this.down.keys())) if (C.isMouseCode(code)) this.down.delete(code);
      this.wheels.clear();
      this.samples = [];
    }

    hasActivity() {
      return this.down.size > 0 || this.wheels.size > 0 || this.samples.length > 0;
    }

    _advanceWheels(t, observe) {
      for (const [code, w] of this.wheels) {
        if (w.phase === 'press' && !w.observed && t - w.since > WHEEL_STALE_MS) {
          this.wheels.delete(code);
          continue;
        }
        if (w.phase === 'press' && w.observed && t - w.since >= WHEEL_PRESS_MS) {
          w.phase = 'gap';
          w.since = t;
          w.observed = false;
        }
        if (w.phase === 'gap' && w.observed && t - w.since >= WHEEL_GAP_MS) {
          if (w.pending > 0) {
            w.pending -= 1;
            w.phase = 'press';
            w.since = t;
            w.observed = false;
          } else {
            this.wheels.delete(code);
            continue;
          }
        }
        if (observe) w.observed = true;
      }
    }

    /** Latest press time of any active input bound to the target, or -1. */
    _activeSince(target) {
      let latest = -1;
      const codes = this.codesByTarget.get(target);
      if (!codes) return -1;
      for (const code of codes) {
        const t = this.down.get(code);
        if (t !== undefined && t > latest) latest = t;
        const w = this.wheels.get(code);
        if (w && w.phase === 'press' && w.since > latest) latest = w.since;
      }
      return latest;
    }

    _axisFromKeys(negTarget, posTarget) {
      const neg = this._activeSince(negTarget);
      const pos = this._activeSince(posTarget);
      if (neg < 0 && pos < 0) return 0;
      if (neg >= 0 && pos >= 0) {
        if (this.keyboard.socd === 'neutral') return 0;
        return pos >= neg ? 1 : -1;
      }
      return pos >= 0 ? 1 : -1;
    }

    /**
     * Current controller state.
     * @param {number} t now, in the same clock as the event timestamps (performance.now())
     * @param {boolean} [observe=true] false for read-only peeks (input display) that must not
     *   advance wheel pulses the game hasn't seen yet
     * @returns {{buttons: number[], pressed: boolean[], axes: number[]}}
     */
    compute(t, observe) {
      const obs = observe !== false;
      this._advanceWheels(t, obs);
      const buttons = new Array(BUTTON_COUNT);
      const pressed = new Array(BUTTON_COUNT);
      for (let i = 0; i < BUTTON_COUNT; i += 1) {
        const on = this._activeSince(C.BUTTONS[i]) >= 0;
        buttons[i] = on ? 1 : 0;
        pressed[i] = on;
      }
      let lx = this._axisFromKeys('LS_LEFT', 'LS_RIGHT');
      let ly = this._axisFromKeys('LS_UP', 'LS_DOWN');
      let rx = this._axisFromKeys('RS_LEFT', 'RS_RIGHT');
      let ry = this._axisFromKeys('RS_UP', 'RS_DOWN');
      [lx, ly] = clampRadial(lx, ly);
      [rx, ry] = clampRadial(rx, ry);
      if (this._activeSince('LS_WALK') >= 0) {
        const f = C.clamp(this.keyboard.walkFactor || 0.5, C.LIMITS.walkFactor[0], C.LIMITS.walkFactor[1]);
        lx *= f;
        ly *= f;
      }
      if (this.usesMouseStick) {
        const [vx, vy] = this.mouseVelocity(t);
        const [mx, my] = shapeMouse(vx, vy, this.mouse);
        if (this.mouse.stick === 'right') {
          [rx, ry] = clampRadial(rx + mx, ry + my);
        } else {
          [lx, ly] = clampRadial(lx + mx, ly + my);
        }
      }
      return { buttons, pressed, axes: [cleanAxis(lx), cleanAxis(ly), cleanAxis(rx), cleanAxis(ry)] };
    }
  }

  /**
   * Merges a real gamepad into a computed state (in place): buttons are OR-ed
   * (analog values take the max) and each stick follows the virtual input when
   * it is deflected, otherwise the real stick.
   */
  function mergeReal(state, real) {
    if (!real || !real.buttons) return state;
    for (let i = 0; i < BUTTON_COUNT; i += 1) {
      const rb = real.buttons[i];
      if (!rb) continue;
      const value = typeof rb.value === 'number' ? rb.value : (rb.pressed ? 1 : 0);
      if (value > state.buttons[i]) state.buttons[i] = value;
      if (rb.pressed) state.pressed[i] = true;
    }
    const axes = real.axes || [];
    for (let s = 0; s < 2; s += 1) {
      const vx = state.axes[s * 2];
      const vy = state.axes[s * 2 + 1];
      if (Math.hypot(vx, vy) < MERGE_STICK_EPSILON && axes.length > s * 2 + 1) {
        state.axes[s * 2] = cleanAxis(Number(axes[s * 2]) || 0);
        state.axes[s * 2 + 1] = cleanAxis(Number(axes[s * 2 + 1]) || 0);
      }
    }
    return state;
  }

  /**
   * Reads a wheel event as one wheel direction and a distance in pixels.
   * macOS turns Shift+wheel into horizontal scrolling; Shift is often a held
   * game key (sprint), so there it is read as vertical again.
   * @returns {{code: string, px: number} | null}
   */
  function wheelInput(deltaX, deltaY, deltaMode, shiftKey, isMac, pageHeight) {
    const unit = deltaMode === 1 ? LINE_PX : deltaMode === 2 ? (pageHeight || 800) : 1;
    let dx = (Number(deltaX) || 0) * unit;
    let dy = (Number(deltaY) || 0) * unit;
    if (isMac && shiftKey && dy === 0 && dx !== 0) {
      dy = dx;
      dx = 0;
    }
    if (Math.abs(dy) >= Math.abs(dx)) {
      if (dy === 0) return null;
      return { code: dy < 0 ? 'WheelUp' : 'WheelDown', px: Math.abs(dy) };
    }
    return { code: dx < 0 ? 'WheelLeft' : 'WheelRight', px: Math.abs(dx) };
  }

  /** True when two computed states are identical. */
  function sameState(a, b) {
    if (!a || !b) return false;
    for (let i = 0; i < BUTTON_COUNT; i += 1) {
      if (a.buttons[i] !== b.buttons[i] || a.pressed[i] !== b.pressed[i]) return false;
    }
    for (let i = 0; i < 4; i += 1) if (a.axes[i] !== b.axes[i]) return false;
    return true;
  }

  return Object.freeze({
    VirtualController, sensitivityToGain, shapeMouse, clampRadial, mergeReal, sameState, wheelInput,
    WHEEL_PRESS_MS, WHEEL_GAP_MS, WHEEL_STALE_MS, WHEEL_TICK_PX, WHEEL_IDLE_MS, MOUSE_CLAMP_PX, BUTTON_COUNT,
  });
});

/* ---- engine ---- */
/*
 * CloudPad - page-world engine.
 *
 * Runs in the page's own JavaScript world at document_start, before any site
 * script, so that navigator.getGamepads() can report a virtual controller.
 * It receives its configuration from the extension bridge (content/bridge.js)
 * through DOM CustomEvents whose detail is a JSON string, and it never touches
 * chrome.* APIs. The tester page loads this same file.
 *
 * Anything this engine can send, a page script can forge. So the bridge never
 * stores data because of a message from here: the in-game hotkeys (cheat sheet,
 * sensitivity) are handled by the bridge from trusted key events, and this
 * engine leaves those keys alone.
 */
(function () {
  'use strict';

  const root = globalThis;
  const NS = root.CloudPad;
  if (!NS || !NS.constants || !NS.core) return;
  const C = NS.constants;
  const core = NS.core;
  const IS_EXTENSION_PAGE = location.protocol === 'chrome-extension:';
  if (!IS_EXTENSION_PAGE) {
    // Don't leave our namespace visible to the site.
    try { delete root.CloudPad; } catch (e) { root.CloudPad = undefined; }
  }

  // An older copy (from before an extension update) restores the native API and detaches.
  document.dispatchEvent(new CustomEvent(C.EVENTS.ENGINE_SHUTDOWN));

  const navProto = Navigator.prototype;
  const nativeGetGamepads = navProto.getGamepads;
  const nativeAddEventListener = EventTarget.prototype.addEventListener;
  const nativeRemoveEventListener = EventTarget.prototype.removeEventListener;
  if (typeof nativeGetGamepads !== 'function') return;

  const GamepadProto = typeof root.Gamepad === 'function' ? root.Gamepad.prototype : Object.prototype;
  const ButtonProto = typeof root.GamepadButton === 'function' ? root.GamepadButton.prototype : Object.prototype;
  const GamepadEventProto = typeof root.GamepadEvent === 'function' ? root.GamepadEvent.prototype : null;
  const IS_MAC = /Mac/i.test(navigator.platform || '');

  const INTERACTIVE_SELECTOR = [
    'button', 'a[href]', 'input', 'textarea', 'select', 'label', 'summary',
    '[role="button"]', '[role="link"]', '[role="menuitem"]', '[role="slider"]',
    '[role="checkbox"]', '[role="switch"]', '[role="tab"]', '[role="option"]',
    '[contenteditable=""]', '[contenteditable="true"]',
  ].join(',');
  /** How long the "is a stream showing" answer is reused. */
  const STREAM_CHECK_MS = 250;
  /** A pointer-lock request that neither succeeded nor failed by then is forgotten. */
  const LOCK_REQUEST_TIMEOUT_MS = 3000;
  /** The rest of the capturing click (mouseup, click) arrives within this time; it is hidden from the page. */
  const CAPTURE_GRACE_MS = 600;
  /** Rumble effects without a real controller finish after at most this long. */
  const MAX_EFFECT_MS = 5000;

  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  const pad = new core.VirtualController(null);
  const listeners = [];
  /** Keys whose keydown was hidden from the page; only their keyups are hidden too. */
  const swallowedKeys = new Set();
  let profile = null;
  let settings = {
    controllerMode: 'merge',
    keyboardLock: true,
    hotkeys: { cheatsheet: null, sensitivity: null },
  };
  let wantsMouse = false;
  let captureSelector = null;
  let ignorePlayCheck = false;
  let active = false;
  let padVisible = false;
  let syncQueued = false;
  let hudMode = 'none';
  let lastState = null;
  let lastSnapshot = null;
  let lastRealTimestamp = -1;
  let currentRealPad = null;
  let lastPollAt = 0;
  let pollingReported = false;
  let ownLock = false;
  let lockRequestAt = 0;
  let lockListenersOn = false;
  let skipNextMove = false;
  let swallowClicksUntil = 0;
  let adjustActive = false;
  let keyboardLocked = false;
  let streamCheckAt = -Infinity;
  let streamCheckValue = false;
  let effectSeq = 0;
  let hudRaf = 0;
  let lastHud = '';
  let lastHudAt = 0;
  let statusTimer = 0;
  let shutDown = false;
  let ownerBridge = null;
  let debugInputs = false;

  /* ------------------------------------------------------------ helpers */

  function on(target, type, fn, opts) {
    nativeAddEventListener.call(target, type, fn, opts);
    listeners.push([target, type, fn, opts]);
  }

  function emit(msg) {
    document.dispatchEvent(new CustomEvent(C.EVENTS.TO_EXT, { detail: JSON.stringify(msg) }));
  }

  function cancel(e) {
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation();
  }

  function isLocked() {
    return !!document.pointerLockElement;
  }

  let playCheckHref = '';
  let playCheckValue = false;
  function inPlayContext() {
    if (ignorePlayCheck) return true;
    if (location.href !== playCheckHref) {
      playCheckHref = location.href;
      playCheckValue = C.isPlayUrl(playCheckHref);
    }
    return playCheckValue;
  }

  function engaged() {
    return active && inPlayContext();
  }

  /** The event's real path: at window level, e.target stops at a shadow host. */
  function eventPath(e) {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    return path.length ? path : [e.target];
  }

  function isEditableElement(el) {
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      return !['button', 'checkbox', 'radio', 'range', 'reset', 'submit', 'image', 'color', 'file'].includes(type);
    }
    return false;
  }

  function isEditableEvent(e) {
    for (const node of eventPath(e)) {
      if (node instanceof Element) return isEditableElement(node);
    }
    return false;
  }

  function pathMatches(path, selector) {
    try {
      for (const node of path) {
        if (node instanceof Element && node.matches(selector)) return true;
      }
    } catch (e) { /* invalid selector */ }
    return false;
  }

  function findStreamVideo() {
    let best = null;
    let bestArea = 0;
    const minArea = window.innerWidth * window.innerHeight * 0.12;
    for (const v of document.querySelectorAll('video')) {
      if (v.readyState < 2 && !v.srcObject) continue;
      const r = v.getBoundingClientRect();
      const area = r.width * r.height;
      if (area > bestArea && area >= minArea) {
        best = v;
        bestArea = area;
      }
    }
    return best;
  }

  function streamPresent() {
    const now = performance.now();
    if (now - streamCheckAt > STREAM_CHECK_MS) {
      streamCheckAt = now;
      streamCheckValue = !!findStreamVideo();
    }
    return streamCheckValue;
  }

  /**
   * Keys become controller input once a game stream is showing (or the mouse
   * is captured). Before that, e.g. in the game library, the keyboard works
   * as usual: Tab, Enter and Space navigate the page.
   */
  function inputReady() {
    return ownLock || !!captureSelector || streamPresent();
  }

  function isCaptureClick(e) {
    if (e.button !== 0) return false;
    const path = eventPath(e);
    if (captureSelector) return pathMatches(path, captureSelector);
    if (pathMatches(path, INTERACTIVE_SELECTOR)) return false;
    const video = findStreamVideo();
    if (!video) return false;
    const r = video.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  }

  /* -------------------------------------------------- virtual gamepad */

  function makeButton(isPressed, value) {
    const b = Object.create(ButtonProto);
    Object.defineProperties(b, {
      pressed: { value: isPressed, enumerable: true },
      touched: { value: isPressed || value > 0, enumerable: true },
      value: { value, enumerable: true },
    });
    return b;
  }

  const actuator = Object.freeze({
    type: 'dual-rumble',
    effects: Object.freeze(['dual-rumble', 'trigger-rumble']),
    playEffect(type, params) {
      const real = currentRealPad;
      if (real && real.vibrationActuator && typeof real.vibrationActuator.playEffect === 'function') {
        try { return real.vibrationActuator.playEffect(type, params); } catch (e) { return Promise.reject(e); }
      }
      if (!actuator.effects.includes(type)) {
        return Promise.reject(new DOMException('Unsupported haptic effect type', 'NotSupportedError'));
      }
      // Like a real controller: finish after the effect's duration, or report
      // 'preempted' when a newer effect or a reset replaces it.
      const id = ++effectSeq;
      const p = params || {};
      const ms = Math.min(MAX_EFFECT_MS, Math.max(0, Number(p.startDelay) || 0) + Math.max(0, Number(p.duration) || 0));
      return new Promise((resolve) => setTimeout(() => resolve(id === effectSeq ? 'complete' : 'preempted'), ms));
    },
    reset() {
      effectSeq += 1;
      const real = currentRealPad;
      if (real && real.vibrationActuator && typeof real.vibrationActuator.reset === 'function') {
        try { return real.vibrationActuator.reset(); } catch (e) { return Promise.reject(e); }
      }
      return Promise.resolve('complete');
    },
  });

  function makeGamepad(state, timestamp) {
    const buttons = new Array(state.buttons.length);
    for (let i = 0; i < buttons.length; i += 1) buttons[i] = makeButton(state.pressed[i], state.buttons[i]);
    const gp = Object.create(GamepadProto);
    Object.defineProperties(gp, {
      id: { value: C.VIRTUAL_PAD_ID, enumerable: true },
      index: { value: 0, enumerable: true },
      connected: { value: true, enumerable: true },
      timestamp: { value: timestamp, enumerable: true },
      mapping: { value: 'standard', enumerable: true },
      axes: { value: Object.freeze(state.axes.slice()), enumerable: true },
      buttons: { value: Object.freeze(buttons), enumerable: true },
      vibrationActuator: { value: actuator, enumerable: true },
    });
    return gp;
  }

  function firstRealPad(real) {
    if (!real) return null;
    for (const g of real) if (g && g.connected && g.mapping === 'standard') return g;
    return null;
  }

  /**
   * The virtual pad as the page sees it right now. A new snapshot object is
   * created only when something changed, like a real Chrome gamepad.
   */
  function snapshot(real, observe) {
    const now = performance.now();
    const state = pad.compute(now, observe);
    const realPad = settings.controllerMode === 'merge' ? firstRealPad(real) : null;
    currentRealPad = realPad;
    if (realPad) core.mergeReal(state, realPad);
    const realTs = realPad ? realPad.timestamp : -1;
    if (lastSnapshot && core.sameState(state, lastState) && realTs === lastRealTimestamp) return lastSnapshot;
    lastState = state;
    lastRealTimestamp = realTs;
    lastSnapshot = makeGamepad(state, now);
    return lastSnapshot;
  }

  function readNative(self) {
    return nativeGetGamepads.call(self instanceof Navigator ? self : navigator);
  }

  function getGamepads() {
    const real = readNative(this);
    const visible = engaged();
    if (visible !== padVisible) queueSync();
    if (!visible) return real;
    lastPollAt = performance.now();
    if (!pollingReported) {
      pollingReported = true;
      emitStatus();
    }
    return [snapshot(real, true), null, null, null];
  }

  function makeGamepadEvent(type, gamepad) {
    const ev = new Event(type);
    try {
      if (GamepadEventProto) Object.setPrototypeOf(ev, GamepadEventProto);
    } catch (e) { /* plain Event is fine */ }
    Object.defineProperty(ev, 'gamepad', { value: gamepad, enumerable: true });
    return ev;
  }

  function announceVirtualPad() {
    window.dispatchEvent(makeGamepadEvent('gamepadconnected', snapshot(readNative(navigator), false)));
  }

  function announceDisconnect() {
    const last = lastSnapshot || makeGamepad(pad.compute(performance.now(), false), performance.now());
    const gone = Object.create(GamepadProto);
    Object.defineProperties(gone, Object.assign(Object.getOwnPropertyDescriptors(last), {
      connected: { value: false, enumerable: true },
    }));
    window.dispatchEvent(makeGamepadEvent('gamepaddisconnected', gone));
    lastSnapshot = null;
    lastState = null;
    // Real controllers were hidden while the virtual pad showed; tell the page about them again.
    for (const g of readNative(navigator) || []) {
      if (!g || !g.connected) continue;
      try {
        window.dispatchEvent(new GamepadEvent('gamepadconnected', { gamepad: g }));
      } catch (e) { /* ignore */ }
    }
  }

  function addEventListenerHook(type, listener, options) {
    const result = nativeAddEventListener.call(this, type, listener, options);
    // Sites often wait for 'gamepadconnected' before polling. Our pad is already
    // connected, so greet listeners that subscribe after it was announced.
    if (type === 'gamepadconnected' && this === window && listener && padVisible) {
      setTimeout(() => {
        if (!padVisible) return;
        const ev = makeGamepadEvent('gamepadconnected', snapshot(readNative(navigator), false));
        try {
          if (typeof listener === 'function') listener.call(window, ev);
          else if (typeof listener.handleEvent === 'function') listener.handleEvent(ev);
        } catch (err) {
          setTimeout(() => { throw err; });
        }
      }, 0);
    }
    return result;
  }

  function onNativeGamepadEvent(e) {
    // While the virtual pad shows, the page only ever sees the virtual pad.
    if (padVisible && e.isTrusted) e.stopImmediatePropagation();
  }

  /* ---------------------------------------------------------- input */

  function onKeyDown(e) {
    if (!engaged() || !e.isTrusted || e.isComposing) return;
    const code = e.code;
    if (!code) return;
    const hk = settings.hotkeys || {};
    // The bridge handles the in-game hotkeys, and the arrow keys while adjusting.
    if (code === hk.cheatsheet || code === hk.sensitivity) return;
    if (adjustActive && hasOwn(C.ADJUST_STEPS, code)) return;
    if (!ownLock && isEditableEvent(e)) return;
    if (!inputReady()) return;
    if (pad.press(code, e.timeStamp)) {
      swallowedKeys.add(code);
      cancel(e);
      if (debugInputs && !e.repeat) emit({ type: 'input', code });
    }
  }

  function onKeyUp(e) {
    if (!e.isTrusted || !e.code) return;
    pad.release(e.code);
    if (swallowedKeys.delete(e.code)) cancel(e);
  }

  function onPointerButton(e) {
    // Pointer events are never default-prevented (that would cancel the
    // compatibility mouse events), only hidden from the page. The capturing
    // click is recognised here already, so the page never sees half of it.
    if (!engaged() || !e.isTrusted) return;
    if (e.type === 'pointerdown' && !isLocked() && wantsMouse && isCaptureClick(e)) {
      swallowClicksUntil = performance.now() + CAPTURE_GRACE_MS;
    }
    if (ownLock || performance.now() < swallowClicksUntil) e.stopImmediatePropagation();
  }

  function onMouseDown(e) {
    if (!engaged() || !e.isTrusted) return;
    if (!ownLock) {
      // A pointer lock the page took itself is left alone.
      if (!isLocked() && wantsMouse && isCaptureClick(e)) {
        cancel(e);
        swallowClicksUntil = performance.now() + CAPTURE_GRACE_MS;
        requestLock();
      }
      return;
    }
    cancel(e);
    const code = C.MOUSE_BUTTON_CODES[e.button];
    if (code && pad.press(code, e.timeStamp) && debugInputs) emit({ type: 'input', code });
  }

  function onMouseUp(e) {
    if (!e.isTrusted) return;
    const code = C.MOUSE_BUTTON_CODES[e.button];
    const held = code ? pad.release(code) : false;
    if (held || (engaged() && (ownLock || performance.now() < swallowClicksUntil))) cancel(e);
  }

  function onClickLike(e) {
    if (!engaged() || !e.isTrusted) return;
    if (ownLock || performance.now() < swallowClicksUntil) cancel(e);
  }

  function onMouseMove(e) {
    if (!ownLock || !e.isTrusted || !engaged()) return;
    e.stopImmediatePropagation();
    if (skipNextMove) {
      // Chrome can report a large bogus delta on the first move after locking.
      skipNextMove = false;
      return;
    }
    pad.addMouseMotion(e.movementX, e.movementY, e.timeStamp);
  }

  /** pointermove, and pointerrawupdate while the mouse is ours. */
  function onPointerMove(e) {
    if (ownLock && e.isTrusted && engaged()) e.stopImmediatePropagation();
  }

  function onWheel(e) {
    if (!ownLock || !e.isTrusted || !engaged()) return;
    cancel(e);
    const w = core.wheelInput(e.deltaX, e.deltaY, e.deltaMode, e.shiftKey, IS_MAC, window.innerHeight);
    if (w && pad.scroll(w.code, w.px, e.timeStamp) > 0 && debugInputs) emit({ type: 'input', code: w.code });
  }

  function releaseEverything() {
    pad.releaseAll();
    swallowedKeys.clear();
  }

  function onWindowBlur(e) {
    // A capture listener on window also sees every element's blur; only the
    // window itself losing focus means keys may be released unseen.
    if (e.target === window) releaseEverything();
  }

  function onVisibility() {
    if (document.visibilityState !== 'visible') releaseEverything();
  }

  /* --------------------------------------------------- pointer lock */

  /** Listeners needed only while the mouse is ours (a wheel listener slows page scrolling). */
  const LOCK_LISTENERS = [
    ['wheel', onWheel, { capture: true, passive: false }],
    ['pointerrawupdate', onPointerMove, { capture: true }],
  ];

  function setLockListeners(enable) {
    if (enable === lockListenersOn) return;
    lockListenersOn = enable;
    for (const [type, fn, opts] of LOCK_LISTENERS) {
      (enable ? nativeAddEventListener : nativeRemoveEventListener).call(window, type, fn, opts);
    }
  }

  function lockOnce(el, raw) {
    const p = raw ? el.requestPointerLock({ unadjustedMovement: true }) : el.requestPointerLock();
    return p && typeof p.then === 'function' ? p : Promise.resolve();
  }

  async function requestLock() {
    const now = performance.now();
    // One request at a time: a second one (double-click) would only fail.
    if (lockRequestAt && now - lockRequestAt < LOCK_REQUEST_TIMEOUT_MS) return;
    lockRequestAt = now;
    const el = document.documentElement;
    const raw = !!(profile && profile.mouse && profile.mouse.rawInput);
    try {
      await lockOnce(el, raw);
    } catch (err) {
      if (raw && err && err.name === 'NotSupportedError') {
        try {
          await lockOnce(el, false);
        } catch (err2) {
          lockFailed(err2);
        }
        return;
      }
      lockFailed(err);
    }
  }

  // Chrome reports a failure both through the promise and a 'pointerlockerror'
  // event; only the promise is used, so each failure is reported once.
  async function lockFailed(err) {
    lockRequestAt = 0;
    if (ownLock) return;
    let denied = false;
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const status = await navigator.permissions.query({ name: 'pointer-lock' });
        denied = status.state === 'denied';
      }
    } catch (e) { /* permission name not supported */ }
    const message = String((err && err.message) || '');
    emit({
      type: 'lock-error',
      reason: denied ? 'denied' : (/exited|too soon|before/i.test(message) ? 'cooldown' : 'other'),
    });
  }

  function exitOwnLock() {
    if (!ownLock) return;
    try { document.exitPointerLock(); } catch (e) { /* ignore */ }
  }

  function loseLock() {
    ownLock = false;
    setLockListeners(false);
    pad.releaseMouse();
  }

  function onPointerLockChange() {
    const el = document.pointerLockElement;
    if (el) {
      // Ours only if we asked for it; a lock the page takes itself is not ours.
      const mine = lockRequestAt !== 0 && el === document.documentElement;
      lockRequestAt = 0;
      if (mine && !ownLock) {
        ownLock = true;
        skipNextMove = true;
        setLockListeners(true);
      } else if (!mine && ownLock) {
        loseLock();
      }
    } else if (ownLock) {
      loseLock();
    }
    emitStatus();
  }

  /* -------------------------------------------------- keyboard lock */

  function updateKeyboardLock() {
    const kb = navigator.keyboard;
    if (!kb || typeof kb.lock !== 'function') return;
    const want = engaged() && settings.keyboardLock && !!document.fullscreenElement;
    if (want && !keyboardLocked) {
      keyboardLocked = true;
      kb.lock().catch(() => { keyboardLocked = false; });
    } else if (!want && keyboardLocked) {
      keyboardLocked = false;
      try { kb.unlock(); } catch (e) { /* ignore */ }
    }
  }

  function onFullscreenChange() {
    updateKeyboardLock();
    emitStatus();
  }

  /* ------------------------------------------------- input display */

  function hudLoop() {
    hudRaf = 0;
    if (!engaged() || hudMode === 'none' || shutDown) return;
    const now = performance.now();
    if (now - lastHudAt >= 33) {
      lastHudAt = now;
      const state = pad.compute(now, false);
      const real = settings.controllerMode === 'merge' ? firstRealPad(readNative(navigator)) : null;
      if (real) core.mergeReal(state, real);
      let mask = 0;
      for (let i = 0; i < state.pressed.length; i += 1) if (state.pressed[i]) mask |= (1 << i);
      const axes = state.axes.map((v) => Math.round(v * 100) / 100);
      const key = mask + '|' + axes.join(',') + '|' + state.buttons[6] + '|' + state.buttons[7];
      if (key !== lastHud) {
        lastHud = key;
        emit({ type: 'hud', mask, axes, lt: state.buttons[6], rt: state.buttons[7] });
      }
    }
    hudRaf = requestAnimationFrame(hudLoop);
  }

  function restartHud() {
    if (hudRaf) cancelAnimationFrame(hudRaf);
    hudRaf = 0;
    lastHud = '';
    if (engaged() && hudMode !== 'none') hudRaf = requestAnimationFrame(hudLoop);
  }

  /* ---------------------------------------------------- lifecycle */

  function emitStatus() {
    emit({
      type: 'status',
      active,
      engaged: engaged(),
      locked: ownLock,
      foreignLock: isLocked() && !ownLock,
      polling: performance.now() - lastPollAt < 1500,
      wantsMouse,
      fullscreen: !!document.fullscreenElement,
      keyboardLocked,
    });
  }

  /**
   * Shows or hides the virtual pad when "on, and on a play page" changes,
   * e.g. after the site navigates without reloading, and tells the page.
   */
  function syncVisibility() {
    syncQueued = false;
    if (shutDown) return;
    const next = engaged();
    if (next === padVisible) return;
    padVisible = next;
    if (next) {
      announceVirtualPad();
    } else {
      releaseEverything();
      exitOwnLock();
      announceDisconnect();
      pollingReported = false;
    }
    updateKeyboardLock();
    restartHud();
    emitStatus();
  }

  function queueSync() {
    if (syncQueued || shutDown) return;
    syncQueued = true;
    setTimeout(syncVisibility, 0);
  }

  function setActive(next) {
    if (next === active) return;
    active = next;
    if (!active) {
      releaseEverything();
      exitOwnLock();
    }
    syncVisibility();
    updateKeyboardLock();
    emitStatus();
  }

  /** The bridge's sensitivity adjuster: a number while open, null when closed. */
  function applyAdjust(value) {
    const open = typeof value === 'number' && Number.isFinite(value);
    if (open && !adjustActive) {
      // The arrow keys now change the sensitivity: let go of any that drive the pad.
      for (const code of Object.keys(C.ADJUST_STEPS)) {
        pad.release(code);
        swallowedKeys.delete(code);
      }
    }
    adjustActive = open;
    if (open && profile && profile.mouse) {
      const [min, max] = C.LIMITS.sensitivity;
      profile.mouse.sensitivity = C.clamp(Math.round(value), min, max);
    }
  }

  function applyConfig(msg) {
    profile = msg.profile && typeof msg.profile === 'object' ? msg.profile : null;
    const s = msg.settings || {};
    settings = {
      controllerMode: s.controllerMode === 'virtual' ? 'virtual' : 'merge',
      keyboardLock: s.keyboardLock !== false,
      hotkeys: s.hotkeys || { cheatsheet: null, sensitivity: null },
    };
    captureSelector = typeof msg.captureSelector === 'string' && msg.captureSelector ? msg.captureSelector : null;
    ignorePlayCheck = !!msg.ignorePlayCheck || IS_EXTENSION_PAGE;
    hudMode = typeof msg.hud === 'string' ? msg.hud : 'none';
    wantsMouse = !!msg.wantsMouse;
    debugInputs = !!msg.debugInputs;
    applyAdjust(msg.adjust);
    pad.setProfile(profile);
    lastSnapshot = null;
    lastState = null;
    if (!wantsMouse) exitOwnLock();
    setActive(!!msg.enabled && !!profile);
    syncVisibility();
    updateKeyboardLock();
    restartHud();
    emitStatus();
  }

  function onMessage(e) {
    if (typeof e.detail !== 'string') return;
    let msg;
    try { msg = JSON.parse(e.detail); } catch (err) { return; }
    if (!msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'config':
        ownerBridge = typeof msg.bridge === 'string' ? msg.bridge : null;
        applyConfig(msg);
        break;
      case 'adjust':
        applyAdjust(msg.value);
        break;
      case 'release-all':
        releaseEverything();
        break;
      case 'release-mouse':
        if (isLocked()) document.exitPointerLock();
        break;
      case 'get-status':
        emitStatus();
        break;
      case 'shutdown':
        // Only the bridge that configured us may stop us: a stale bridge left
        // over from an extension update must not stop a freshly injected engine.
        if (ownerBridge && msg.bridge === ownerBridge) shutdown();
        break;
      default:
        break;
    }
  }

  function shutdown() {
    if (shutDown) return;
    setActive(false);
    shutDown = true;
    setLockListeners(false);
    for (const [target, type, fn, opts] of listeners) nativeRemoveEventListener.call(target, type, fn, opts);
    listeners.length = 0;
    if (navProto.getGamepads === getGamepads) {
      Object.defineProperty(navProto, 'getGamepads', { value: nativeGetGamepads, writable: true, configurable: true, enumerable: true });
    }
    if (EventTarget.prototype.addEventListener === addEventListenerHook) {
      Object.defineProperty(EventTarget.prototype, 'addEventListener', { value: nativeAddEventListener, writable: true, configurable: true, enumerable: true });
    }
    if (hudRaf) cancelAnimationFrame(hudRaf);
    clearInterval(statusTimer);
  }

  /* ---------------------------------------------------------- start */

  Object.defineProperty(navProto, 'getGamepads', { value: getGamepads, writable: true, configurable: true, enumerable: true });
  Object.defineProperty(EventTarget.prototype, 'addEventListener', { value: addEventListenerHook, writable: true, configurable: true, enumerable: true });

  const capture = { capture: true };
  on(window, 'keydown', onKeyDown, capture);
  on(window, 'keyup', onKeyUp, capture);
  on(window, 'mousedown', onMouseDown, capture);
  on(window, 'mouseup', onMouseUp, capture);
  on(window, 'click', onClickLike, capture);
  on(window, 'auxclick', onClickLike, capture);
  on(window, 'dblclick', onClickLike, capture);
  on(window, 'contextmenu', onClickLike, capture);
  on(window, 'pointerdown', onPointerButton, capture);
  on(window, 'pointerup', onPointerButton, capture);
  on(window, 'mousemove', onMouseMove, capture);
  on(window, 'pointermove', onPointerMove, capture);
  on(window, 'blur', onWindowBlur, capture);
  on(window, 'gamepadconnected', onNativeGamepadEvent, capture);
  on(window, 'gamepaddisconnected', onNativeGamepadEvent, capture);
  // The site navigates without reloading; show or hide the pad as the URL changes.
  on(window, 'popstate', queueSync, false);
  if (root.navigation && typeof root.navigation.addEventListener === 'function') {
    on(root.navigation, 'currententrychange', queueSync, false);
  }
  on(document, 'visibilitychange', onVisibility, false);
  on(document, 'pointerlockchange', onPointerLockChange, false);
  on(document, 'fullscreenchange', onFullscreenChange, false);
  on(document, C.EVENTS.TO_PAGE, onMessage, false);
  on(document, C.EVENTS.ENGINE_SHUTDOWN, shutdown, false);

  // A fallback for URL changes, and reports polling stopping/starting (a stream ending).
  statusTimer = setInterval(() => {
    syncVisibility();
    if (!padVisible) return;
    const polling = performance.now() - lastPollAt < 1500;
    if (polling !== pollingReported) {
      pollingReported = polling;
      emitStatus();
    }
  }, 1000);

  emit({ type: 'hello' });
})();
