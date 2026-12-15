/*
 * CloudPad - translations.
 *
 * Messages come from _locales/<lang>/messages.json, loaded by the caller, so
 * the language can be chosen in settings (chrome.i18n only follows the
 * browser's language). Missing keys fall back to English.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.CloudPad = root.CloudPad || {};
    root.CloudPad.i18n = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const AVAILABLE = ['en', 'es', 'pt_BR'];

  /** Picks one of the shipped languages for a setting ('auto' or a code) and the browser language. */
  function resolveLanguage(setting, uiLanguage) {
    if (AVAILABLE.includes(setting)) return setting;
    const ui = String(uiLanguage || 'en').replace('-', '_').toLowerCase();
    if (ui.startsWith('pt')) return 'pt_BR';
    if (ui.startsWith('es')) return 'es';
    return 'en';
  }

  /** Flattens messages.json ({key: {message}}) to {key: message}. */
  function flatten(json) {
    const out = {};
    if (!json || typeof json !== 'object') return out;
    for (const [key, value] of Object.entries(json)) {
      if (value && typeof value.message === 'string') out[key] = value.message;
    }
    return out;
  }

  /** Replaces $1..$9 with substitutions; $$ is a literal dollar sign. */
  function format(message, subs) {
    const list = subs === undefined || subs === null ? [] : (Array.isArray(subs) ? subs : [subs]);
    return message.replace(/\$(\$|[1-9])/g, (m, g) => {
      if (g === '$') return '$';
      const v = list[Number(g) - 1];
      return v === undefined || v === null ? '' : String(v);
    });
  }

  /**
   * @param {Record<string,string>|null} messages flattened messages of the chosen language
   * @param {Record<string,string>|null} fallback flattened English messages
   * @returns {(key: string, subs?: any) => string}
   */
  function createTranslator(messages, fallback) {
    return function t(key, subs) {
      const m = (messages && messages[key]) || (fallback && fallback[key]);
      return typeof m === 'string' ? format(m, subs) : key;
    };
  }

  /** Translates [data-i18n], [data-i18n-title], [data-i18n-placeholder] and [data-i18n-aria] inside a root. */
  function applyToDom(rootEl, t) {
    for (const el of rootEl.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of rootEl.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
    for (const el of rootEl.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
    for (const el of rootEl.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  }

  return Object.freeze({ AVAILABLE, resolveLanguage, flatten, format, createTranslator, applyToDom });
});
