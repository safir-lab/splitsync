// background.js - Service Worker for SplitSync Extension

// Helper to check if a tab is still alive
async function isTabAlive(tabId) {
  if (!tabId) return false;
  try {
    const tab = await chrome.tabs.get(tabId);
    return Boolean(tab);
  } catch {
    return false;
  }
}

// Open In-Tab Split Screen (Single tab with two split panes)
async function handleOpenInTabSplit({ leftUrl, rightUrl }) {
  try {
    const splitViewUrl = chrome.runtime.getURL(
      `splitview/splitview.html?left=${encodeURIComponent(leftUrl)}&right=${encodeURIComponent(rightUrl)}`
    );

    const newTab = await chrome.tabs.create({
      url: splitViewUrl,
      active: true
    });

    await chrome.storage.session.set({
      inTabSession: {
        active: true,
        tabId: newTab.id,
        leftUrl,
        rightUrl
      }
    });

    return { success: true, tabId: newTab.id };
  } catch (err) {
    console.error('[SplitSync] Failed to open in-tab split view:', err);
    return { success: false, error: err.message };
  }
}

// Central Message Dispatcher
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'OPEN_INTAB_SPLIT') {
    (async () => {
      const res = await handleOpenInTabSplit(message);
      sendResponse(res);
    })();
    return true;
  }

  if (message.type === 'GET_SPLIT_STATUS') {
    (async () => {
      const { inTabSession } = await chrome.storage.session.get('inTabSession');

      let inTabActive = false;
      if (inTabSession && inTabSession.active) {
        inTabActive = await isTabAlive(inTabSession.tabId);
      }

      sendResponse({
        active: inTabActive,
        mode: inTabActive ? 'in_tab' : 'none',
        inTabSession
      });
    })();
    return true;
  }
});
