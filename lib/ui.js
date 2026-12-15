/*
 * CloudPad - helpers shared by the extension pages (popup, tester, welcome).
 */
import '../shared/constants.js';
import '../shared/profiles.js';
import '../shared/i18n.js';

export const C = globalThis.CloudPad.constants;
export const P = globalThis.CloudPad.profiles;
export const I18N = globalThis.CloudPad.i18n;

/**
 * Tiny element builder: h('button', {class: 'x', onclick}, 'text', child).
 * Props starting with "on" become listeners; `dataset`, `style` (object) and
 * boolean attributes are supported. Children may be nodes, strings or arrays.
 */
export function h(tag, props, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else if (key in node && typeof value !== 'string') node[key] = value;
      else node.setAttribute(key, value === true ? '' : String(value));
    }
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(node, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) appendChildren(node, child);
    else node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

const localeCache = new Map();

async function fetchLocale(lang) {
  if (!localeCache.has(lang)) {
    try {
      const res = await fetch(chrome.runtime.getURL(`_locales/${lang}/messages.json`));
      localeCache.set(lang, I18N.flatten(await res.json()));
    } catch (e) {
      localeCache.set(lang, {});
    }
  }
  return localeCache.get(lang);
}

/** Returns a translator for the language setting ('auto' follows the browser). */
export async function loadTranslator(languageSetting) {
  const lang = I18N.resolveLanguage(languageSetting, chrome.i18n.getUILanguage());
  const [messages, fallback] = await Promise.all([fetchLocale(lang), fetchLocale('en')]);
  document.documentElement.lang = lang.replace('_', '-');
  return I18N.createTranslator(messages, fallback);
}

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'dark' || theme === 'light') root.dataset.theme = theme;
  else delete root.dataset.theme;
}

export async function getLayoutMap() {
  try {
    if (navigator.keyboard && typeof navigator.keyboard.getLayoutMap === 'function') {
      return await navigator.keyboard.getLayoutMap();
    }
  } catch (e) {
    /* not available here */
  }
  return null;
}

/** A function that labels input codes according to the user's settings. */
export function makeKeyLabeler(settings, t, layoutMap) {
  return (code) => C.inputLabel(code, {
    layoutMap: settings.layoutLabels ? layoutMap : null,
    translate: settings.translateKeys ? (key) => { const v = t(key); return v === key ? '' : v; } : null,
  });
}

export function targetLabel(t, target) {
  const v = t('target_' + target);
  return v === 'target_' + target ? C.TARGET_LABELS[target] : v;
}

export async function readState() {
  return P.normalizeState(await chrome.storage.local.get(null));
}

export function downloadText(filename, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename, style: { display: 'none' } });
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1000);
}

export function slugify(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'preset';
}

/** chrome.commands names some keys ("Alt+Shift+Period"); show the symbol instead. */
const SHORTCUT_KEYS = { Comma: ',', Period: '.', Up: '↑', Down: '↓', Left: '←', Right: '→' };
export function formatShortcut(shortcut) {
  return String(shortcut || '').split('+').map((part) => SHORTCUT_KEYS[part] || part).join('+');
}

/** Inline SVG icons (stroke-based, inherit currentColor). */
const ICONS = {
  menu: '<circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  gamepad: '<path d="M7 9h4M9 7v4"/><circle cx="15.5" cy="10" r="1"/><circle cx="17.5" cy="12.5" r="1"/><path d="M6.5 5h11a4 4 0 0 1 3.9 3.2l1 5.3a3 3 0 0 1-5.3 2.4L15.5 14h-7l-1.6 1.9a3 3 0 0 1-5.3-2.4l1-5.3A4 4 0 0 1 6.5 5z"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18h.01"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v5h5"/>',
  test: '<path d="M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21.5h11.6a2 2 0 0 0 1.7-3L14 9V3"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01"/>',
  shortcut: '<path d="M8 4H6a2 2 0 0 0-2 2v2M16 4h2a2 2 0 0 1 2 2v2M8 20H6a2 2 0 0 1-2-2v-2M16 20h2a2 2 0 0 0 2-2v-2"/><path d="M9 12h6"/>',
  expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
};

export function icon(name, size) {
  const s = size || 18;
  const span = document.createElement('span');
  span.className = 'ico';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return span;
}
