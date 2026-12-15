/*
 * CloudPad tester: runs the same page-world engine the game page uses
 * (loaded by tester.html) and visualises what a game would read from
 * navigator.getGamepads().
 */
import { C, P, I18N, h, loadTranslator, applyTheme, getLayoutMap, makeKeyLabeler, targetLabel, readState } from '../lib/ui.js';

let state = null;
let t = (k) => k;
let keyLabel = (c) => c;
let layoutMap = null;

const $ = (id) => document.getElementById(id);
const capture = $('capture');
const presetSelect = $('preset');
const sens = $('sens');
const sensValue = $('sens-value');

function toEngine(msg) {
  msg.bridge = 'tester';
  document.dispatchEvent(new CustomEvent(C.EVENTS.TO_PAGE, { detail: JSON.stringify(msg) }));
}

function sendConfig() {
  const profile = P.activeProfile(state);
  toEngine({
    type: 'config',
    enabled: true,
    profile,
    wantsMouse: P.profileUsesMouse(profile),
    hud: 'none',
    captureSelector: '#capture',
    ignorePlayCheck: true,
    debugInputs: true,
    settings: {
      controllerMode: state.settings.controllerMode,
      keyboardLock: false,
      hotkeys: { cheatsheet: null, sensitivity: null },
    },
  });
}

function renderPresetSelect() {
  presetSelect.replaceChildren(...state.profileOrder.map((id) => h('option', {
    value: id, selected: id === state.activeProfileId, text: state.profiles[id].name,
  })));
  const m = P.activeProfile(state).mouse;
  sens.value = String(m.sensitivity);
  sensValue.textContent = String(m.sensitivity);
  sens.disabled = m.stick === 'none';
  $('off-banner').classList.toggle('hidden', state.enabled);
}

/* ------------------------------------------------------------ visuals */

const AXIS_NAMES = ['LX', 'LY', 'RX', 'RY'];
const axisEls = AXIS_NAMES.map((name) => {
  const fill = h('div', { class: 'fill' });
  const val = h('span', { class: 'val', text: '0.00' });
  $('axes').append(h('div', { class: 'axis' }, h('span', { text: name }), h('div', { class: 'track' }, fill), val));
  return { fill, val };
});

const buttonCells = C.BUTTONS.map((name) => {
  const value = h('span', { text: '0' });
  const cell = h('div', { class: 'btn-cell', title: name }, h('span', { text: C.TARGET_SHORT[name] }), value);
  $('buttons').append(cell);
  return { cell, value };
});

const padParts = new Map();
for (const node of document.querySelectorAll('#pad [data-btn]')) {
  const i = Number(node.getAttribute('data-btn'));
  if (!padParts.has(i)) padParts.set(i, []);
  padParts.get(i).push(node);
}
const lsKnob = document.querySelector('#ls .knob');
const rsKnob = document.querySelector('#rs .knob');
const ltFill = $('lt-fill');
const rtFill = $('rt-fill');

let lastTimestamp = -1;
let updates = 0;
let rateWindowStart = performance.now();

function setAxis(i, v) {
  const el = axisEls[i];
  const pct = Math.min(1, Math.abs(v)) * 50;
  el.fill.style.left = v < 0 ? (50 - pct) + '%' : '50%';
  el.fill.style.width = pct + '%';
  el.val.textContent = v.toFixed(2);
}

function moveKnob(knob, stickEl, x, y) {
  knob.setAttribute('transform', `translate(${(x * 17).toFixed(2)} ${(y * 17).toFixed(2)})`);
  stickEl.classList.toggle('moved', Math.hypot(x, y) > 0.05);
}

function setTrigger(fill, value) {
  const height = 38 * Math.max(0, Math.min(1, value));
  fill.setAttribute('y', String(46 - height));
  fill.setAttribute('height', String(height));
}

