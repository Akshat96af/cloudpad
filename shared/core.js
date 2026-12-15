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
