/*
 * CloudPad - presets (profiles), settings and the stored-state schema.
 *
 * Everything that reads chrome.storage goes through normalizeState(), so a
 * corrupted, partial or older store always becomes a valid state instead of
 * breaking the extension.
 */
(function (root, factory) {
  'use strict';
  const isNode = typeof module === 'object' && module.exports;
  const constants = isNode ? require('./constants.js') : root.CloudPad.constants;
  const api = factory(constants);
  if (isNode) {
    module.exports = api;
  } else {
    root.CloudPad.profiles = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  const SCHEMA_VERSION = 1;
  const EXPORT_FORMAT_PROFILE = 'cloudpad-preset';
  const EXPORT_FORMAT_BACKUP = 'cloudpad-backup';

  const INPUT_DISPLAY_MODES = ['none', 'joystick', 'pressed', 'both'];
  const HUD_CORNERS = ['bottom-left', 'bottom-right'];
  const MOUSE_STICKS = ['right', 'left', 'none'];

  const DEFAULT_MOUSE = Object.freeze({
    stick: 'right',
    sensitivity: 50,
    yRatio: 1,
    invertY: false,
    antiDeadzone: 0.2,
    curve: 1,
    smoothingMs: 20,
    rawInput: true,
  });

  const DEFAULT_KEYBOARD = Object.freeze({
    socd: 'last',
    walkFactor: 0.5,
  });

  const DEFAULT_SETTINGS = Object.freeze({
    showToasts: true,
    showMouseHint: true,
    inputDisplay: Object.freeze({ mode: 'none', corner: 'bottom-left' }),
    autoSwitch: true,
    controllerMode: 'merge',
    keyboardLock: true,
    hotkeys: Object.freeze({ cheatsheet: 'Backquote', sensitivity: 'Backslash' }),
    language: 'auto',
    translateKeys: true,
    layoutLabels: true,
    theme: 'auto',
  });

  /* Built-in presets. Each list holds KeyboardEvent.code values or mouse codes. */
  const PRESETS = Object.freeze([
    {
      presetKey: 'shooter',
      name: 'Shooter (FPS / TPS)',
      bindings: {
        LS_UP: ['KeyW'], LS_DOWN: ['KeyS'], LS_LEFT: ['KeyA'], LS_RIGHT: ['KeyD'],
        LS: ['ShiftLeft'], RS: ['KeyV'],
        A: ['Space'], B: ['KeyC', 'ControlLeft'], X: ['KeyR', 'KeyF'], Y: ['Digit1', 'WheelUp', 'WheelDown'],
        LB: ['KeyQ'], RB: ['KeyE', 'KeyG'], LT: ['MouseRight'], RT: ['MouseLeft'],
        DPAD_UP: ['ArrowUp', 'Digit2'], DPAD_RIGHT: ['ArrowRight', 'Digit3'],
        DPAD_DOWN: ['ArrowDown', 'Digit4'], DPAD_LEFT: ['ArrowLeft', 'Digit5'],
        VIEW: ['Tab', 'KeyM'], MENU: ['Enter', 'KeyP'], GUIDE: ['Home'],
      },
      mouse: { stick: 'right' },
    },
    {
      presetKey: 'action',
      name: 'Action / Adventure',
      bindings: {
        LS_UP: ['KeyW'], LS_DOWN: ['KeyS'], LS_LEFT: ['KeyA'], LS_RIGHT: ['KeyD'],
        LS: ['ShiftLeft'], RS: ['MouseMiddle', 'KeyV'], LS_WALK: ['CapsLock'],
        A: ['Space'], B: ['KeyC', 'ControlLeft'], X: ['KeyF', 'KeyR'], Y: ['KeyT', 'Digit1'],
        LB: ['KeyQ'], RB: ['KeyE'], LT: ['MouseRight'], RT: ['MouseLeft'],
        DPAD_UP: ['ArrowUp', 'WheelUp'], DPAD_DOWN: ['ArrowDown', 'WheelDown'],
        DPAD_LEFT: ['ArrowLeft', 'Digit2'], DPAD_RIGHT: ['ArrowRight', 'Digit3'],
        VIEW: ['Tab', 'KeyM'], MENU: ['Enter', 'KeyP'], GUIDE: ['Home'],
      },
      mouse: { stick: 'right' },
    },
    {
      presetKey: 'racing',
      name: 'Racing',
      bindings: {
        LS_LEFT: ['KeyA', 'ArrowLeft'], LS_RIGHT: ['KeyD', 'ArrowRight'],
        RT: ['KeyW', 'ArrowUp'], LT: ['KeyS', 'ArrowDown'],
        A: ['Space'], B: ['KeyE', 'ShiftLeft'], X: ['KeyQ', 'ControlLeft'], Y: ['KeyR'],
        LB: ['KeyZ'], RB: ['KeyX'],
        RS_UP: ['KeyI'], RS_DOWN: ['KeyK'], RS_LEFT: ['KeyJ'], RS_RIGHT: ['KeyL'], RS: ['KeyC'], LS: ['KeyV'],
        DPAD_UP: ['Digit1'], DPAD_DOWN: ['Digit2'], DPAD_LEFT: ['Digit3'], DPAD_RIGHT: ['Digit4'],
        VIEW: ['Tab', 'KeyM'], MENU: ['Enter', 'KeyP'], GUIDE: ['Home'],
      },
      mouse: { stick: 'none' },
    },
    {
      presetKey: 'classic',
      name: 'Classic (arrow keys)',
      bindings: {
        LS_UP: ['ArrowUp'], LS_DOWN: ['ArrowDown'], LS_LEFT: ['ArrowLeft'], LS_RIGHT: ['ArrowRight'],
        RS_UP: ['Numpad8'], RS_DOWN: ['Numpad2'], RS_LEFT: ['Numpad4'], RS_RIGHT: ['Numpad6'],
        LS: ['KeyV'], RS: ['KeyB'],
        A: ['KeyZ', 'Space'], B: ['KeyX', 'Backspace'], X: ['KeyA'], Y: ['KeyS'],
        LB: ['KeyQ'], RB: ['KeyW'], LT: ['Digit1'], RT: ['Digit2'],
        DPAD_UP: ['KeyI'], DPAD_DOWN: ['KeyK'], DPAD_LEFT: ['KeyJ'], DPAD_RIGHT: ['KeyL'],
        VIEW: ['Tab'], MENU: ['Enter'], GUIDE: ['Home'],
      },
      mouse: { stick: 'none' },
    },
  ].map((p) => Object.freeze(p)));

  const DEFAULT_ACTIVE_PRESET = 'shooter';

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function num(value, fallback, range) {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return fallback;
    return C.clamp(n, range[0], range[1]);
  }

  function pick(value, allowed, fallback) {
    return allowed.includes(value) ? value : fallback;
  }

  function bool(value, fallback) {
    return typeof value === 'boolean' ? value : fallback;
  }

  function generateId() {
    const rand = Math.random().toString(36).slice(2, 10);
    return 'p_' + Date.now().toString(36) + rand;
  }

  function isValidId(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(id);
  }

  /** Removes control characters and surrounding/duplicate whitespace from a name. */
  function cleanName(name) {
    if (typeof name !== 'string') return '';
    return name.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  }

  function normalizeBindings(raw) {
    const out = {};
    const src = isPlainObject(raw) ? raw : {};
    for (const target of C.ALL_TARGETS) {
      const list = Array.isArray(src[target]) ? src[target] : [];
      const seen = new Set();
      const codes = [];
      for (const code of list) {
        if (!C.isValidInputCode(code) || seen.has(code)) continue;
        seen.add(code);
        codes.push(code);
        if (codes.length >= C.LIMITS.maxBindingsPerTarget) break;
      }
      out[target] = codes;
    }
    return out;
  }

  function normalizeMouse(raw) {
    const m = isPlainObject(raw) ? raw : {};
    const L = C.LIMITS;
    return {
      stick: pick(m.stick, MOUSE_STICKS, DEFAULT_MOUSE.stick),
      sensitivity: Math.round(num(m.sensitivity, DEFAULT_MOUSE.sensitivity, L.sensitivity)),
      yRatio: round2(num(m.yRatio, DEFAULT_MOUSE.yRatio, L.yRatio)),
      invertY: bool(m.invertY, DEFAULT_MOUSE.invertY),
      antiDeadzone: round2(num(m.antiDeadzone, DEFAULT_MOUSE.antiDeadzone, L.antiDeadzone)),
      curve: round2(num(m.curve, DEFAULT_MOUSE.curve, L.curve)),
      smoothingMs: Math.round(num(m.smoothingMs, DEFAULT_MOUSE.smoothingMs, L.smoothingMs)),
      rawInput: bool(m.rawInput, DEFAULT_MOUSE.rawInput),
    };
  }

  function normalizeKeyboard(raw) {
    const k = isPlainObject(raw) ? raw : {};
    return {
      socd: pick(k.socd, ['last', 'neutral'], DEFAULT_KEYBOARD.socd),
      walkFactor: round2(num(k.walkFactor, DEFAULT_KEYBOARD.walkFactor, C.LIMITS.walkFactor)),
    };
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  /** Returns a complete, valid profile built from untrusted input. */
  function normalizeProfile(raw, opts) {
    const p = isPlainObject(raw) ? raw : {};
    const o = opts || {};
    const now = Date.now();
    const name = cleanName(p.name).slice(0, C.LIMITS.maxNameLength) || o.fallbackName || 'Preset';
    const preset = typeof p.presetKey === 'string' && PRESETS.some((x) => x.presetKey === p.presetKey)
      ? p.presetKey : null;
    return {
      id: isValidId(p.id) ? p.id : (o.id || generateId()),
      name,
      presetKey: preset,
      bindings: normalizeBindings(p.bindings),
      mouse: normalizeMouse(p.mouse),
      keyboard: normalizeKeyboard(p.keyboard),
      inputDisplay: p.inputDisplay === null || p.inputDisplay === undefined
        ? null : pick(p.inputDisplay, INPUT_DISPLAY_MODES, null),
      createdAt: Number.isFinite(p.createdAt) ? p.createdAt : now,
      updatedAt: Number.isFinite(p.updatedAt) ? p.updatedAt : now,
    };
  }

  function presetByKey(key) {
    return PRESETS.find((p) => p.presetKey === key) || null;
  }

  /** A fresh profile from a built-in preset. */
  function profileFromPreset(key, opts) {
    const preset = presetByKey(key);
    if (!preset) throw new Error('Unknown preset: ' + key);
    const o = opts || {};
    return normalizeProfile({
      id: o.id || 'preset_' + key,
      name: cleanName(o.name) || preset.name,
      presetKey: key,
      bindings: preset.bindings,
      mouse: Object.assign({}, DEFAULT_MOUSE, preset.mouse),
      keyboard: DEFAULT_KEYBOARD,
    });
  }

  function blankProfile(name, id) {
    return normalizeProfile({ id: id || generateId(), name, bindings: {}, mouse: { stick: 'none' } });
  }

  /** Deep copy with a new id and name, ready to store. */
  function duplicateProfile(profile, name) {
    const copy = JSON.parse(JSON.stringify(profile));
    copy.id = generateId();
    copy.name = name;
    copy.createdAt = Date.now();
    copy.updatedAt = copy.createdAt;
    return normalizeProfile(copy);
  }

  /** Resets a built-in-derived profile's bindings and tuning, keeping its id and name. */
  function restorePresetDefaults(profile) {
    if (!profile.presetKey) return profile;
    const fresh = profileFromPreset(profile.presetKey, { id: profile.id, name: profile.name });
    fresh.createdAt = profile.createdAt;
    fresh.inputDisplay = profile.inputDisplay;
    return fresh;
  }

  function normalizeSettings(raw) {
    const s = isPlainObject(raw) ? raw : {};
    const d = DEFAULT_SETTINGS;
    const disp = isPlainObject(s.inputDisplay) ? s.inputDisplay : {};
    const hk = isPlainObject(s.hotkeys) ? s.hotkeys : {};
    const hotkey = (v, fallback) => (v === null ? null : (C.isValidInputCode(v) && !C.isMouseCode(v) ? v : fallback));
    const hotkeys = {
      cheatsheet: hotkey(hk.cheatsheet, d.hotkeys.cheatsheet),
      sensitivity: hotkey(hk.sensitivity, d.hotkeys.sensitivity),
    };
    if (hotkeys.cheatsheet && hotkeys.cheatsheet === hotkeys.sensitivity) hotkeys.sensitivity = null;
    return {
      showToasts: bool(s.showToasts, d.showToasts),
      showMouseHint: bool(s.showMouseHint, d.showMouseHint),
      inputDisplay: {
        mode: pick(disp.mode, INPUT_DISPLAY_MODES, d.inputDisplay.mode),
        corner: pick(disp.corner, HUD_CORNERS, d.inputDisplay.corner),
      },
      autoSwitch: bool(s.autoSwitch, d.autoSwitch),
      controllerMode: pick(s.controllerMode, ['merge', 'virtual'], d.controllerMode),
      keyboardLock: bool(s.keyboardLock, d.keyboardLock),
      hotkeys,
      language: pick(s.language, ['auto'].concat(C.LANGUAGES), d.language),
      translateKeys: bool(s.translateKeys, d.translateKeys),
      layoutLabels: bool(s.layoutLabels, d.layoutLabels),
      theme: pick(s.theme, ['auto', 'dark', 'light'], d.theme),
    };
  }

  function normalizeRecentGames(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const g of raw) {
      if (!isPlainObject(g) || typeof g.id !== 'string' || !g.id || g.id.length > 120 || seen.has(g.id)) continue;
      seen.add(g.id);
      out.push({
        id: g.id,
        title: cleanName(g.title).slice(0, 80) || g.id,
        lastPlayed: Number.isFinite(g.lastPlayed) ? g.lastPlayed : 0,
      });
      if (out.length >= C.LIMITS.maxRecentGames) break;
    }
    return out;
  }

  /**
   * The default state of a fresh install.
   * @param {(presetKey: string) => string|null} [presetName] localized built-in preset names
   */
  function defaultState(presetName) {
    const profiles = {};
    const profileOrder = [];
    for (const preset of PRESETS) {
      const localized = typeof presetName === 'function' ? presetName(preset.presetKey) : null;
      const p = profileFromPreset(preset.presetKey, { name: localized || undefined });
      profiles[p.id] = p;
      profileOrder.push(p.id);
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      enabled: true,
      activeProfileId: 'preset_' + DEFAULT_ACTIVE_PRESET,
      profiles,
      profileOrder,
      settings: normalizeSettings({}),
      gameLinks: {},
      gameNames: {},
      recentGames: [],
      autoSwitchPaused: false,
    };
  }

  /**
   * Turns whatever is in storage into a valid state: fills defaults, repairs
   * ordering and references, and drops invalid entries.
   * @param {object} raw the contents of chrome.storage.local
   * @param {{presetName?: (presetKey: string) => string|null}} [opts]
   */
  function normalizeState(raw, opts) {
    const r = isPlainObject(raw) ? raw : {};
    const hasProfiles = isPlainObject(r.profiles) && Object.keys(r.profiles).length > 0;
    if (!hasProfiles) {
      const fresh = defaultState(opts && opts.presetName);
      if (typeof r.enabled === 'boolean') fresh.enabled = r.enabled;
      if (isPlainObject(r.settings)) fresh.settings = normalizeSettings(r.settings);
      return fresh;
    }
    const profiles = {};
    for (const [key, value] of Object.entries(r.profiles)) {
      const p = normalizeProfile(value, { id: isValidId(key) ? key : undefined });
      if (profiles[p.id]) p.id = generateId();
      profiles[p.id] = p;
      if (Object.keys(profiles).length >= C.LIMITS.maxProfiles) break;
    }
    dedupeNames(profiles);
    const order = [];
    for (const id of Array.isArray(r.profileOrder) ? r.profileOrder : []) {
      if (profiles[id] && !order.includes(id)) order.push(id);
    }
    for (const id of Object.keys(profiles)) if (!order.includes(id)) order.push(id);
    const activeProfileId = profiles[r.activeProfileId] ? r.activeProfileId : order[0];
    const gameLinks = {};
    if (isPlainObject(r.gameLinks)) {
      for (const [gameId, pid] of Object.entries(r.gameLinks)) {
        if (typeof gameId === 'string' && gameId.length <= 120 && profiles[pid]) gameLinks[gameId] = pid;
      }
    }
    const gameNames = {};
    if (isPlainObject(r.gameNames)) {
      for (const gameId of Object.keys(gameLinks)) {
        const name = cleanName(r.gameNames[gameId]).slice(0, 80);
        if (name) gameNames[gameId] = name;
      }
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      enabled: bool(r.enabled, true),
      activeProfileId,
      profiles,
      profileOrder: order,
      settings: normalizeSettings(r.settings),
      gameLinks,
      gameNames,
      recentGames: normalizeRecentGames(r.recentGames),
      autoSwitchPaused: bool(r.autoSwitchPaused, false),
    };
  }

  function dedupeNames(profiles) {
    const used = new Set();
    for (const p of Object.values(profiles)) {
      let name = p.name;
      let i = 2;
      while (used.has(name.toLowerCase())) {
        name = (p.name.slice(0, C.LIMITS.maxNameLength - 5) + ' (' + i + ')');
        i += 1;
      }
      p.name = name;
      used.add(name.toLowerCase());
    }
  }

  /** The storage representation (the state is stored as one key per field). */
  function serializeState(state) {
    return {
      schemaVersion: SCHEMA_VERSION,
      enabled: state.enabled,
      activeProfileId: state.activeProfileId,
      profiles: state.profiles,
      profileOrder: state.profileOrder,
      settings: state.settings,
      gameLinks: state.gameLinks,
      gameNames: state.gameNames,
      recentGames: state.recentGames,
      autoSwitchPaused: state.autoSwitchPaused,
    };
  }

  function activeProfile(state) {
    return state.profiles[state.activeProfileId] || state.profiles[state.profileOrder[0]];
  }

  /**
   * @returns {string|null} an i18n message key describing the problem, or null when valid.
   */
  function validateProfileName(name, profiles, excludeId) {
    if (typeof name !== 'string' || !name.trim()) return 'validation_name_required';
    if (name.trim().length > C.LIMITS.maxNameLength) return 'validation_name_too_long';
    if (/[\u0000-\u001f\u007f<>]/.test(name)) return 'validation_name_invalid_chars';
    const lower = cleanName(name).toLowerCase();
    for (const p of Object.values(profiles || {})) {
      if (p.id !== excludeId && p.name.toLowerCase() === lower) return 'validation_name_not_unique';
    }
    return null;
  }

  /** "Name", "Name (2)", "Name (3)"... whichever is free. */
  function uniqueName(base, profiles) {
    const clean = cleanName(base).slice(0, C.LIMITS.maxNameLength - 5) || 'Preset';
    const taken = new Set(Object.values(profiles || {}).map((p) => p.name.toLowerCase()));
    if (!taken.has(clean.toLowerCase())) return clean;
    for (let i = 2; i < 1000; i += 1) {
      const candidate = clean + ' (' + i + ')';
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return clean + ' ' + Date.now();
  }

  /** Targets in a profile that already use an input code. */
  function targetsUsingCode(profile, code) {
    const out = [];
    for (const target of C.ALL_TARGETS) {
      if ((profile.bindings[target] || []).includes(code)) out.push(target);
    }
    return out;
  }

  /** Reasons a code can't be bound at all, as an i18n key, or null. */
  function bindingBlocker(code, settings) {
    if (code === 'Escape') return 'validation_escape_not_allowed';
    if (!C.isValidInputCode(code)) return 'validation_invalid_input';
    const hk = (settings && settings.hotkeys) || {};
    if (code === hk.cheatsheet || code === hk.sensitivity) return 'validation_reserved_hotkey';
    return null;
  }

  /**
   * Returns a new profile with `code` bound to `target`.
   * mode 'move' removes the code from other targets first; 'add' keeps them (one key, several buttons).
   */
  function withBinding(profile, target, code, mode) {
    if (!C.ALL_TARGETS.includes(target)) throw new Error('Unknown target: ' + target);
    const next = JSON.parse(JSON.stringify(profile));
    if (mode === 'move') {
      for (const t of C.ALL_TARGETS) next.bindings[t] = next.bindings[t].filter((c) => c !== code);
    }
    const list = next.bindings[target];
    if (!list.includes(code)) {
      if (list.length >= C.LIMITS.maxBindingsPerTarget) list.shift();
      list.push(code);
    }
    next.updatedAt = Date.now();
    return next;
  }

  function withoutBinding(profile, target, code) {
    const next = JSON.parse(JSON.stringify(profile));
    next.bindings[target] = (next.bindings[target] || []).filter((c) => c !== code);
    next.updatedAt = Date.now();
    return next;
  }

  /** True when the profile needs the mouse captured (stick or any mouse/wheel binding). */
  function profileUsesMouse(profile) {
    if (!profile) return false;
    if (profile.mouse && profile.mouse.stick !== 'none') return true;
    return C.ALL_TARGETS.some((t) => (profile.bindings[t] || []).some(C.isMouseCode));
  }

  function stripForExport(profile) {
    const copy = JSON.parse(JSON.stringify(profile));
    delete copy.id;
    delete copy.createdAt;
    delete copy.updatedAt;
    return copy;
  }

  function exportProfile(profile) {
    return JSON.stringify({ format: EXPORT_FORMAT_PROFILE, version: SCHEMA_VERSION, preset: stripForExport(profile) }, null, 2);
  }

  function exportBackup(state) {
    return JSON.stringify({
      format: EXPORT_FORMAT_BACKUP,
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      state: serializeState(state),
    }, null, 2);
  }

  /**
   * Parses an exported file.
   * @returns {{kind: 'preset', profile: object} | {kind: 'backup', state: object}}
   * @throws {Error} with `.i18nKey` set to a user-facing message key.
   */
  function parseImport(text) {
    const fail = (key) => { const e = new Error(key); e.i18nKey = key; return e; };
    if (typeof text !== 'string' || text.length > 2000000) throw fail('import_error_invalid');
    let data;
    try { data = JSON.parse(text); } catch (e) { throw fail('import_error_invalid'); }
    if (!isPlainObject(data)) throw fail('import_error_invalid');
    if (data.format === EXPORT_FORMAT_PROFILE && isPlainObject(data.preset)) {
      if (Number(data.version) > SCHEMA_VERSION) throw fail('import_error_newer');
      return { kind: 'preset', profile: normalizeProfile(Object.assign({}, data.preset, { id: generateId() })) };
    }
    if (data.format === EXPORT_FORMAT_BACKUP && isPlainObject(data.state)) {
      if (Number(data.version) > SCHEMA_VERSION) throw fail('import_error_newer');
      return { kind: 'backup', state: normalizeState(data.state) };
    }
    throw fail('import_error_unknown_format');
  }

  /** Adds an imported profile to the state, renaming it if the name is taken. */
  function addProfile(state, profile) {
    if (state.profileOrder.length >= C.LIMITS.maxProfiles) {
      const e = new Error('preset_limit_reached');
      e.i18nKey = 'preset_limit_reached';
      throw e;
    }
    const p = normalizeProfile(profile);
    while (state.profiles[p.id]) p.id = generateId();
    p.name = uniqueName(p.name, state.profiles);
    const profiles = Object.assign({}, state.profiles, { [p.id]: p });
    return { profiles, profileOrder: state.profileOrder.concat(p.id), id: p.id };
  }

  /** Removes a profile and every reference to it. The last profile can't be removed. */
  function removeProfile(state, id) {
    if (!state.profiles[id] || state.profileOrder.length <= 1) return null;
    const profiles = Object.assign({}, state.profiles);
    delete profiles[id];
    const profileOrder = state.profileOrder.filter((x) => x !== id);
    const gameLinks = {};
    const gameNames = {};
    for (const [g, pid] of Object.entries(state.gameLinks)) {
      if (pid === id) continue;
      gameLinks[g] = pid;
      if (state.gameNames && state.gameNames[g]) gameNames[g] = state.gameNames[g];
    }
    const index = state.profileOrder.indexOf(id);
    const activeProfileId = state.activeProfileId === id
      ? profileOrder[Math.max(0, Math.min(index, profileOrder.length - 1))]
      : state.activeProfileId;
    return { profiles, profileOrder, gameLinks, gameNames, activeProfileId };
  }

  /** Next/previous profile id in display order, wrapping around. */
  function cycleProfileId(state, step) {
    const order = state.profileOrder;
    if (!order.length) return state.activeProfileId;
    const i = Math.max(0, order.indexOf(state.activeProfileId));
    return order[(i + step + order.length) % order.length];
  }

  /** Records a launched game at the top of the recent list. */
  function withRecentGame(recentGames, game, now) {
    const list = normalizeRecentGames(recentGames).filter((g) => g.id !== game.id);
    list.unshift({ id: game.id, title: cleanName(game.title).slice(0, 80) || game.id, lastPlayed: now || Date.now() });
    return list.slice(0, C.LIMITS.maxRecentGames);
  }

  /** Links a game to a profile (one profile per game), remembering its name. */
  function withGameLink(state, game, profileId) {
    const gameLinks = Object.assign({}, state.gameLinks, { [game.id]: profileId });
    const gameNames = Object.assign({}, state.gameNames, { [game.id]: cleanName(game.title).slice(0, 80) || game.id });
    return { gameLinks, gameNames };
  }

  function withoutGameLink(state, gameId) {
    const gameLinks = Object.assign({}, state.gameLinks);
    const gameNames = Object.assign({}, state.gameNames);
    delete gameLinks[gameId];
    delete gameNames[gameId];
    return { gameLinks, gameNames };
  }

  /** Display name for a game id, from the saved link name or the recent list. */
  function gameName(state, gameId) {
    if (state.gameNames && state.gameNames[gameId]) return state.gameNames[gameId];
    const recent = (state.recentGames || []).find((g) => g.id === gameId);
    return recent ? recent.title : gameId;
  }

  /** The input display mode for the active profile (profile override, else global). */
  function effectiveInputDisplay(state) {
    const p = activeProfile(state);
    return (p && p.inputDisplay) || state.settings.inputDisplay.mode;
  }

  return Object.freeze({
    SCHEMA_VERSION, PRESETS, DEFAULT_MOUSE, DEFAULT_KEYBOARD, DEFAULT_SETTINGS, INPUT_DISPLAY_MODES,
    HUD_CORNERS, MOUSE_STICKS, DEFAULT_ACTIVE_PRESET,
    generateId, cleanName, normalizeBindings, normalizeMouse, normalizeKeyboard, normalizeProfile,
    presetByKey, profileFromPreset, blankProfile, duplicateProfile, restorePresetDefaults,
    normalizeSettings, defaultState, normalizeState, serializeState, activeProfile,
    validateProfileName, uniqueName, targetsUsingCode, bindingBlocker, withBinding, withoutBinding,
    profileUsesMouse, exportProfile, exportBackup, parseImport, addProfile, removeProfile,
    cycleProfileId, withRecentGame, effectiveInputDisplay, withGameLink, withoutGameLink, gameName,
  });
});
