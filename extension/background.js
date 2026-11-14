// Stepwise extension background worker.
// - On install or update, adds Stepwise to ADO tabs that are already open, so they don't need a
//   reload.
// - Marks the toolbar icon on tabs where Stepwise is running.

const ADO = ['https://dev.azure.com/*', 'https://*.visualstudio.com/*'];

chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ADO });
  for (const t of tabs) {
    chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['payload.js', 'content.js'] }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.type === 'stepwise-active' && sender.tab?.id != null) {
    chrome.action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: '#0d6e66' });
    chrome.action.setBadgeText({ tabId: sender.tab.id, text: 'on' });
  }
});
