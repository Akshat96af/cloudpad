/* CloudPad welcome page */
import { I18N, h, loadTranslator, applyTheme, getLayoutMap, makeKeyLabeler, readState, formatShortcut } from '../lib/ui.js';

(async () => {
  const state = await readState();
  applyTheme(state.settings.theme);
  const t = await loadTranslator(state.settings.language);
  I18N.applyToDom(document, t);
  document.title = t('welcome_title');
  const keyLabel = makeKeyLabeler(state.settings, t, await getLayoutMap());

  const list = document.getElementById('shortcuts');
  const row = (label, keys) => [h('span', { text: label }), h('span', { class: 'key plain', text: keys })];
  let commands = [];
  try { commands = await chrome.commands.getAll(); } catch (e) { /* ignore */ }
  const names = { 'toggle-enabled': 'command_toggle', 'preset-next': 'command_next', 'preset-prev': 'command_prev', 'toggle-cheatsheet': 'command_cheatsheet' };
  for (const c of commands) {
    if (!names[c.name]) continue;
    list.append(...row(t(names[c.name]), c.shortcut ? formatShortcut(c.shortcut) : t('shortcut_not_set')));
  }
  const hk = state.settings.hotkeys;
  if (hk.cheatsheet) list.append(...row(t('hotkey_cheatsheet'), t('welcome_hold', [keyLabel(hk.cheatsheet)])));
  if (hk.sensitivity) list.append(...row(t('hotkey_sensitivity'), t('welcome_hold_arrows', [keyLabel(hk.sensitivity)])));

  const open = (url) => chrome.tabs.create({ url });
  document.getElementById('go-xcloud').addEventListener('click', () => open('https://www.xbox.com/play'));
  document.getElementById('open-tester').addEventListener('click', () => open(chrome.runtime.getURL('pages/tester.html')));
  document.getElementById('change-shortcuts').addEventListener('click', () => open('chrome://extensions/shortcuts'));
})();
