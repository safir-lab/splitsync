// shared/i18n.js - Localization engine loading directly from _locales/*/messages.json
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SplitSyncI18n = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TRANSLATIONS = {
    en: {},
    tr: {}
  };

  async function loadLocaleFile(lang) {
    try {
      const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
        ? chrome.runtime.getURL(`_locales/${lang}/messages.json`)
        : `../_locales/${lang}/messages.json`;
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const raw = await res.json();
        const parsed = {};
        Object.entries(raw || {}).forEach(([key, entry]) => {
          if (entry && typeof entry.message === 'string') {
            parsed[key] = entry.message;
          }
        });
        TRANSLATIONS[lang] = parsed;
      }
    } catch (err) {
      console.warn(`[SplitSync] Failed to load _locales/${lang}/messages.json:`, err);
    }
  }

  function getBrowserDefaultLanguage() {
    let raw = '';
    if (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage) {
      raw = chrome.i18n.getUILanguage();
    }
    if (!raw && typeof navigator !== 'undefined') {
      raw = navigator.language || navigator.userLanguage || '';
    }
    raw = (raw || 'en').toLowerCase().trim();
    return raw.startsWith('tr') ? 'tr' : 'en';
  }

  let currentLang = getBrowserDefaultLanguage();

  async function initLanguage() {
    await Promise.all([loadLocaleFile('en'), loadLocaleFile('tr')]);

    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
        const stored = await chrome.storage.sync.get('preferredLanguage');
        if (stored.preferredLanguage === 'tr' || stored.preferredLanguage === 'en') {
          currentLang = stored.preferredLanguage;
        } else {
          currentLang = getBrowserDefaultLanguage();
        }
      } else {
        currentLang = getBrowserDefaultLanguage();
      }
    } catch {
      currentLang = getBrowserDefaultLanguage();
    }

    applyToDocument();
    return currentLang;
  }

  function getLanguage() {
    return currentLang;
  }

  async function setLanguage(lang) {
    if (lang !== 'tr' && lang !== 'en') lang = 'en';
    currentLang = lang;
    if (!TRANSLATIONS[lang] || Object.keys(TRANSLATIONS[lang]).length === 0) {
      await loadLocaleFile(lang);
    }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.sync) {
        await chrome.storage.sync.set({ preferredLanguage: lang });
      }
    } catch {}
    applyToDocument();
    return currentLang;
  }

  function t(key, params = {}) {
    const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.en || {};
    let str = dict[key] || TRANSLATIONS.en?.[key] || key;
    if (typeof str === 'string') {
      Object.entries(params).forEach(([k, v]) => {
        str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
      });
    }
    return str;
  }

  function applyToDocument(doc = document) {
    if (!doc) return;
    doc.documentElement.lang = currentLang;

    // 1. Text content: [data-i18n]
    doc.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = t(key);
      }
    });

    // 2. Placeholder: [data-i18n-placeholder]
    doc.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) {
        el.setAttribute('placeholder', t(key));
      }
    });

    // 3. Title: [data-i18n-title]
    doc.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (key) {
        el.setAttribute('title', t(key));
      }
    });

    // 4. Update language toggle button states if present
    doc.querySelectorAll('.lang-btn').forEach((btn) => {
      const btnLang = btn.getAttribute('data-lang');
      if (btnLang === currentLang) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  }

  return {
    t,
    getLanguage,
    setLanguage,
    initLanguage,
    applyToDocument,
    getBrowserDefaultLanguage,
    TRANSLATIONS
  };
});
