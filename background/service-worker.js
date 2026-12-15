/*
 * CloudPad - background service worker.
 *
 * Small on purpose: storage initialisation/migration, keyboard commands,
 * the toolbar badge, translations for content scripts, and re-injecting the
 * content scripts into open Xbox tabs after an install or update (so the user
 * doesn't have to reload the page).
 */
import '../shared/constants.js';
import '../shared/profiles.js';
import '../shared/i18n.js';

const { profiles: P, i18n: I18N } = globalThis.CloudPad;

const XCLOUD_URLS = ['https://www.xbox.com/*', 'https://play.xbox.com/*'];
const messageCache = new Map();

async function readState() {
  return P.normalizeState(await chrome.storage.local.get(null));
}

/** Normalises storage, writing back only the keys that actually changed. */
async function initStorage() {
  const raw = await chrome.storage.local.get(null);
  const state = P.normalizeState(raw, {
    presetName: (key) => chrome.i18n.getMessage('preset_name_' + key) || null,
  });
  const serialized = P.serializeState(state);
  const changed = {};
  for (const [key, value] of Object.entries(serialized)) {
    if (JSON.stringify(raw[key]) !== JSON.stringify(value)) changed[key] = value;
  }
  if (Object.keys(changed).length) await chrome.storage.local.set(changed);
  return state;
}

async function updateBadge(enabled) {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: '#5b6474' });
    await chrome.action.setBadgeText({ text: enabled ? '' : 'OFF' });
  } catch (e) {
    /* action API unavailable during shutdown */
  }
}

/** Injects the content scripts into Xbox tabs that were open before install/update. */
async function injectIntoOpenTabs() {
  const scripts = chrome.runtime.getManifest().content_scripts || [];
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: XCLOUD_URLS });
  } catch (e) {
    return;
  }
  for (const tab of tabs) {
    if (tab.id === undefined || tab.discarded) continue;
    for (const cs of scripts) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: cs.js,
          world: cs.world === 'MAIN' ? 'MAIN' : 'ISOLATED',
          injectImmediately: true,
        });
      } catch (e) {
        /* tab closed, crashed or not scriptable */
      }
    }
  }
}

async function loadLocale(lang) {
  const code = I18N.AVAILABLE.includes(lang) ? lang : 'en';
  if (!messageCache.has(code)) {
    const res = await fetch(chrome.runtime.getURL(`_locales/${code}/messages.json`));
    messageCache.set(code, I18N.flatten(await res.json()));
  }
  return messageCache.get(code);
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  const state = await initStorage();
  await updateBadge(state.enabled);
  if (reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('pages/welcome.html') });
  }
  if (reason === 'install' || reason === 'update') await injectIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  const state = await initStorage();
  await updateBadge(state.enabled);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.enabled) updateBadge(changes.enabled.newValue !== false);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  const state = await readState();
  switch (command) {
    case 'toggle-enabled':
      await chrome.storage.local.set({ enabled: !state.enabled });
      break;
    case 'preset-next':
    case 'preset-prev': {
      const id = P.cycleProfileId(state, command === 'preset-next' ? 1 : -1);
      await chrome.storage.local.set({ activeProfileId: id, autoSwitchPaused: false });
      break;
    }
    case 'toggle-cheatsheet': {
      const target = tab && tab.id !== undefined ? tab : await activeTab();
      if (target && target.id !== undefined) {
        chrome.tabs.sendMessage(target.id, { type: 'cp:toggle-cheatsheet' }).catch(() => {});
      }
      break;
    }
    default:
      break;
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string' || sender.id !== chrome.runtime.id) return undefined;
  if (msg.type === 'cp:get-messages') {
    Promise.all([loadLocale(msg.lang), loadLocale('en')])
      .then(([messages, fallback]) => sendResponse({ messages, fallback }))
      .catch(() => sendResponse(null));
    return true;
  }
  return undefined;
});
