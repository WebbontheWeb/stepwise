// The toolbar popup: whether Stepwise is connected, what this page can do, and buttons that do it
// (the page's content script runs them, the same as the button next to Save).

const $ = id => document.getElementById(id);
const ADO = /^https:\/\/(dev\.azure\.com|[^/]+\.visualstudio\.com)\//;

function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, attrs || {});
  e.append(...kids.filter(k => k != null));
  return e;
}

function status(s, folder) {
  const line = $('status');
  line.className = s === 'connected' ? 'ok' : 'warn';
  line.textContent = {
    connected: `Connected to Stepwise ✓${folder ? ` · ${folder}` : ''}`,
    'not-running': 'Stepwise isn’t open',
    'not-connected': 'Not connected to Stepwise',
    blocked: 'Can’t connect to Stepwise',
  }[s] || 'Can’t reach Stepwise';
}

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const onAdo = tab && ADO.test(tab.url || '');
  if (!onAdo) {
    const hello = await chrome.runtime.sendMessage({ type: 'native', msg: { v: 1, type: 'hello', version: chrome.runtime.getManifest().version, browser: '' } }).catch(() => null);
    status(hello?.ok ? 'connected' : hello?.error, hello?.folder);
    $('text').textContent = 'Stepwise works on Azure DevOps test cases.';
    return;
  }
  let page = null;
  try {
    page = await chrome.tabs.sendMessage(tab.id, { type: 'stepwise-page' });
  } catch {
    page = null;
  }
  if (!page) {
    $('status').textContent = '';
    $('title').textContent = 'Stepwise isn’t running on this tab yet.';
    $('text').textContent = 'Reload the tab to turn it on.';
    $('actions').append(el('button', { type: 'button', className: 'primary', textContent: 'Reload this tab', onclick: () => { chrome.tabs.reload(tab.id); window.close(); } }));
    return;
  }
  status(page.status, page.folder);
  if (!page.testCase) {
    $('text').textContent = 'Open a Test Case to use Stepwise.';
    return;
  }
  $('title').textContent = page.title || '';
  $('text').textContent = page.text || '';
  if (page.busy) {
    $('help').textContent = 'See the Stepwise button next to Save.';
    return;
  }
  for (const a of page.actions || []) {
    $('actions').append(el('button', {
      type: 'button', className: a.primary ? 'primary' : '', textContent: a.label, disabled: !!a.disabled,
      onclick: async () => { await chrome.tabs.sendMessage(tab.id, { type: 'stepwise-action', id: a.id }).catch(() => {}); window.close(); },
    }));
  }
})();
