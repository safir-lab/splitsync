// shared/config.js - Loads default URL configuration from /config.json
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SplitSyncConfig = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let cachedConfig = {
    leftUrl: '',
    rightUrl: '',
    autoFillOnLoad: false
  };

  async function loadConfig() {
    try {
      const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
        ? chrome.runtime.getURL('config.json')
        : '../config.json';
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        cachedConfig = {
          leftUrl: json?.defaultUrls?.leftUrl || json?.leftUrl || '',
          rightUrl: json?.defaultUrls?.rightUrl || json?.rightUrl || '',
          autoFillOnLoad: Boolean(json?.autoFillOnLoad)
        };
      }
    } catch (err) {
      console.warn('[SplitSync] Failed to load config.json:', err);
    }
    return cachedConfig;
  }

  function getConfig() {
    return cachedConfig;
  }

  return {
    loadConfig,
    getConfig
  };
});