function frame() {
  const pads = navigator.getGamepads();
  const gp = pads && pads[0];
  const now = performance.now();
  if (gp) {
    if (gp.timestamp !== lastTimestamp) {
      lastTimestamp = gp.timestamp;
      updates += 1;
    }
    for (let i = 0; i < 4; i += 1) setAxis(i, gp.axes[i] || 0);
    gp.buttons.forEach((b, i) => {
      const cell = buttonCells[i];
      if (!cell) return;
      cell.cell.classList.toggle('on', b.pressed);
      cell.value.textContent = b.value.toFixed(i === 6 || i === 7 ? 2 : 0);
      for (const node of padParts.get(i) || []) node.classList.toggle('on', b.pressed);
    });
    moveKnob(lsKnob, $('ls'), gp.axes[0] || 0, gp.axes[1] || 0);
    moveKnob(rsKnob, $('rs'), gp.axes[2] || 0, gp.axes[3] || 0);
    setTrigger(ltFill, gp.buttons[6] ? gp.buttons[6].value : 0);
    setTrigger(rtFill, gp.buttons[7] ? gp.buttons[7].value : 0);
    $('st-engine').textContent = t('tester_engine_on');
    $('st-engine').className = 'ok';
  } else {
    $('st-engine').textContent = t('tester_engine_off');
    $('st-engine').className = 'warn';
  }
  if (now - rateWindowStart >= 1000) {
    $('st-rate').textContent = String(Math.round((updates * 1000) / (now - rateWindowStart)));
    updates = 0;
    rateWindowStart = now;
  }
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------ engine events */

function describeTargets(code) {
  const profile = P.activeProfile(state);
  const targets = P.targetsUsingCode(profile, code).map((x) => targetLabel(t, x));
  return targets.length ? '→ ' + targets.join(', ') : '';
}

document.addEventListener(C.EVENTS.TO_EXT, (e) => {
  let msg;
  try { msg = JSON.parse(e.detail); } catch (err) { return; }
  if (!msg || !state) return;
  if (msg.type === 'hello') sendConfig();
  if (msg.type === 'status') {
    capture.classList.toggle('locked', !!msg.locked);
    const profile = P.activeProfile(state);
    let mouse = t('tester_mouse_unused');
    if (P.profileUsesMouse(profile)) mouse = msg.locked ? t('chip_mouse_captured') : t('chip_mouse_click');
    $('st-mouse').textContent = mouse;
    $('st-mouse').className = msg.locked ? 'ok' : '';
  }
  if (msg.type === 'input') {
    $('last-input').textContent = keyLabel(msg.code);
    $('last-targets').textContent = describeTargets(msg.code);
  }
  if (msg.type === 'lock-error') {
    $('st-mouse').textContent = t('toast_lock_' + (['denied', 'cooldown'].includes(msg.reason) ? msg.reason : 'other'));
    $('st-mouse').className = 'warn';
  }
});

function updateRealPadStatus() {
  // Real controllers are merged into (or hidden behind) the virtual pad.
  $('st-real').textContent = state.settings.controllerMode === 'merge' ? t('tester_real_merge') : t('tester_real_hidden');
}

/* ------------------------------------------------------------- setup */

async function apply(fresh) {
  const langChanged = !state || fresh.settings.language !== state.settings.language;
  state = fresh;
  applyTheme(state.settings.theme);
  if (langChanged) {
    t = await loadTranslator(state.settings.language);
    I18N.applyToDom(document, t);
    document.title = t('tester_title');
  }
  keyLabel = makeKeyLabeler(state.settings, t, layoutMap);
  renderPresetSelect();
  updateRealPadStatus();
  sendConfig();
}

presetSelect.addEventListener('change', () => {
  chrome.storage.local.set({ activeProfileId: presetSelect.value, autoSwitchPaused: false });
});

sens.addEventListener('input', () => { sensValue.textContent = sens.value; });
sens.addEventListener('change', async () => {
  const latest = await readState();
  const profile = P.activeProfile(latest);
  profile.mouse.sensitivity = Number(sens.value);
  profile.updatedAt = Date.now();
  await chrome.storage.local.set({ profiles: latest.profiles });
});

$('turn-on').addEventListener('click', () => chrome.storage.local.set({ enabled: true }));

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === 'local') await apply(await readState());
});

(async () => {
  layoutMap = await getLayoutMap();
  await apply(await readState());
  requestAnimationFrame(frame);
})();
