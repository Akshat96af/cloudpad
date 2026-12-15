/*
 * CloudPad popup (also opens as a full page with ?view=tab).
 *
 * Every change is saved immediately to chrome.storage (the open game tab picks
 * it up live) and can be undone from the snackbar or with Ctrl+Z.
 */
import {
  C, P, h, icon, loadTranslator, applyTheme, getLayoutMap, makeKeyLabeler, targetLabel,
  readState, downloadText, slugify, formatShortcut,
} from '../lib/ui.js';
import '../shared/core.js';

const core = globalThis.CloudPad.core;
const params = new URLSearchParams(location.search);
const WIDE = params.get('view') === 'tab';
const XCLOUD_URL = 'https://www.xbox.com/play';
const XBOX_TAB_URLS = ['https://www.xbox.com/*', 'https://play.xbox.com/*'];

let state = null;
let t = (key) => key;
let layoutMap = null;
let keyLabel = (code) => code;
let tabStatus = { kind: 'loading' };
let commands = [];
let activeModal = null;
let activeMenu = null;
let snackTimer = 0;
const undoStack = [];
const view = { tab: sessionStorage.getItem('cp-tab') || 'controls' };

const app = document.getElementById('app');
const snack = document.getElementById('snack');

/* ================================================================ state */

function snapshotForUndo() {
  return JSON.stringify({
    profiles: state.profiles,
    profileOrder: state.profileOrder,
    activeProfileId: state.activeProfileId,
    gameLinks: state.gameLinks,
    gameNames: state.gameNames,
  });
}

/**
 * Applies a patch locally, re-renders, then persists the normalized values.
 * @param {object} patch storage keys to change
 * @param {{undoable?: boolean, render?: boolean, snack?: string}} [opts]
 */
async function commit(patch, opts) {
  const o = opts || {};
  if (o.undoable) {
    undoStack.push(snapshotForUndo());
    if (undoStack.length > 30) undoStack.shift();
  }
  const prevLang = state.settings.language;
  state = P.normalizeState(Object.assign(P.serializeState(state), patch));
  if (state.settings.language !== prevLang) t = await loadTranslator(state.settings.language);
  applyTheme(state.settings.theme);
  const serialized = P.serializeState(state);
  const out = {};
  for (const key of Object.keys(patch)) if (key in serialized) out[key] = serialized[key];
  if (o.render !== false) render();
  if (o.snack || o.undoable) showSnack(o.snack || t('snack_saved'), !!o.undoable);
  try {
    await chrome.storage.local.set(out);
  } catch (e) {
    showSnack(t('error_storage'), false);
  }
}

function updateProfile(mutator, opts) {
  const profile = P.activeProfile(state);
  const next = mutator(JSON.parse(JSON.stringify(profile))) || profile;
  next.updatedAt = Date.now();
  return commit({ profiles: Object.assign({}, state.profiles, { [profile.id]: next }) }, Object.assign({ undoable: true }, opts));
}

function updateSettings(mutator) {
  const settings = JSON.parse(JSON.stringify(state.settings));
  mutator(settings);
  return commit({ settings });
}

function undo() {
  const snap = undoStack.pop();
  if (!snap) return;
  commit(JSON.parse(snap), { snack: t('snack_undone') });
}

function switchPreset(id) {
  if (!id || id === state.activeProfileId || !state.profiles[id]) return;
  commit({ activeProfileId: id, autoSwitchPaused: false });
}

/* ============================================================== helpers */

function showSnack(message, withUndo) {
  clearTimeout(snackTimer);
  snack.replaceChildren(h('span', { class: 'grow', text: message }));
  if (withUndo && undoStack.length) {
    snack.append(h('button', { class: 'btn small', onclick: () => { hideSnack(); undo(); } }, icon('undo', 14), t('undo')));
  }
  snack.classList.add('show');
  snackTimer = setTimeout(hideSnack, withUndo ? 6000 : 3000);
}

function hideSnack() {
  snack.classList.remove('show');
}

function openUrl(url) {
  chrome.tabs.create({ url });
  if (!WIDE) window.close();
}

function openPage(path) {
  openUrl(chrome.runtime.getURL(path));
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

function switchEl({ checked, onchange, label, fk, big, disabled }) {
  const input = h('input', { type: 'checkbox', role: 'switch', checked: !!checked, disabled: !!disabled, 'aria-label': label, 'data-fk': fk });
  input.addEventListener('change', () => onchange(input.checked));
  return h('label', { class: 'switch' + (big ? ' big' : ''), title: label }, input, h('span', { class: 'track' }));
}

function seg(options, value, onchange, fk, label) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': label },
    options.map(([v, text]) => h('button', {
      type: 'button',
      'aria-pressed': String(v === value),
      'data-fk': fk + '-' + v,
      onclick: () => { if (v !== value) onchange(v); },
    }, text)));
}

function settingRow(label, control, hint) {
  return h('div', { class: 'set-row' },
    h('div', { class: 'label' }, h('span', { text: label }), hint ? h('span', { class: 'small faint', text: hint }) : null),
    control);
}

function toggleRow(label, checked, onchange, opts) {
  const o = opts || {};
  return settingRow(label, switchEl({ checked, onchange, label, fk: o.fk || 'tg-' + label, disabled: o.disabled }), o.hint);
}

function selectRow(label, options, value, onchange, opts) {
  const o = opts || {};
  const select = h('select', { class: 'select', 'aria-label': label, 'data-fk': o.fk || 'sel-' + label, onchange: (e) => onchange(e.target.value) },
    options.map(([v, text]) => h('option', { value: v, selected: v === value, text })));
  return settingRow(label, select, o.hint);
}

function slider({ label, hint, min, max, step, value, format, onCommit, onLive, disabled, fk }) {
  const out = h('span', { class: 'slider-value mono', text: format(value) });
  const input = h('input', { type: 'range', min, max, step, value, disabled: !!disabled, 'aria-label': label, 'data-fk': fk });
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = format(v);
    if (onLive) onLive(v);
  });
  input.addEventListener('change', () => onCommit(Number(input.value)));
  return h('div', { class: 'slider' + (disabled ? ' disabled' : '') },
    h('div', { class: 'row' }, h('label', { class: 'grow', text: label }), out),
    input,
    hint ? h('div', { class: 'small faint', text: hint }) : null);
}

