/*
 * CloudPad - content-script bridge (isolated world).
 *
 * - Reads presets/settings from chrome.storage and configures the page-world
 *   engine (content/page-world.js) through DOM CustomEvents.
 * - Draws the in-game overlay: notifications, mouse-capture hint, cheat sheet,
 *   sensitivity adjuster and input display. The overlay lives in a shadow root
 *   promoted to the top layer, so it stays visible in fullscreen.
 * - Handles the in-game hotkeys (cheat sheet, sensitivity adjuster) from
 *   trusted key events, and saves the adjusted sensitivity itself.
 * - Detects the launched game for per-game preset auto-switching.
 * - Answers status requests from the popup.
 *
 * Page scripts can dispatch the same DOM events as the page-world engine, so
 * nothing the engine sends is trusted to change storage or settings.
 */
(function () {
  'use strict';

  const NS = globalThis.CloudPad;
  if (!NS || !NS.constants || !NS.profiles || !NS.i18n) return;
  if (window.top !== window) return;
  const C = NS.constants;
  const P = NS.profiles;
  const I18N = NS.i18n;

  // An older bridge steps aside: one in this same isolated world directly, one
  // from before an extension update (its context is dead) on the shutdown event.
  if (typeof NS.stopBridge === 'function') {
    try { NS.stopBridge(); } catch (e) { /* ignore */ }
  }
  document.dispatchEvent(new CustomEvent(C.EVENTS.BRIDGE_SHUTDOWN));

  const BRIDGE_ID = 'b' + Math.random().toString(36).slice(2) + Date.now().toString(36);

  let raw = {};
  let state = P.normalizeState({});
  let loaded = false;
  let superseded = false;
  let contextLost = false;
  let t = I18N.createTranslator(null, null);
  let currentLang = null;
  let layoutMap = null;
  let engineSeen = false;
  let engineStatus = null;
  let streamDetected = false;
  let currentGame = null;
  let lastHref = '';
  let notDetectedSince = 0;
  let notDetectedShown = false;
  let wasLocked = false;
  let pendingAutoToast = null;
  let lastLockToastAt = 0;
  /** The open sensitivity adjuster: { value, start, profileId }, or null. */
  let adjust = null;
  /** Hotkeys held down (code -> 'cheatsheet' | 'sensitivity'). */
  const heldHotkeys = new Map();
  /** Arrow keys pressed for the adjuster, whose keyups are hidden too. */
  const adjustKeys = new Set();
  const timers = [];
  const cleanups = [];

  /* ---------------------------------------------------------- utils */

  function alive() {
    try {
      return !!(chrome.runtime && chrome.runtime.id);
    } catch (e) {
      return false;
    }
  }

  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  }

  function every(ms, fn) {
    const id = setInterval(fn, ms);
    timers.push(id);
    return id;
  }

  function toPage(msg) {
    msg.bridge = BRIDGE_ID;
    document.dispatchEvent(new CustomEvent(C.EVENTS.TO_PAGE, { detail: JSON.stringify(msg) }));
  }

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  function keyLabel(code) {
    const s = state.settings;
    return C.inputLabel(code, {
      layoutMap: s.layoutLabels ? layoutMap : null,
      translate: s.translateKeys ? (k) => { const v = t(k); return v === k ? '' : v; } : null,
    });
  }

  function targetLabel(target) {
    const v = t('target_' + target);
    return v === 'target_' + target ? C.TARGET_LABELS[target] : v;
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

  /* -------------------------------------------------------- overlay */

  const OVERLAY_CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .layer { position: fixed; inset: 0; pointer-events: none; font: 500 14px/1.4 "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; color: #f4f6fb; }
    .glass { background: rgba(14, 18, 28, 0.86); border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 8px 28px rgba(0,0,0,0.45); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); }
    .toasts { position: absolute; top: 18px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 8px; width: max-content; max-width: min(560px, 92vw); }
    .toast { padding: 9px 16px; border-radius: 999px; animation: in .18s ease-out; display: flex; gap: 10px; align-items: center; }
    .toast.warn { border-color: rgba(255, 196, 0, 0.55); }
    .toast .dot { width: 8px; height: 8px; border-radius: 50%; background: #3ddc97; flex: none; }
    .toast.warn .dot { background: #ffc400; }
    .toast.off .dot { background: #8a93a6; }
    .toast.out { opacity: 0; transform: translateY(-6px); transition: opacity .3s, transform .3s; }
    @keyframes in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
    .hint { position: absolute; bottom: 9vh; left: 50%; transform: translateX(-50%); padding: 10px 18px; border-radius: 999px; display: none; align-items: center; gap: 10px; transition: opacity .4s; }
    .hint.show { display: flex; }
    .hint.dim { opacity: 0.55; }
    .hint svg { flex: none; }
    .sens { position: absolute; top: 18%; left: 50%; transform: translateX(-50%); padding: 16px 22px; border-radius: 16px; text-align: center; display: none; min-width: 280px; }
    .sens.show { display: block; }
    .sens .value { font-size: 40px; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
    .sens .bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,0.12); margin: 10px 0 8px; overflow: hidden; }
    .sens .bar > i { display: block; height: 100%; background: linear-gradient(90deg, #22c3a6, #5b8cff); }
    .muted { color: #aab3c5; font-size: 12px; }
    .sheet { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: min(860px, 94vw); max-height: 88vh; overflow: auto; padding: 18px 20px; border-radius: 18px; display: none; }
    .sheet.show { display: block; }
    .sheet h2 { margin: 0 0 2px; font-size: 18px; }
    .sheet .cols { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px 20px; margin-top: 14px; }
    .sheet h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #8fd8c6; }
    .row { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; border-bottom: 1px solid rgba(255,255,255,0.06); }
    .row .name { color: #d9deea; white-space: nowrap; }
    .chips { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
    .chip { padding: 1px 7px; border-radius: 6px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.14); font-size: 12px; white-space: nowrap; }
    .hud { position: absolute; bottom: 16px; display: none; gap: 10px; align-items: flex-end; padding: 10px; border-radius: 14px; }
    .hud.show { display: flex; }
    .hud.bottom-left { left: 16px; }
    .hud.bottom-right { right: 16px; }
    .stick { width: 64px; height: 64px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.25); position: relative; }
    .stick::after { content: attr(data-label); position: absolute; top: -16px; left: 0; right: 0; text-align: center; font-size: 10px; color: #aab3c5; }
    .stick > i { position: absolute; width: 18px; height: 18px; border-radius: 50%; background: #5b8cff; left: 23px; top: 23px; box-shadow: 0 0 10px rgba(91,140,255,0.8); transition: transform 30ms linear; }
    .stick.on { border-color: rgba(91,140,255,0.8); }
    .pressed { display: flex; flex-wrap: wrap; gap: 4px; max-width: 220px; min-height: 22px; align-items: center; }
    .pressed .chip { background: rgba(91,140,255,0.3); border-color: rgba(91,140,255,0.6); }
    .notice { position: absolute; top: 18px; right: 18px; max-width: 360px; padding: 14px 16px; border-radius: 14px; pointer-events: auto; display: none; }
    .notice.show { display: block; }
    .notice h4 { margin: 0 0 4px; font-size: 14px; }
    .notice p { margin: 0 0 10px; color: #c9d0de; font-size: 13px; }
    .notice .actions { display: flex; gap: 8px; justify-content: flex-end; }
    .btn { font: inherit; font-size: 13px; padding: 6px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2); background: transparent; color: inherit; cursor: pointer; }
    .btn.primary { background: #5b8cff; border-color: #5b8cff; color: #fff; }
    .btn:focus-visible { outline: 2px solid #8fb0ff; outline-offset: 2px; }
  `;

  const ui = {};

  function ensureOverlay() {
    if (superseded) return false;
    if (ui.host) {
      // The page may have removed it; put it back.
      if (!ui.host.isConnected && document.documentElement) {
        document.documentElement.appendChild(ui.host);
        raiseOverlay();
      }
      return true;
    }
    const parent = document.documentElement;
    if (!parent) return false;
    const host = document.createElement('div');
    host.id = 'cloudpad-overlay';
    host.setAttribute('style', [
      'all: initial', 'position: fixed', 'inset: 0', 'width: 100vw', 'height: 100vh', 'margin: 0',
      'padding: 0', 'border: 0', 'background: transparent', 'pointer-events: none',
      'z-index: 2147483647', 'overflow: visible', 'display: block', 'color-scheme: dark',
    ].map((s) => s + ' !important').join(';'));
    const supportsPopover = typeof host.showPopover === 'function';
    if (supportsPopover) host.setAttribute('popover', 'manual');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = OVERLAY_CSS;
    const layer = el('div', { class: 'layer' });
    ui.toasts = el('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    ui.hint = el('div', { class: 'hint glass' });
    ui.sens = el('div', { class: 'sens glass' });
    ui.sheet = el('div', { class: 'sheet glass', role: 'dialog' });
    ui.hud = el('div', { class: 'hud glass' });
    ui.notice = el('div', { class: 'notice glass', role: 'alert' });
    layer.append(ui.toasts, ui.hint, ui.sens, ui.sheet, ui.hud, ui.notice);
    shadow.append(style, layer);
    parent.appendChild(host);
    ui.host = host;
    ui.supportsPopover = supportsPopover;
    raiseOverlay();
    return true;
  }

  /** (Re)enter the top layer so the overlay is above a fullscreen element. */
  function raiseOverlay() {
    const host = ui.host;
    if (!host) return;
    if (ui.supportsPopover) {
      try {
        if (host.matches(':popover-open')) host.hidePopover();
        host.showPopover();
      } catch (e) { /* not connected yet */ }
    } else {
      const fs = document.fullscreenElement;
      const target = fs && fs.tagName !== 'VIDEO' ? fs : document.documentElement;
      if (host.parentNode !== target) target.appendChild(host);
    }
  }

  function removeOverlay() {
    if (ui.host) ui.host.remove();
    for (const k of Object.keys(ui)) delete ui[k];
  }

  /* --------------------------------------------------------- toasts */

  function toast(text, opts) {
    const o = opts || {};
    if (!o.force && !state.settings.showToasts) return;
    if (document.visibilityState !== 'visible') return;
    if (!ensureOverlay()) return;
    const node = el('div', { class: 'toast glass ' + (o.kind || '') }, el('span', { class: 'dot' }), el('span', { text }));
    ui.toasts.append(node);
    while (ui.toasts.children.length > 3) ui.toasts.firstChild.remove();
    const ms = o.ms || 2600;
    setTimeout(() => node.classList.add('out'), ms);
    setTimeout(() => node.remove(), ms + 350);
  }

  /* ----------------------------------------------------- mouse hint */

  const MOUSE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/></svg>';
  let hintDimTimer = 0;

  function updateHint() {
    const s = engineStatus;
    const show = loaded && state.enabled && state.settings.showMouseHint && !!s && s.engaged
      && s.wantsMouse && !s.locked && !s.foreignLock && streamDetected;
    if (!show) {
      if (ui.hint) ui.hint.classList.remove('show', 'dim');
      clearTimeout(hintDimTimer);
      hintDimTimer = 0;
      return;
    }
    if (!ensureOverlay()) return;
    if (!ui.hint.classList.contains('show')) {
      ui.hint.innerHTML = MOUSE_ICON;
      ui.hint.append(el('span', { text: t('hint_click_to_capture') }));
      ui.hint.classList.add('show');
      ui.hint.classList.remove('dim');
      clearTimeout(hintDimTimer);
      hintDimTimer = setTimeout(() => ui.hint && ui.hint.classList.add('dim'), 6000);
    }
  }

  /* ---------------------------------------------------- cheat sheet */

  const sheetModes = new Set();

  function renderSheet() {
    if (!ensureOverlay()) return;
    const profile = P.activeProfile(state);
    const sheet = ui.sheet;
    sheet.textContent = '';
    const hk = state.settings.hotkeys.cheatsheet;
    const sub = sheetModes.has('hold') && hk ? t('sheet_hold_hint', [keyLabel(hk)]) : t('sheet_pinned_hint');
    sheet.append(el('h2', { text: profile ? profile.name : t('sheet_title') }), el('div', { class: 'muted', text: sub }));
    const cols = el('div', { class: 'cols' });
    for (const group of C.TARGET_GROUPS) {
      const rows = [];
      if (group.id === 'rightStick' && profile && profile.mouse.stick === 'right') {
        rows.push(row(t('sheet_mouse_moves'), [t('stick_right')]));
      }
      if (group.id === 'leftStick' && profile && profile.mouse.stick === 'left') {
        rows.push(row(t('sheet_mouse_moves'), [t('stick_left')]));
      }
      for (const target of group.targets) {
        const codes = (profile && profile.bindings[target]) || [];
        if (codes.length) rows.push(row(targetLabel(target), codes.map(keyLabel)));
      }
      if (!rows.length) continue;
      cols.append(el('section', null, el('h3', { text: t('group_' + group.id) }), rows));
    }
    if (!cols.children.length) cols.append(el('div', { class: 'muted', text: t('sheet_no_bindings') }));
    sheet.append(cols);
  }

  function row(name, labels) {
    return el('div', { class: 'row' }, el('span', { class: 'name', text: name }),
      el('span', { class: 'chips' }, labels.map((l) => el('span', { class: 'chip', text: l }))));
  }

  function setSheet(mode, show) {
    if (show) sheetModes.add(mode); else sheetModes.delete(mode);
    if (sheetModes.size) {
      renderSheet();
      ui.sheet.classList.add('show');
    } else if (ui.sheet) {
      ui.sheet.classList.remove('show');
    }
  }

  /* -------------------------------------------- sensitivity adjuster */

  function renderSens(value) {
    if (!ensureOverlay()) return;
    const [min, max] = C.LIMITS.sensitivity;
    const pct = ((value - min) / (max - min)) * 100;
    const hk = state.settings.hotkeys.sensitivity;
    ui.sens.textContent = '';
    ui.sens.append(
      el('div', { class: 'muted', text: t('sens_title') }),
      el('div', { class: 'value', text: String(value) }),
      el('div', { class: 'bar' }, el('i', { style: 'width:' + pct.toFixed(1) + '%' })),
      el('div', { class: 'muted', text: t('sens_hint', [hk ? keyLabel(hk) : '']) }),
    );
    ui.sens.classList.add('show');
  }

  function startAdjust() {
    const profile = P.activeProfile(state);
    if (!profile || profile.mouse.stick === 'none') {
      toast(t('toast_sensitivity_unavailable'), { kind: 'warn' });
      return;
    }
    const value = profile.mouse.sensitivity;
    adjust = { value, start: value, profileId: profile.id };
    toPage({ type: 'adjust', value });
    renderSens(value);
  }

  function stepAdjust(step) {
    const [min, max] = C.LIMITS.sensitivity;
    adjust.value = C.clamp(adjust.value + step, min, max);
    toPage({ type: 'adjust', value: adjust.value });
    renderSens(adjust.value);
  }

  /** Closes the adjuster; with save, stores a changed value in its preset. */
  async function endAdjust(save) {
    if (!adjust) return;
    const { value, start, profileId } = adjust;
    adjust = null;
    adjustKeys.clear();
    toPage({ type: 'adjust', value: null });
    if (ui.sens) ui.sens.classList.remove('show');
    if (!save || value === start || !alive()) {
      // The engine still uses the previewed value; give it the stored one back.
      if (value !== start) sendConfig();
      return;
    }
    try {
      const latest = P.normalizeState(await chrome.storage.local.get(null));
      const profile = latest.profiles[profileId];
      if (!profile) return;
      profile.mouse.sensitivity = value;
      profile.updatedAt = Date.now();
      await chrome.storage.local.set({ profiles: latest.profiles });
      toast(t('toast_sensitivity_saved', [value]));
    } catch (e) { /* context lost */ }
  }

  /* -------------------------------------------------------- hotkeys */

  function isEditableEvent(e) {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    for (const node of path) {
      if (!(node instanceof Element)) continue;
      if (node.isContentEditable) return true;
      const tag = node.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const type = (node.getAttribute('type') || 'text').toLowerCase();
        return !['button', 'checkbox', 'radio', 'range', 'reset', 'submit', 'image', 'color', 'file'].includes(type);
      }
      return false;
    }
    return false;
  }

  /** The same conditions under which the engine turns keys into controller input. */
  function hotkeysApply(e) {
    const s = engineStatus;
    if (!loaded || superseded || contextLost || !state.enabled || !s || !s.engaged) return false;
    if (!s.locked && isEditableEvent(e)) return false;
    return s.locked || !!findStreamVideo();
  }

  function swallow(e) {
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation();
  }

  function onHotkeyDown(e) {
    if (!e.isTrusted || e.isComposing || !e.code) return;
    const code = e.code;
    if (adjust && Object.prototype.hasOwnProperty.call(C.ADJUST_STEPS, code)) {
      swallow(e);
      adjustKeys.add(code);
      stepAdjust(C.ADJUST_STEPS[code]);
      return;
    }
    if (heldHotkeys.has(code)) {
      swallow(e); // key repeat
      return;
    }
    const hk = state.settings.hotkeys;
    const role = code === hk.cheatsheet ? 'cheatsheet' : code === hk.sensitivity ? 'sensitivity' : null;
    if (!role || !hotkeysApply(e)) return;
    swallow(e);
    if (e.repeat) return;
    heldHotkeys.set(code, role);
    if (role === 'cheatsheet') setSheet('hold', true);
    else startAdjust();
  }

  function onHotkeyUp(e) {
    if (!e.isTrusted || !e.code) return;
    const code = e.code;
    if (adjustKeys.delete(code)) {
      swallow(e);
      return;
    }
    const role = heldHotkeys.get(code);
    if (!role) return;
    heldHotkeys.delete(code);
    swallow(e);
    if (role === 'cheatsheet') setSheet('hold', false);
    else endAdjust(true);
  }

  /** Keys released while the page had no focus never send a keyup. */
  function dropHotkeys() {
    heldHotkeys.clear();
    setSheet('hold', false);
    endAdjust(true);
  }

  /* -------------------------------------------------- input display */

  function hudMode() {
    return loaded ? P.effectiveInputDisplay(state) : 'none';
  }

  function buildHud() {
    if (!ensureOverlay()) return;
    const mode = hudMode();
    const hud = ui.hud;
    hud.textContent = '';
    hud.className = 'hud glass ' + state.settings.inputDisplay.corner;
    ui.hudParts = {};
    if (mode === 'none') return;
    if (mode === 'joystick' || mode === 'both') {
      ui.hudParts.ls = el('div', { class: 'stick', 'data-label': 'LS' }, el('i'));
      ui.hudParts.rs = el('div', { class: 'stick', 'data-label': 'RS' }, el('i'));
      hud.append(ui.hudParts.ls, ui.hudParts.rs);
    }
    if (mode === 'pressed' || mode === 'both') {
      ui.hudParts.pressed = el('div', { class: 'pressed' });
      hud.append(ui.hudParts.pressed);
    }
    updateHudVisibility();
  }

  function updateHudVisibility() {
    if (!ui.hud) return;
    const s = engineStatus;
    const show = hudMode() !== 'none' && state.enabled && !!s && s.engaged && streamDetected;
    ui.hud.classList.toggle('show', show);
  }

  function renderHud(msg) {
    const parts = ui.hudParts;
    if (!parts || !ui.hud || !ui.hud.classList.contains('show')) return;
    const axes = Array.isArray(msg.axes) ? msg.axes.map(Number) : [0, 0, 0, 0];
    const moveDot = (stick, x, y) => {
      if (!stick) return;
      stick.firstChild.style.transform = 'translate(' + (x * 23).toFixed(1) + 'px,' + (y * 23).toFixed(1) + 'px)';
      stick.classList.toggle('on', Math.hypot(x, y) > 0.05);
    };
    moveDot(parts.ls, axes[0] || 0, axes[1] || 0);
    moveDot(parts.rs, axes[2] || 0, axes[3] || 0);
    if (parts.pressed) {
      parts.pressed.textContent = '';
      const mask = Number(msg.mask) || 0;
      for (let i = 0; i < C.BUTTONS.length; i += 1) {
        if (mask & (1 << i)) parts.pressed.append(el('span', { class: 'chip', text: C.TARGET_SHORT[C.BUTTONS[i]] }));
      }
    }
  }

  /* ---------------------------------------------------------- notice */

  function showNotice(title, body, actions) {
    if (!ensureOverlay()) return;
    const n = ui.notice;
    n.textContent = '';
    n.append(el('h4', { text: title }), el('p', { text: body }), el('div', { class: 'actions' }, actions));
    n.classList.add('show');
  }

  function hideNotice() {
    if (ui.notice) ui.notice.classList.remove('show');
  }

  function reloadNotice(title, body) {
    showNotice(title, body, [
      el('button', { class: 'btn', text: t('notice_dismiss'), onclick: hideNotice }),
      el('button', { class: 'btn primary', text: t('notice_reload_button'), onclick: () => location.reload() }),
    ]);
  }

  /* ------------------------------------------------- engine messages */

  function sendConfig() {
    if (!loaded || superseded || contextLost) return;
    const profile = P.activeProfile(state);
    toPage({
      type: 'config',
      enabled: state.enabled,
      profile,
      wantsMouse: P.profileUsesMouse(profile),
      hud: hudMode(),
      // An open adjuster's value survives a new config (e.g. after any storage write).
      adjust: adjust && profile && adjust.profileId === profile.id ? adjust.value : null,
      settings: {
        controllerMode: state.settings.controllerMode,
        keyboardLock: state.settings.keyboardLock,
        hotkeys: state.settings.hotkeys,
      },
    });
  }

  function onEngineMessage(e) {
    if (superseded || typeof e.detail !== 'string') return;
    let msg;
    try { msg = JSON.parse(e.detail); } catch (err) { return; }
    if (!msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'hello':
        engineSeen = true;
        sendConfig();
        break;
      case 'status':
        engineSeen = true;
        onStatus(msg);
        break;
      case 'lock-error': {
        // At most one every few seconds: page scripts can send this message too.
        if (Date.now() - lastLockToastAt < 4000) break;
        lastLockToastAt = Date.now();
        const reason = ['denied', 'cooldown'].includes(msg.reason) ? msg.reason : 'other';
        toast(t('toast_lock_' + reason), { force: true, kind: 'warn', ms: reason === 'denied' ? 7000 : 3200 });
        break;
      }
      case 'hud':
        renderHud(msg);
        break;
      default:
        break;
    }
  }

  function onStatus(s) {
    engineStatus = {
      active: !!s.active, engaged: !!s.engaged, locked: !!s.locked, polling: !!s.polling,
      wantsMouse: !!s.wantsMouse, fullscreen: !!s.fullscreen, keyboardLocked: !!s.keyboardLocked,
      foreignLock: !!s.foreignLock,
    };
    if (engineStatus.locked && !wasLocked) {
      toast(engineStatus.keyboardLocked ? t('toast_mouse_captured_hold') : t('toast_mouse_captured'), { ms: 2200 });
    } else if (!engineStatus.locked && wasLocked && engineStatus.engaged && streamDetected) {
      toast(t('toast_mouse_released'), { ms: 2400 });
    }
    wasLocked = engineStatus.locked;
    updateHint();
    updateHudVisibility();
  }

  /* ------------------------------------------- stream & game watch */

  function tick() {
    const nowStream = !!findStreamVideo();
    if (nowStream !== streamDetected) {
      streamDetected = nowStream;
      updateHint();
      updateHudVisibility();
    }
    checkLocation();
    checkDetection();
  }

  function checkDetection() {
    if (notDetectedShown || !loaded || !state.enabled || !streamDetected) {
      notDetectedSince = 0;
      return;
    }
    const s = engineStatus;
    const problem = !engineSeen || (s && s.engaged && !s.polling);
    if (!problem) {
      notDetectedSince = 0;
      return;
    }
    if (!notDetectedSince) notDetectedSince = Date.now();
    if (Date.now() - notDetectedSince > 12000) {
      notDetectedShown = true;
      reloadNotice(t('notice_not_detected_title'), t('notice_not_detected_body'));
    }
  }

  function gameTitleFromDocument(fallback) {
    const title = (document.title || '').split(/\s[|–-]\s/)[0].replace(/^(play|jugar|jogar)\s+/i, '').trim();
    if (!title || /xbox|cloud gaming/i.test(title) || title.length > 80) return fallback;
    return title;
  }

  function checkLocation() {
    // Before init, onGameLaunched could not act; leave the URL for the first check after it.
    if (!loaded || location.href === lastHref) return;
    lastHref = location.href;
    const game = C.parseGameFromUrl(location.href);
    const prevId = currentGame && currentGame.id;
    currentGame = game;
    if (game && game.id !== prevId) onGameLaunched(game);
  }

  async function onGameLaunched(game) {
    if (!loaded || !alive()) return;
    // The document title usually holds the proper game name once the page settles.
    setTimeout(async () => {
      if (!currentGame || currentGame.id !== game.id || !alive()) return;
      const better = gameTitleFromDocument(game.title);
      if (better !== game.title) {
        currentGame.title = better;
        try {
          const latest = await chrome.storage.local.get('recentGames');
          await chrome.storage.local.set({ recentGames: P.withRecentGame(latest.recentGames, currentGame) });
        } catch (e) { /* ignore */ }
      }
    }, 4000);
    try {
      const latest = await chrome.storage.local.get(['recentGames']);
      await chrome.storage.local.set({ recentGames: P.withRecentGame(latest.recentGames, game) });
      const linked = state.gameLinks[game.id];
      if (state.settings.autoSwitch && !state.autoSwitchPaused && linked && state.profiles[linked]
          && linked !== state.activeProfileId) {
        pendingAutoToast = { profileId: linked, title: game.title };
        await chrome.storage.local.set({ activeProfileId: linked });
      }
    } catch (e) { /* context lost */ }
  }

  /* ------------------------------------------------- storage changes */

  async function loadStrings() {
    const lang = I18N.resolveLanguage(state.settings.language, chrome.i18n.getUILanguage());
    if (lang === currentLang) return;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'cp:get-messages', lang });
      if (res && res.messages) {
        t = I18N.createTranslator(res.messages, res.fallback);
        currentLang = lang;
      }
    } catch (e) { /* service worker unavailable; keep previous strings */ }
  }

  async function onStorageChanged(changes, area) {
    if (area !== 'local' || superseded) return;
    for (const [key, change] of Object.entries(changes)) {
      if (change.newValue === undefined) delete raw[key];
      else raw[key] = change.newValue;
    }
    const prev = state;
    state = P.normalizeState(raw);
    if ('settings' in changes) await loadStrings();
    const profile = P.activeProfile(state);
    if (adjust && (!state.enabled || !profile || profile.id !== adjust.profileId)) endAdjust(false);
    if (['enabled', 'activeProfileId', 'profiles', 'settings'].some((k) => k in changes)) sendConfig();
    if ('enabled' in changes && prev.enabled !== state.enabled) {
      toast(state.enabled ? t('toast_enabled', [profile.name]) : t('toast_disabled'), { kind: state.enabled ? '' : 'off' });
    } else if (state.enabled && prev.activeProfileId !== state.activeProfileId) {
      if (pendingAutoToast && pendingAutoToast.profileId === state.activeProfileId) {
        toast(t('toast_preset_autoloaded', [profile.name, pendingAutoToast.title]));
      } else {
        toast(t('toast_preset_activated', [profile.name]));
      }
      pendingAutoToast = null;
    }
    if (sheetModes.size) renderSheet();
    buildHud();
    updateHint();
  }

  /* ------------------------------------------------------- popup */

  function onRuntimeMessage(msg, sender, sendResponse) {
    if (superseded || !msg || typeof msg.type !== 'string') return undefined;
    if (msg.type === 'cp:get-status') {
      const s = engineStatus || {};
      sendResponse({
        ok: true,
        enabled: state.enabled,
        engineSeen,
        engaged: !!s.engaged,
        locked: !!s.locked,
        polling: !!s.polling,
        wantsMouse: !!s.wantsMouse,
        fullscreen: !!s.fullscreen,
        streamDetected,
        playContext: C.isPlayUrl(location.href),
        game: currentGame,
      });
      return undefined;
    }
    if (msg.type === 'cp:toggle-cheatsheet') {
      setSheet('pinned', !sheetModes.has('pinned'));
      sendResponse({ ok: true });
      return undefined;
    }
    if (msg.type === 'cp:release-mouse') {
      toPage({ type: 'release-mouse' });
      sendResponse({ ok: true });
      return undefined;
    }
    return undefined;
  }

  /* ------------------------------------------------------ lifecycle */

  function teardown() {
    if (superseded) return;
    if (adjust) endAdjust(false);
    superseded = true;
    if (NS.stopBridge === teardown) NS.stopBridge = null;
    for (const id of timers) clearInterval(id);
    timers.length = 0;
    for (const fn of cleanups) {
      try { fn(); } catch (e) { /* ignore */ }
    }
    cleanups.length = 0;
    try { chrome.storage.onChanged.removeListener(onStorageChanged); } catch (e) { /* ignore */ }
    try { chrome.runtime.onMessage.removeListener(onRuntimeMessage); } catch (e) { /* ignore */ }
    removeOverlay();
  }

  function onContextLost() {
    if (contextLost || superseded) return;
    contextLost = true;
    // After an update the service worker injects a fresh bridge within a moment;
    // only if none arrives do we stop the engine and ask for a reload.
    setTimeout(() => {
      if (superseded) return;
      toPage({ type: 'shutdown' });
      for (const id of timers) clearInterval(id);
      if (ui.sheet) ui.sheet.classList.remove('show');
      if (ui.hint) ui.hint.classList.remove('show');
      if (ui.hud) ui.hud.classList.remove('show');
      reloadNotice(t('notice_reload_title'), t('notice_reload_body'));
    }, 3000);
  }

  function checkBetterXcloud() {
    try {
      if (sessionStorage.getItem('cloudpad-bx-warned')) return;
      const value = localStorage.getItem('BetterXcloud');
      if (!value) return;
      const s = JSON.parse(value);
      const conflict = s && (s['mkb.enabled'] === true || (typeof s['nativeMkb.mode'] === 'string' && s['nativeMkb.mode'] === 'on'));
      if (conflict) {
        sessionStorage.setItem('cloudpad-bx-warned', '1');
        toast(t('toast_betterxcloud'), { force: true, kind: 'warn', ms: 8000 });
      }
    } catch (e) { /* not present or unreadable */ }
  }

  async function init() {
    try {
      raw = await chrome.storage.local.get(null);
    } catch (e) {
      return;
    }
    state = P.normalizeState(raw);
    await loadStrings();
    if (superseded) return;
    loaded = true;
    sendConfig();
    if (navigator.keyboard && typeof navigator.keyboard.getLayoutMap === 'function') {
      navigator.keyboard.getLayoutMap().then((m) => { layoutMap = m; }).catch(() => {});
    }
    const onReady = () => {
      if (superseded) return;
      ensureOverlay();
      buildHud();
      tick();
      if (C.isPlayUrl(location.href)) checkBetterXcloud();
    };
    if (document.readyState === 'loading') listen(document, 'DOMContentLoaded', onReady, { once: true });
    else onReady();
  }

  listen(document, C.EVENTS.TO_EXT, onEngineMessage, false);
  // Page scripts can fire this event too, so only a bridge whose extension context is gone obeys it.
  listen(document, C.EVENTS.BRIDGE_SHUTDOWN, () => { if (!alive()) teardown(); }, false);
  NS.stopBridge = teardown;
  listen(window, 'keydown', onHotkeyDown, true);
  listen(window, 'keyup', onHotkeyUp, true);
  listen(window, 'blur', (e) => { if (e.target === window) dropHotkeys(); }, true);
  listen(document, 'fullscreenchange', () => { raiseOverlay(); updateHint(); }, false);
  listen(document, 'visibilitychange', () => {
    if (document.visibilityState !== 'visible') dropHotkeys();
  }, false);
  if (typeof navigation !== 'undefined' && navigation && typeof navigation.addEventListener === 'function') {
    listen(navigation, 'navigatesuccess', () => checkLocation(), false);
  }
  chrome.storage.onChanged.addListener(onStorageChanged);
  chrome.runtime.onMessage.addListener(onRuntimeMessage);
  every(1000, () => {
    if (!alive()) {
      onContextLost();
      return;
    }
    tick();
  });
  init();
})();
