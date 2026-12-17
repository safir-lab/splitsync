// popup/popup.js - Controller for SplitSync popup

document.addEventListener('DOMContentLoaded', async () => {
  const tr = (key, params) => (typeof SplitSyncI18n !== 'undefined' ? SplitSyncI18n.t(key, params) : key);

  if (typeof SplitSyncI18n !== 'undefined') {
    await SplitSyncI18n.initLanguage();
  }

  const leftUrlInput = document.getElementById('leftUrlInput');
  const rightUrlInput = document.getElementById('rightUrlInput');
  const openInTabBtn = document.getElementById('openInTabBtn');
  const sessionStatusBadge = document.getElementById('sessionStatusBadge');
  const sessionStatusText = document.getElementById('sessionStatusText');
  const statusMessage = document.getElementById('statusMessage');

  function normalizeUrl(url) {
    if (!url) return '';
    const trimmed = url.trim();
    if (
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('file://') ||
      trimmed.startsWith('chrome-extension://')
    ) {
      return trimmed;
    }
    return 'https://' + trimmed;
  }

  function showStatus(text, type = 'info', duration = 3500) {
    statusMessage.textContent = text;
    statusMessage.className = `status-message ${type}`;
    if (duration > 0) {
      setTimeout(() => {
        statusMessage.className = 'status-message';
      }, duration);
    }
  }

  let lastSessionActive = false;

  function updateSessionIndicator(isActive) {
    lastSessionActive = isActive;
    if (isActive) {
      sessionStatusBadge.classList.add('active');
      sessionStatusText.textContent = tr('popupStatusActiveMode', { mode: tr('popupModeInTab') });
    } else {
      sessionStatusBadge.classList.remove('active');
      sessionStatusText.textContent = tr('popupStatusReady');
    }
  }

  // Language switcher buttons
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const selected = btn.getAttribute('data-lang');
      if (typeof SplitSyncI18n !== 'undefined') {
        await SplitSyncI18n.setLanguage(selected);
        updateSessionIndicator(lastSessionActive);
      }
    });
  });

  // Load saved URLs from storage, falling back to config.json defaults
  const configDefaults = await SplitSyncConfig.loadConfig();
  const stored = await chrome.storage.sync.get({
    leftUrl: configDefaults.leftUrl || '',
    rightUrl: configDefaults.rightUrl || '',
    autoFillOnLoad: Boolean(configDefaults.autoFillOnLoad)
  });

  leftUrlInput.value = stored.leftUrl || configDefaults.leftUrl || '';
  rightUrlInput.value = stored.rightUrl || configDefaults.rightUrl || '';

  leftUrlInput.addEventListener('input', () => {
    chrome.storage.sync.set({ leftUrl: leftUrlInput.value.trim() });
  });

  rightUrlInput.addEventListener('input', () => {
    chrome.storage.sync.set({ rightUrl: rightUrlInput.value.trim() });
  });

  // Check active session
  async function checkSession() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_SPLIT_STATUS' });
      updateSessionIndicator(Boolean(response && response.active && response.mode === 'in_tab'));
    } catch {
      updateSessionIndicator(false);
    }
  }

  await checkSession();

  // Open In-Tab Split Screen (Single Browser Tab)
  openInTabBtn.addEventListener('click', async () => {
    const rawLeft = leftUrlInput.value;
    const rawRight = rightUrlInput.value;

    if (!rawLeft || !rawRight) {
      showStatus(tr('popupErrMissingUrls'), 'error');
      return;
    }

    const leftUrl = normalizeUrl(rawLeft);
    const rightUrl = normalizeUrl(rawRight);

    openInTabBtn.disabled = true;
    showStatus(tr('popupOpeningInTab'), 'info', 0);

    try {
      const result = await chrome.runtime.sendMessage({
        type: 'OPEN_INTAB_SPLIT',
        leftUrl,
        rightUrl
      });

      if (result && result.success) {
        updateSessionIndicator(true);
        showStatus(tr('popupOpenedInTab'), 'success');
      } else {
        showStatus(result?.error || tr('popupErrOpenInTab'), 'error');
      }
    } catch (err) {
      showStatus(tr('toastSyncError', { error: err.message }), 'error');
    } finally {
      openInTabBtn.disabled = false;
    }
  });
});