function keyChip(code, onRemove) {
  const label = keyLabel(code);
  const isMouse = C.isMouseCode(code);
  return h('span', { class: 'key' + (isMouse ? ' mouse' : '') + (onRemove ? '' : ' plain'), title: code },
    isMouse ? icon('mouse', 12) : null,
    h('span', { text: label }),
    onRemove ? h('button', { class: 'x', title: t('bind_remove', [label]), 'aria-label': t('bind_remove', [label]), onclick: onRemove }, icon('close', 12)) : null);
}

const GLYPH_TEXT = { VIEW: '⧉', MENU: '☰', GUIDE: '◎', LS_WALK: 'W' };

function glyph(target) {
  if (['A', 'B', 'X', 'Y'].includes(target)) return h('span', { class: 'glyph round ' + target, text: target });
  return h('span', { class: 'glyph', text: GLYPH_TEXT[target] || C.TARGET_SHORT[target] });
}

/* ================================================================ menus */

function closeMenu() {
  if (!activeMenu) return;
  activeMenu.remove();
  activeMenu = null;
  document.removeEventListener('mousedown', onDocMouseDown, true);
  document.removeEventListener('keydown', onMenuKey, true);
}

function onDocMouseDown(e) {
  if (activeMenu && !activeMenu.contains(e.target)) closeMenu();
}

function onMenuKey(e) {
  if (!activeMenu) return;
  const items = Array.from(activeMenu.querySelectorAll('button:not(:disabled)'));
  const i = items.indexOf(document.activeElement);
  if (e.key === 'Escape') {
    e.preventDefault();
    closeMenu();
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    items[(i + 1) % items.length].focus();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    items[(i - 1 + items.length) % items.length].focus();
  }
}

function openMenu(anchor, items) {
  closeMenu();
  const menu = h('div', { class: 'menu', role: 'menu' },
    items.filter(Boolean).map((item) => (item.divider ? h('hr') : h('button', {
      role: 'menuitem',
      class: item.danger ? 'danger' : '',
      disabled: !!item.disabled,
      onclick: () => { closeMenu(); item.onclick(); },
    }, icon(item.icon, 16), h('span', { text: item.label })))));
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const width = menu.offsetWidth;
  menu.style.top = Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 8) + window.scrollY + 'px';
  menu.style.left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)) + 'px';
  activeMenu = menu;
  document.addEventListener('mousedown', onDocMouseDown, true);
  document.addEventListener('keydown', onMenuKey, true);
  const first = menu.querySelector('button:not(:disabled)');
  if (first) first.focus();
}

/* =============================================================== modals */

function showModal(content, opts) {
  if (activeModal) activeModal.close();
  const o = opts || {};
  const previousFocus = document.activeElement;
  const backdrop = h('div', { class: 'backdrop' }, content);
  backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) modal.close(); });
  const onKey = (e) => {
    if (e.key === 'Escape' && !o.handlesEscape) {
      e.preventDefault();
      modal.close();
    }
  };
  document.addEventListener('keydown', onKey);
  const modal = {
    close() {
      if (activeModal !== modal) return;
      activeModal = null;
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      if (o.onClose) o.onClose();
      if (previousFocus && previousFocus.isConnected) previousFocus.focus();
    },
  };
  activeModal = modal;
  document.body.append(backdrop);
  return modal;
}

function confirmDialog({ title, body, confirm, danger, onConfirm }) {
  const ok = h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), text: confirm, onclick: () => { modal.close(); onConfirm(); } });
  const modal = showModal(h('div', { class: 'modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title },
    h('h2', { text: title }),
    h('p', { class: 'muted', text: body }),
    h('div', { class: 'actions' }, h('button', { class: 'btn', text: t('cancel'), onclick: () => modal.close() }), ok)));
  ok.focus();
}

function nameDialog({ title, initial, submitLabel, excludeId, extra, onSubmit }) {
  const input = h('input', { class: 'input', value: initial, maxlength: C.LIMITS.maxNameLength, 'aria-label': t('preset_name') });
  const error = h('div', { class: 'field-error', 'aria-live': 'polite' });
  const submit = h('button', { class: 'btn primary', type: 'submit', text: submitLabel });
  const validate = () => {
    const key = P.validateProfileName(input.value, state.profiles, excludeId);
    error.textContent = key ? t(key) : '';
    input.classList.toggle('invalid', !!key);
    submit.disabled = !!key;
    return !key;
  };
  input.addEventListener('input', validate);
  const form = h('form', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('h2', { text: title }),
    h('label', { class: 'field', text: t('preset_name') }), input, error,
    extra || null,
    h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', text: t('cancel'), onclick: () => modal.close() }), submit));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validate()) return;
    const err = onSubmit(P.cleanName(input.value));
    if (err) error.textContent = err;
    else modal.close();
  });
  const modal = showModal(form);
  validate();
  input.focus();
  input.select();
  return modal;
}

function presetDisplayName(key) {
  const v = t('preset_name_' + key);
  return v === 'preset_name_' + key ? P.presetByKey(key).name : v;
}

function openNewPresetDialog() {
  const current = P.activeProfile(state);
  const template = h('select', { class: 'select', 'aria-label': t('preset_template') },
    h('option', { value: 'blank', text: t('template_blank') }),
    h('option', { value: 'current', text: t('template_current', [current.name]) }),
    P.PRESETS.map((p) => h('option', { value: 'preset:' + p.presetKey, text: presetDisplayName(p.presetKey) })));
  nameDialog({
    title: t('preset_new_title'),
    initial: P.uniqueName(t('preset_new_default'), state.profiles),
    submitLabel: t('create'),
    extra: h('div', null, h('label', { class: 'field', text: t('preset_template') }), template),
    onSubmit: (name) => {
      let profile;
      if (template.value === 'blank') profile = P.blankProfile(name);
      else if (template.value === 'current') profile = P.duplicateProfile(current, name);
      else profile = P.profileFromPreset(template.value.slice(7), { id: P.generateId(), name });
      return addAndActivate(profile);
    },
  });
}

function addAndActivate(profile, snackMessage) {
  try {
    const added = P.addProfile(state, profile);
    commit({ profiles: added.profiles, profileOrder: added.profileOrder, activeProfileId: added.id }, { undoable: true, snack: snackMessage });
    return null;
  } catch (e) {
    return t(e.i18nKey || 'error_storage');
  }
}

