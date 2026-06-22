// Background service worker for Regex Finder extension.
// Minimal: only handles sidePanel setup on install.
// No message routing — popup and side panel communicate directly with content script.

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
    .catch(() => {
      // Silently ignore — sidePanel API may not be available in all contexts
    });
});
