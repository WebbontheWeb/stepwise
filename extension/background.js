// Stepwise extension background worker.
// - Passes messages from the page and the popup to the Stepwise app, through the browser's native
//   messaging (the browser starts Stepwise's helper, which hands the message to the running app;
//   see src-tauri/src/bridge.rs), and turns the browser's errors into plain reasons.
// - On install or update, adds Stepwise to ADO tabs that are already open.
// - Marks the toolbar icon on tabs where Stepwise is running.

const ADO = ['https://dev.azure.com/*', 'https://*.visualstudio.com/*'];
const HOST = 'io.github.webbontheweb.stepwise';

chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ADO });
  for (const t of tabs) {
    chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['payload.js', 'content.js'] }).catch(() => {});
  }
});

async function native(msg) {
  try {
    const reply = await chrome.runtime.sendNativeMessage(HOST, msg);
    return reply && typeof reply === 'object' ? reply : { ok: false, error: 'failed' };
  } catch (e) {
    const text = String(e?.message || e);
    // Stepwise never registered with this browser (Connect not clicked).
    if (/not found/i.test(text)) return { ok: false, error: 'not-connected' };
    // Registered, but this browser isn't allowed to use it (usually an organisation's policy).
    if (/forbidden/i.test(text)) return { ok: false, error: 'blocked' };
    return { ok: false, error: 'failed', detail: text };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg) return;
  if (msg.type === 'native' && msg.msg && typeof msg.msg === 'object') {
    native(msg.msg).then(reply);
    return true;
  }
  if (msg.type === 'stepwise-active' && sender.tab?.id != null) {
    chrome.action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: '#0d6e66' });
    chrome.action.setBadgeText({ tabId: sender.tab.id, text: 'on' });
  }
});