function openDuplicateDialog() {
  const current = P.activeProfile(state);
  nameDialog({
    title: t('preset_duplicate_title'),
    initial: P.uniqueName(t('preset_copy_of', [current.name]), state.profiles),
    submitLabel: t('preset_duplicate_button'),
    onSubmit: (name) => addAndActivate(P.duplicateProfile(current, name)),
  });
}

function openRenameDialog() {
  const current = P.activeProfile(state);
  nameDialog({
    title: t('preset_rename_title'),
    initial: current.name,
    submitLabel: t('save'),
    excludeId: current.id,
    onSubmit: (name) => {
      updateProfile((p) => { p.name = name; return p; });
      return null;
    },
  });
}

function confirmDelete() {
  const current = P.activeProfile(state);
  confirmDialog({
    title: t('preset_delete_title', [current.name]),
    body: t('preset_delete_body'),
    confirm: t('delete'),
    danger: true,
    onConfirm: () => {
      const patch = P.removeProfile(state, current.id);
      if (patch) commit(patch, { undoable: true, snack: t('snack_deleted', [current.name]) });
    },
  });
}

function confirmRestore() {
  const current = P.activeProfile(state);
  confirmDialog({
    title: t('preset_restore_title'),
    body: t('preset_restore_body', [presetDisplayName(current.presetKey)]),
    confirm: t('preset_restore_button'),
    onConfirm: () => updateProfile((p) => P.restorePresetDefaults(p)),
  });
}

function exportActive() {
  const current = P.activeProfile(state);
  downloadText('cloudpad-' + slugify(current.name) + '.json', P.exportProfile(current));
  showSnack(t('snack_exported', [current.name]), false);
}

function exportBackup() {
  const date = new Date().toISOString().slice(0, 10);
  downloadText('cloudpad-backup-' + date + '.json', P.exportBackup(state));
  showSnack(t('snack_backup_exported'), false);
}

function openImport() {
  if (!WIDE) {
    // File pickers can close the popup, so import from the full-page view.
    openPage('popup/popup.html?view=tab#import');
    return;
  }
  const message = h('div', { class: 'small', 'aria-live': 'polite' });
  const input = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', 'aria-label': t('import_choose') });
  const drop = h('div', { class: 'dropzone' },
    icon('upload', 28),
    h('div', { text: t('import_drop') }),
    h('button', { class: 'btn primary', type: 'button', text: t('import_choose'), onclick: () => input.click() }),
    input);
  const readFile = async (file) => {
    if (!file) return;
    if (file.size > 2000000) {
      message.textContent = t('import_error_invalid');
      message.className = 'small error';
      return;
    }
    handleImportText(await file.text(), message, modal);
  };
  input.addEventListener('change', () => readFile(input.files[0]));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    readFile(e.dataTransfer.files[0]);
  });
  const modal = showModal(h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('import_title') },
    h('h2', { text: t('import_title') }),
    h('p', { class: 'muted small', text: t('import_desc') }),
    drop, message,
    h('div', { class: 'actions' }, h('button', { class: 'btn', text: t('close'), onclick: () => modal.close() }))));
}

function handleImportText(text, messageEl, modal) {
  let result;
  try {
    result = P.parseImport(text);
  } catch (e) {
    messageEl.textContent = t(e.i18nKey || 'import_error_invalid');
    messageEl.className = 'small error';
    return;
  }
  if (result.kind === 'preset') {
    const err = addAndActivate(result.profile, t('snack_imported', [result.profile.name]));
    if (err) {
      messageEl.textContent = err;
      messageEl.className = 'small error';
    } else {
      modal.close();
    }
    return;
  }
  modal.close();
  confirmDialog({
    title: t('import_backup_title'),
    body: t('import_backup_body', [String(result.state.profileOrder.length)]),
    confirm: t('import_backup_confirm'),
    danger: true,
    onConfirm: () => commit(P.serializeState(result.state), { undoable: true, snack: t('snack_backup_restored') }),
  });
}

function confirmResetAll() {
  confirmDialog({
    title: t('reset_title'),
    body: t('reset_body'),
    confirm: t('reset_confirm'),
    danger: true,
    onConfirm: async () => {
      const fresh = P.defaultState((key) => presetDisplayName(key));
      await chrome.storage.local.clear();
      undoStack.length = 0;
      state = fresh;
      await commit(P.serializeState(fresh), { snack: t('snack_reset') });
    },
  });
}

/* ============================================================= recorder */

function wheelCode(e) {
  if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
    if (e.deltaY < 0) return 'WheelUp';
    if (e.deltaY > 0) return 'WheelDown';
  } else {
    if (e.deltaX < 0) return 'WheelLeft';
    if (e.deltaX > 0) return 'WheelRight';
  }
  return null;
}

/**
 * Captures the next key (and, for bindings, mouse button or wheel) press.
 * @param {{mode: 'binding'|'hotkey', target?: string, hotkey?: 'cheatsheet'|'sensitivity'}} opts
 */
