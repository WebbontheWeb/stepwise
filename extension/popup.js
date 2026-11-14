// The toolbar popup: says whether Stepwise is running on this tab, and offers a reload if not.

const $ = id => document.getElementById(id);
const ADO = /^https:\/\/(dev\.azure\.com|[^/]+\.visualstudio\.com)\//;
const MOD = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+';

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const onAdo = tab && ADO.test(tab.url || '');
  if (!onAdo) {
    $('status').textContent = 'Open Azure DevOps to use Stepwise.';
    $('help').textContent = 'Stepwise works on test cases at dev.azure.com and visualstudio.com.';
    return;
  }
  let reply = null;
  try {
    reply = await chrome.tabs.sendMessage(tab.id, { type: 'stepwise-ping' });
  } catch {
    reply = null;
  }
  if (reply && reply.active) {
    $('status').textContent = 'Active on this page.';
    $('status').className = 'ok';
    $('help').textContent = reply.testCase
      ? `Press ${MOD}V here to fill or update this test case from Stepwise, or use the Stepwise button next to Save.`
      : 'Open a Test Case to use Stepwise.';
    return;
  }
  $('status').textContent = 'Stepwise isn’t running on this tab yet.';
  $('help').textContent = 'Reload the tab to turn it on.';
  $('reload').hidden = false;
  $('reload').addEventListener('click', () => { chrome.tabs.reload(tab.id); window.close(); });
})();