function openRecorder({ mode, target, hotkey }) {
  const isBinding = mode === 'binding';
  const title = isBinding ? t('rec_title', [targetLabel(t, target)]) : t('rec_hotkey_title', [t('hotkey_' + hotkey)]);
  const message = h('div', { class: 'rec-msg small', 'aria-live': 'polite' });
  const capture = h('div', { class: 'capture', tabindex: '0', role: 'button', 'aria-label': isBinding ? t('rec_prompt') : t('rec_prompt_keys') },
    h('div', { class: 'capture-icons' }, icon('keyboard', 28), isBinding ? icon('mouse', 28) : null),
    h('div', { class: 'capture-text', text: isBinding ? t('rec_prompt') : t('rec_prompt_keys') }),
    h('div', { class: 'small muted', text: t('rec_esc') }));
  const conflictBox = h('div', { class: 'conflict hidden' });
  let paused = false;

  const setError = (text) => {
    message.textContent = text;
    message.className = 'rec-msg small error';
  };
  const resume = () => {
    paused = false;
    conflictBox.classList.add('hidden');
    capture.classList.remove('done');
    capture.focus();
  };
  const askConflict = (text, primaryLabel, onPrimary, secondaryLabel, onSecondary) => {
    paused = true;
    capture.classList.add('done');
    message.textContent = '';
    conflictBox.replaceChildren(
      h('div', { class: 'small', text }),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary small', text: primaryLabel, onclick: onPrimary }),
        secondaryLabel ? h('button', { class: 'btn small', text: secondaryLabel, onclick: onSecondary }) : null,
        h('button', { class: 'btn small ghost', text: t('rec_again'), onclick: resume })));
    conflictBox.classList.remove('hidden');
    conflictBox.querySelector('button').focus();
  };

  const handleBinding = (code) => {
    const blocker = P.bindingBlocker(code, state.settings);
    if (blocker) {
      setError(t(blocker, [keyLabel(code)]));
      return;
    }
    const profile = P.activeProfile(state);
    if (profile.bindings[target].includes(code)) {
      modal.close();
      return;
    }
    const apply = (how) => {
      modal.close();
      updateProfile((p) => P.withBinding(p, target, code, how));
    };
    const others = P.targetsUsingCode(profile, code).filter((x) => x !== target);
    if (!others.length) {
      apply('add');
      return;
    }
    askConflict(
      t('rec_conflict', [keyLabel(code), others.map((x) => targetLabel(t, x)).join(', ')]),
      t('rec_move'), () => apply('move'),
      t('rec_both'), () => apply('add'));
  };

  const handleHotkey = (code) => {
    if (C.isMouseCode(code) || !C.isValidInputCode(code)) {
      setError(t('validation_invalid_input'));
      return;
    }
    const other = hotkey === 'cheatsheet' ? 'sensitivity' : 'cheatsheet';
    if (state.settings.hotkeys[other] === code) {
      setError(t('rec_hotkey_taken', [keyLabel(code)]));
      return;
    }
    const apply = () => {
      modal.close();
      updateSettings((s) => { s.hotkeys[hotkey] = code; });
    };
    const users = state.profileOrder.map((id) => state.profiles[id]).filter((p) => P.targetsUsingCode(p, code).length).map((p) => p.name);
    if (!users.length) {
      apply();
      return;
    }
    askConflict(t('rec_hotkey_conflict', [keyLabel(code), users.join(', ')]), t('rec_use_anyway'), apply);
  };

  const handle = (code) => (isBinding ? handleBinding(code) : handleHotkey(code));

  const onKey = (e) => {
    if (paused) {
      if (e.key === 'Escape') {
        e.preventDefault();
        modal.close();
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || !e.code) return;
    if (e.code === 'Escape') {
      modal.close();
      return;
    }
    handle(e.code);
  };
  const onMouseDown = (e) => {
    if (paused || !isBinding) return;
    e.preventDefault();
    const code = C.MOUSE_BUTTON_CODES[e.button];
    if (code) handle(code);
  };
  const onWheel = (e) => {
    if (paused || !isBinding) return;
    e.preventDefault();
    const code = wheelCode(e);
    if (code) handle(code);
  };
  const block = (e) => e.preventDefault();

  window.addEventListener('keydown', onKey, true);
  capture.addEventListener('mousedown', onMouseDown);
  capture.addEventListener('wheel', onWheel, { passive: false });
  capture.addEventListener('contextmenu', block);
  capture.addEventListener('auxclick', block);
  capture.addEventListener('mouseup', block);

  const modal = showModal(h('div', { class: 'modal recorder', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('h2', { text: title }),
    capture, message, conflictBox,
    h('div', { class: 'actions' }, h('button', { class: 'btn', text: t('cancel'), onclick: () => modal.close() }))), {
    handlesEscape: true,
    onClose: () => window.removeEventListener('keydown', onKey, true),
  });
  setTimeout(() => capture.focus(), 0);
}

/* =============================================================== status */

async function queryTabStatus() {
  let tab = null;
  try {
    if (WIDE) {
      const tabs = await chrome.tabs.query({ url: XBOX_TAB_URLS });
      tab = tabs.find((x) => x.active) || tabs[0] || null;
    } else {
      [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    }
  } catch (e) {
    return { kind: 'no-xcloud' };
  }
  if (!tab || !tab.url) return { kind: 'no-xcloud' };
  let host = '';
  try { host = new URL(tab.url).hostname; } catch (e) { /* ignore */ }
  if (!/(^|\.)xbox\.com$/i.test(host)) return { kind: 'no-xcloud' };
  if (tab.status === 'loading') return { kind: 'loading' };
  try {
    const resp = await withTimeout(chrome.tabs.sendMessage(tab.id, { type: 'cp:get-status' }), 900);
    if (resp && resp.ok) return Object.assign({ kind: 'ok', tabId: tab.id }, resp);
  } catch (e) {
    /* no content script in this tab */
  }
  return { kind: 'needs-reload', tabId: tab.id };
}

async function refreshStatus() {
  const next = await queryTabStatus();
  if (JSON.stringify(next) === JSON.stringify(tabStatus)) return;
  const hadGame = !!(tabStatus.game && tabStatus.game.id);
  tabStatus = next;
  const statusEl = app.querySelector('section.status');
  if (statusEl) statusEl.replaceWith(renderStatus());
  const slot = app.querySelector('#game-slot');
  if (slot) slot.replaceWith(renderGameCard());
  if (hadGame !== !!(next.game && next.game.id) && view.tab === 'settings') render();
}

/* =============================================================== render */

function render() {
  if (!state) return;
  closeMenu();
  keyLabel = makeKeyLabeler(state.settings, t, layoutMap);
  const scroller = app.querySelector('.scroll');
  const scrollTop = scroller ? scroller.scrollTop : 0;
  const active = document.activeElement;
  const focusKey = active && active.dataset ? active.dataset.fk : null;
  app.replaceChildren(...[
    renderHeader(),
    renderStatus(),
    renderPresetBar(),
    renderGameCard(),
    renderTabs(),
    renderMain(),
  ].filter(Boolean));
  app.removeAttribute('aria-busy');
  const nextScroller = app.querySelector('.scroll');
  if (nextScroller) nextScroller.scrollTop = scrollTop;
  if (focusKey && !activeModal) {
    const el = app.querySelector('[data-fk="' + CSS.escape(focusKey) + '"]');
    if (el) el.focus({ preventScroll: true });
  }
}

function renderHeader() {
  return h('header', { class: 'top' },
    h('img', { src: '../icons/icon-32.png', width: 28, height: 28, alt: '' }),
    h('div', { class: 'brand grow' },
      h('div', { class: 'name', text: t('extension_short_name') }),
      h('div', { class: 'tag small muted', text: state.enabled ? t('header_on') : t('header_off') })),
    switchEl({ checked: state.enabled, big: true, fk: 'master', label: t('master_toggle'), onchange: (v) => commit({ enabled: v }) }),
    h('button', {
      class: 'icon-btn', title: t('menu_more'), 'aria-label': t('menu_more'), 'aria-haspopup': 'menu', 'data-fk': 'main-menu',
      onclick: (e) => openMenu(e.currentTarget, [
        { icon: 'test', label: t('menu_tester'), onclick: () => openPage('pages/tester.html') },
        { icon: 'help', label: t('menu_welcome'), onclick: () => openPage('pages/welcome.html') },
        { icon: 'shortcut', label: t('menu_shortcuts'), onclick: () => openUrl('chrome://extensions/shortcuts') },
        { icon: 'external', label: t('menu_go_xcloud'), onclick: () => openUrl(XCLOUD_URL) },
        WIDE ? null : { divider: true },
        WIDE ? null : { icon: 'expand', label: t('menu_open_tab'), onclick: () => openPage('popup/popup.html?view=tab') },
      ]),
    }, icon('menu')));
}

function pill(text, ok) {
  return h('span', { class: 'pill' + (ok ? ' ok' : ''), text });
}

function renderStatus() {
  const s = tabStatus;
  let tone = '';
  let iconName = 'gamepad';
  let title = '';
  let detail = '';
  let action = null;
  const chips = [];
  const goButton = () => h('button', { class: 'btn small', onclick: () => openUrl(XCLOUD_URL) }, icon('external', 14), t('status_go_xcloud'));
  switch (s.kind) {
    case 'loading':
      title = t('status_checking');
      break;
    case 'no-xcloud':
      title = t('status_no_xcloud_title');
      detail = t('status_no_xcloud_detail');
      action = goButton();
      break;
    case 'needs-reload':
      tone = 'warn';
      iconName = 'reload';
      title = t('status_reload_title');
      detail = t('status_reload_detail');
      action = h('button', {
        class: 'btn small primary',
        onclick: () => {
          chrome.tabs.reload(s.tabId);
          tabStatus = { kind: 'loading' };
          render();
        },
      }, icon('reload', 14), t('status_reload_button'));
      break;
    default:
      if (!state.enabled) {
        title = t('status_off_title');
        detail = t('status_off_detail');
      } else if (!s.playContext) {
        title = t('status_store_title');
        detail = t('status_no_xcloud_detail');
        action = goButton();
      } else {
        tone = 'ok';
        title = s.game ? t('status_playing', [s.game.title]) : (s.streamDetected ? t('status_streaming') : t('status_ready'));
        if (!s.game && !s.streamDetected) detail = t('status_ready_detail');
        chips.push(pill(s.polling ? t('chip_controller_connected') : t('chip_controller_waiting'), s.polling));
        if (s.wantsMouse) chips.push(pill(s.locked ? t('chip_mouse_captured') : t('chip_mouse_click'), s.locked));
        else chips.push(pill(t('chip_mouse_unused'), false));
      }
  }
  return h('section', { class: 'status ' + tone, 'aria-live': 'polite' },
    h('div', { class: 'status-icon' }, icon(iconName, 20)),
    h('div', { class: 'grow' },
      h('div', { class: 'status-title', text: title }),
      detail ? h('div', { class: 'small muted', text: detail }) : null,
      chips.length ? h('div', { class: 'chips' }, chips) : null),
    action);
}

function renderPresetBar() {
  const many = state.profileOrder.length > 1;
  const current = P.activeProfile(state);
  return h('section', { class: 'preset-bar' },
    h('button', { class: 'icon-btn', title: t('preset_prev'), 'aria-label': t('preset_prev'), disabled: !many, 'data-fk': 'preset-prev', onclick: () => switchPreset(P.cycleProfileId(state, -1)) }, icon('left')),
    h('select', { class: 'select grow', 'aria-label': t('preset_select'), 'data-fk': 'preset-select', onchange: (e) => switchPreset(e.target.value) },
      state.profileOrder.map((id) => h('option', { value: id, selected: id === state.activeProfileId, text: state.profiles[id].name }))),
    h('button', { class: 'icon-btn', title: t('preset_next'), 'aria-label': t('preset_next'), disabled: !many, 'data-fk': 'preset-next', onclick: () => switchPreset(P.cycleProfileId(state, 1)) }, icon('right')),
    h('button', {
      class: 'icon-btn', title: t('preset_actions'), 'aria-label': t('preset_actions'), 'aria-haspopup': 'menu', 'data-fk': 'preset-menu',
      onclick: (e) => openMenu(e.currentTarget, [
        { icon: 'plus', label: t('preset_new'), onclick: openNewPresetDialog },
        { icon: 'copy', label: t('preset_duplicate'), onclick: openDuplicateDialog },
        { icon: 'edit', label: t('preset_rename'), onclick: openRenameDialog },
        { divider: true },
        { icon: 'download', label: t('preset_export'), onclick: exportActive },
        { icon: 'upload', label: t('preset_import'), onclick: openImport },
        current.presetKey ? { icon: 'restore', label: t('preset_restore'), onclick: confirmRestore } : null,
        { divider: true },
        { icon: 'trash', label: t('preset_delete'), danger: true, disabled: !many, onclick: confirmDelete },
      ]),
    }, icon('menu')));
}

function linkGame(game, profileId) {
  const prev = state.gameLinks[game.id];
  const doLink = () => commit(P.withGameLink(state, game, profileId), { undoable: true, snack: t('snack_linked', [game.title]) });
  if (prev && prev !== profileId && state.profiles[prev]) {
    confirmDialog({
      title: t('link_move_title'),
      body: t('link_move_body', [game.title, state.profiles[prev].name]),
      confirm: t('link_move_confirm'),
      onConfirm: doLink,
    });
    render();
    return;
  }
  doLink();
}

function unlinkGame(gameId) {
  commit(P.withoutGameLink(state, gameId), { undoable: true });
}

function renderGameCard() {
  const slot = h('div', { id: 'game-slot' });
  const game = tabStatus.kind === 'ok' && tabStatus.game ? tabStatus.game : null;
  if (!game) return slot;
  const current = P.activeProfile(state);
  const linkedId = state.gameLinks[game.id];
  const linkedHere = linkedId === current.id;
  const linkedOther = linkedId && !linkedHere ? state.profiles[linkedId] : null;
  let note = t('game_not_linked', [current.name]);
  if (linkedHere) note = t('game_linked_here', [current.name]);
  else if (linkedOther) note = t('game_linked_other', [linkedOther.name]);
  slot.append(h('section', { class: 'card game' },
    h('div', { class: 'row' },
      icon('play', 16),
      h('div', { class: 'grow' },
        h('div', { class: 'small muted', text: t('game_playing') }),
        h('div', { class: 'game-title', text: game.title })),
      switchEl({
        checked: linkedHere,
        fk: 'link-game',
        label: t('game_autoload', [current.name]),
        onchange: (v) => (v ? linkGame(game, current.id) : unlinkGame(game.id)),
      })),
    h('div', { class: 'small muted', text: note }),
    linkedId && !state.settings.autoSwitch ? h('div', { class: 'small warn-text', text: t('game_autoswitch_off') }) : null,
    linkedId && state.settings.autoSwitch && state.autoSwitchPaused ? h('div', { class: 'small warn-text', text: t('game_autoswitch_paused') }) : null));
  return slot;
}

function renderTabs() {
  const tabs = [['controls', t('tab_controls')], ['mouse', t('tab_mouse')], ['settings', t('tab_settings')]];
  return h('nav', { class: 'tabs', role: 'tablist' },
    tabs.map(([id, label]) => h('button', {
      role: 'tab',
      'aria-selected': String(view.tab === id),
      'data-fk': 'tab-' + id,
      onclick: () => {
        view.tab = id;
        sessionStorage.setItem('cp-tab', id);
        render();
      },
    }, label)));
}

function renderMain() {
  let body;
  if (view.tab === 'mouse') body = renderMouseTab();
  else if (view.tab === 'settings') body = renderSettingsTab();
  else body = renderControlsTab();
  return h('main', { class: 'scroll', role: 'tabpanel' }, body);
}

/* ------------------------------------------------------- controls tab */

function renderControlsTab() {
  const profile = P.activeProfile(state);
  const m = profile.mouse;
  const summary = m.stick === 'none'
    ? t('summary_mouse_off')
    : t('summary_mouse_on', [t(m.stick === 'left' ? 'stick_left' : 'stick_right'), String(m.sensitivity)]);
  const parts = [
    h('div', { class: 'summary' },
      icon('mouse', 16),
      h('span', { class: 'grow small', text: summary }),
      h('button', { class: 'btn small ghost', 'data-fk': 'tune', onclick: () => { view.tab = 'mouse'; render(); } }, t('summary_tune'))),
  ];
  for (const group of C.TARGET_GROUPS) {
    parts.push(h('div', { class: 'card group' },
      h('h3', { text: t('group_' + group.id) }),
      group.targets.map((target) => bindingRow(profile, target))));
  }
  return parts;
}

function bindingRow(profile, target) {
  const codes = profile.bindings[target] || [];
  const full = codes.length >= C.LIMITS.maxBindingsPerTarget;
  const label = targetLabel(t, target);
  return h('div', { class: 'bind-row' },
    glyph(target),
    h('div', { class: 'bind-name', text: label }),
    h('div', { class: 'bind-keys' },
      codes.length
        ? codes.map((code) => keyChip(code, () => updateProfile((p) => P.withoutBinding(p, target, code))))
        : h('span', { class: 'faint small', text: t('bind_none') }),
      h('button', {
        class: 'icon-btn add',
        title: full ? t('bind_full') : t('bind_add'),
        'aria-label': t('bind_add_for', [label]),
        disabled: full,
        'data-fk': 'add-' + target,
        onclick: () => openRecorder({ mode: 'binding', target }),
      }, icon('plus', 16))));
}

/* ---------------------------------------------------------- mouse tab */

function drawCurve(canvas, mouse) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 340;
  const hgt = canvas.clientHeight || 96;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(hgt * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent').trim() || '#5b8cff';
  const grid = css.getPropertyValue('--border').trim() || '#333';
  const faint = css.getPropertyValue('--text-faint').trim() || '#888';
  const pad = { l: 8, r: 8, t: 8, b: 18 };
  const iw = w - pad.l - pad.r;
  const ih = hgt - pad.t - pad.b;
  const maxSpeed = 4;
  ctx.clearRect(0, 0, w, hgt);
  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const y = pad.t + (ih * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + iw, y);
    ctx.stroke();
  }
  ctx.fillStyle = faint;
  ctx.font = '10px ' + (css.getPropertyValue('--font') || 'sans-serif');
  ctx.fillText(t('curve_slow'), pad.l, hgt - 4);
  const fastLabel = t('curve_fast');
  ctx.fillText(fastLabel, pad.l + iw - ctx.measureText(fastLabel).width, hgt - 4);
  if (mouse.stick === 'none') return;
  ctx.beginPath();
  for (let i = 0; i <= 80; i += 1) {
    const speed = (i / 80) * maxSpeed;
    const out = i === 0 ? 0 : Math.hypot(...core.shapeMouse(speed, 0, mouse));
    const x = pad.l + (i / 80) * iw;
    const y = pad.t + ih * (1 - out);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineTo(pad.l + iw, pad.t + ih);
  ctx.lineTo(pad.l, pad.t + ih);
  ctx.closePath();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function renderMouseTab() {
  const profile = P.activeProfile(state);
  const m = profile.mouse;
  const off = m.stick === 'none';
  const live = Object.assign({}, m);
  const canvas = h('canvas', { class: 'curve', role: 'img', 'aria-label': t('curve_label') });
  requestAnimationFrame(() => drawCurve(canvas, live));
  const setMouse = (key, value) => updateProfile((p) => { p.mouse[key] = value; return p; });
  const liveUpdate = (key) => (value) => {
    live[key] = value;
    drawCurve(canvas, live);
  };
  const hk = state.settings.hotkeys.sensitivity;
  return [
    h('div', { class: 'card' },
      h('h3', { text: t('mouse_card') }),
      settingRow(t('mouse_moves'), seg([
        ['right', t('stick_right_short')],
        ['left', t('stick_left_short')],
        ['none', t('mouse_off')],
      ], m.stick, (v) => setMouse('stick', v), 'mouse-stick', t('mouse_moves'))),
      slider({ fk: 'sens', label: t('mouse_sensitivity'), min: 1, max: 100, step: 1, value: m.sensitivity, disabled: off, format: (v) => String(v), onLive: liveUpdate('sensitivity'), onCommit: (v) => setMouse('sensitivity', v) }),
      canvas,
      slider({ fk: 'yratio', label: t('mouse_y_ratio'), hint: t('mouse_y_ratio_hint'), min: 0.25, max: 4, step: 0.05, value: m.yRatio, disabled: off, format: (v) => v.toFixed(2) + '×', onLive: liveUpdate('yRatio'), onCommit: (v) => setMouse('yRatio', v) }),
      slider({ fk: 'adz', label: t('mouse_anti_deadzone'), hint: t('mouse_anti_deadzone_hint'), min: 0, max: 0.6, step: 0.01, value: m.antiDeadzone, disabled: off, format: (v) => Math.round(v * 100) + '%', onLive: liveUpdate('antiDeadzone'), onCommit: (v) => setMouse('antiDeadzone', v) }),
      slider({ fk: 'curve', label: t('mouse_curve'), hint: t('mouse_curve_hint'), min: 0.4, max: 2.5, step: 0.05, value: m.curve, disabled: off, format: (v) => v.toFixed(2), onLive: liveUpdate('curve'), onCommit: (v) => setMouse('curve', v) }),
      slider({ fk: 'smooth', label: t('mouse_smoothing'), hint: t('mouse_smoothing_hint'), min: 4, max: 80, step: 1, value: m.smoothingMs, disabled: off, format: (v) => v + ' ms', onCommit: (v) => setMouse('smoothingMs', v) }),
      toggleRow(t('mouse_invert_y'), m.invertY, (v) => setMouse('invertY', v), { disabled: off, fk: 'invert' }),
      toggleRow(t('mouse_raw'), m.rawInput, (v) => setMouse('rawInput', v), { disabled: off, fk: 'raw', hint: t('mouse_raw_hint') })),
    h('div', { class: 'card' },
      h('h3', { text: t('keyboard_card') }),
      slider({ fk: 'walk', label: t('kb_walk'), hint: t('kb_walk_hint'), min: 0.1, max: 0.9, step: 0.05, value: profile.keyboard.walkFactor, format: (v) => Math.round(v * 100) + '%', onCommit: (v) => updateProfile((p) => { p.keyboard.walkFactor = v; return p; }) }),
      settingRow(t('kb_socd'), seg([
        ['last', t('kb_socd_last')],
        ['neutral', t('kb_socd_neutral')],
      ], profile.keyboard.socd, (v) => updateProfile((p) => { p.keyboard.socd = v; return p; }), 'socd', t('kb_socd')), t('kb_socd_hint'))),
    h('div', { class: 'card tip' },
      h('h3', { text: t('tips_title') }),
      h('ul', null,
        h('li', { text: t('tip_ingame_deadzone') }),
        hk ? h('li', { text: t('tip_ingame_adjust', [keyLabel(hk)]) }) : null,
        h('li', { text: t('tip_tester') })),
      h('button', { class: 'btn small', onclick: () => openPage('pages/tester.html') }, icon('test', 14), t('menu_tester'))),
  ];
}

/* ------------------------------------------------------- settings tab */

function hotkeyRow(which) {
  const code = state.settings.hotkeys[which];
  return settingRow(t('hotkey_' + which), h('div', { class: 'row' },
    code ? keyChip(code) : h('span', { class: 'faint small', text: t('hotkey_none') }),
    h('button', { class: 'btn small', 'data-fk': 'hk-' + which, onclick: () => openRecorder({ mode: 'hotkey', hotkey: which }) }, t('change')),
    code ? h('button', { class: 'icon-btn', title: t('hotkey_clear'), 'aria-label': t('hotkey_clear'), onclick: () => updateSettings((s) => { s.hotkeys[which] = null; }) }, icon('close', 14)) : null),
  t('hotkey_' + which + '_hint'));
}

function renderSettingsTab() {
  const s = state.settings;
  const current = P.activeProfile(state);
  const displayModes = [['none', t('display_none')], ['joystick', t('display_joystick')], ['pressed', t('display_pressed')], ['both', t('display_both')]];
  const links = Object.entries(state.gameLinks);
  const recentUnlinked = state.recentGames.filter((g) => state.gameLinks[g.id] !== current.id);
  const commandLabel = (name) => {
    const v = t('command_' + name.replace('toggle-enabled', 'toggle').replace('preset-next', 'next').replace('preset-prev', 'prev').replace('toggle-cheatsheet', 'cheatsheet'));
    return v.startsWith('command_') ? name : v;
  };
  return [
    h('div', { class: 'card' },
      h('h3', { text: t('settings_overlay') }),
      toggleRow(t('set_toasts'), s.showToasts, (v) => updateSettings((x) => { x.showToasts = v; }), { fk: 'toasts' }),
      toggleRow(t('set_mouse_hint'), s.showMouseHint, (v) => updateSettings((x) => { x.showMouseHint = v; }), { fk: 'mhint' }),
      selectRow(t('set_display'), displayModes, s.inputDisplay.mode, (v) => updateSettings((x) => { x.inputDisplay.mode = v; }), { fk: 'display', hint: t('set_display_hint') }),
      selectRow(t('set_display_corner'), [['bottom-left', t('corner_bl')], ['bottom-right', t('corner_br')]], s.inputDisplay.corner, (v) => updateSettings((x) => { x.inputDisplay.corner = v; }), { fk: 'corner' }),
      selectRow(t('set_display_preset', [current.name]), [['global', t('display_global')]].concat(displayModes), current.inputDisplay || 'global',
        (v) => updateProfile((p) => { p.inputDisplay = v === 'global' ? null : v; return p; }), { fk: 'display-preset' })),
    h('div', { class: 'card' },
      h('h3', { text: t('settings_games') }),
      toggleRow(t('set_autoswitch'), s.autoSwitch, (v) => updateSettings((x) => { x.autoSwitch = v; }), { fk: 'autoswitch', hint: t('set_autoswitch_hint') }),
      toggleRow(t('set_autoswitch_pause'), state.autoSwitchPaused, (v) => commit({ autoSwitchPaused: v }), { fk: 'autopause', hint: t('set_autoswitch_pause_hint'), disabled: !s.autoSwitch }),
      links.length
        ? links.map(([gameId, profileId]) => h('div', { class: 'link-row' },
          icon('link', 14),
          h('span', { class: 'grow', text: P.gameName(state, gameId) }),
          h('span', { class: 'small muted', text: state.profiles[profileId].name }),
          h('button', { class: 'icon-btn', title: t('link_remove'), 'aria-label': t('link_remove'), onclick: () => unlinkGame(gameId) }, icon('close', 14))))
        : h('div', { class: 'link-row small faint', text: t('links_none') }),
      recentUnlinked.length
        ? h('div', { class: 'set-row' },
          h('select', {
            class: 'select grow', 'aria-label': t('link_recent', [current.name]), 'data-fk': 'link-recent',
            onchange: (e) => {
              const game = state.recentGames.find((g) => g.id === e.target.value);
              if (game) linkGame(game, current.id);
            },
          }, h('option', { value: '', text: t('link_recent', [current.name]) }), recentUnlinked.map((g) => h('option', { value: g.id, text: g.title }))))
        : h('div', { class: 'small faint', text: t('links_recent_none') })),
    h('div', { class: 'card' },
      h('h3', { text: t('settings_controller') }),
      selectRow(t('set_controller_mode'), [['merge', t('controller_merge')], ['virtual', t('controller_virtual')]], s.controllerMode, (v) => updateSettings((x) => { x.controllerMode = v; }), { fk: 'cmode', hint: t('set_controller_mode_hint') }),
      toggleRow(t('set_keyboard_lock'), s.keyboardLock, (v) => updateSettings((x) => { x.keyboardLock = v; }), { fk: 'kblock', hint: t('set_keyboard_lock_hint') })),
    h('div', { class: 'card' },
      h('h3', { text: t('settings_shortcuts') }),
      hotkeyRow('cheatsheet'),
      hotkeyRow('sensitivity'),
      commands.filter((c) => c.name && c.name !== '_execute_action').map((c) => settingRow(commandLabel(c.name),
        c.shortcut ? keyChipText(formatShortcut(c.shortcut)) : h('span', { class: 'faint small', text: t('shortcut_not_set') }))),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn small', onclick: () => openUrl('chrome://extensions/shortcuts') }, icon('shortcut', 14), t('shortcuts_change')))),
    h('div', { class: 'card' },
      h('h3', { text: t('settings_language') }),
      selectRow(t('set_language'), [['auto', t('lang_auto')], ['en', 'English'], ['es', 'Español'], ['pt_BR', 'Português (Brasil)']], s.language, (v) => updateSettings((x) => { x.language = v; }), { fk: 'lang' }),
      toggleRow(t('set_translate_keys'), s.translateKeys, (v) => updateSettings((x) => { x.translateKeys = v; }), { fk: 'trkeys' }),
      toggleRow(t('set_layout_labels'), s.layoutLabels, (v) => updateSettings((x) => { x.layoutLabels = v; }), { fk: 'layout', hint: t('set_layout_labels_hint') }),
      selectRow(t('set_theme'), [['auto', t('theme_auto')], ['dark', t('theme_dark')], ['light', t('theme_light')]], s.theme, (v) => updateSettings((x) => { x.theme = v; }), { fk: 'theme' })),
    h('div', { class: 'card' },
      h('h3', { text: t('settings_backup') }),
      h('div', { class: 'small muted', text: t('backup_desc') }),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn small', onclick: exportBackup }, icon('download', 14), t('backup_export')),
        h('button', { class: 'btn small', onclick: openImport }, icon('upload', 14), t('backup_import')),
        h('button', { class: 'btn small danger', onclick: confirmResetAll }, icon('restore', 14), t('backup_reset')))),
    h('div', { class: 'card about' },
      h('h3', { text: t('settings_about') }),
      h('p', { text: t('about_version', [chrome.runtime.getManifest().version]) }),
      h('p', { text: t('about_privacy') }),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn small', onclick: () => openPage('pages/welcome.html') }, icon('help', 14), t('menu_welcome')),
        h('button', { class: 'btn small', onclick: () => openPage('pages/tester.html') }, icon('test', 14), t('menu_tester')))),
  ];
}

function keyChipText(text) {
  return h('span', { class: 'key plain', text });
}

/* ================================================================= init */

async function init() {
  if (WIDE) document.body.classList.add('wide');
  state = await readState();
  applyTheme(state.settings.theme);
  t = await loadTranslator(state.settings.language);
  layoutMap = await getLayoutMap();
  try {
    commands = await chrome.commands.getAll();
  } catch (e) {
    commands = [];
  }
  document.title = t('extension_short_name');
  render();
  refreshStatus();
  setInterval(refreshStatus, 1000);
  if (WIDE && location.hash === '#import') {
    history.replaceState(null, '', location.pathname + location.search);
    openImport();
  }
}

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local' || !state) return;
  const fresh = P.normalizeState(await chrome.storage.local.get(null));
  if (JSON.stringify(fresh) === JSON.stringify(state)) return;
  const langChanged = fresh.settings.language !== state.settings.language;
  state = fresh;
  if (langChanged) t = await loadTranslator(state.settings.language);
  applyTheme(state.settings.theme);
  render();
});

document.addEventListener('keydown', (e) => {
  if (activeModal || activeMenu) return;
  const target = e.target;
  const typing = target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable);
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
    e.preventDefault();
    undo();
  }
});

window.addEventListener('focus', () => {
  // Shortcuts may have been changed on chrome://extensions/shortcuts.
  chrome.commands.getAll().then((list) => {
    if (JSON.stringify(list) !== JSON.stringify(commands)) {
      commands = list;
      if (view.tab === 'settings') render();
    }
  }).catch(() => {});
});

init();
