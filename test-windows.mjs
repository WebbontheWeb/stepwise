// Runs the extension's direct connection for real on Windows: the built app, its helper, and the
// extension in Edge and Chrome. CI only (see .github/workflows/ci.yml), because it registers this
// build with the browsers and makes a second Windows account to check that it's kept out.
//
//   node test-windows.mjs src-tauri\target\release\stepwise.exe
//
// The build must open its window's debugging port (9333), which ci.yml adds to its settings.

import assert from 'node:assert';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32' || !process.env.CI) {
  console.error('This test changes browser registrations and Windows accounts, so it only runs on Windows in CI.');
  process.exit(1);
}

const EXE = resolve(process.argv[2]);
const HOST = 'io.github.webbontheweb.stepwise';
const EXT_ID = 'liochappfbcomaolgaikonipjoihojej';
const ORIGIN = `chrome-extension://${EXT_ID}/`;
const EXTENSION = join(dirname(fileURLToPath(import.meta.url)), 'extension');
const SETTINGS = join(process.env.APPDATA, HOST);
const PIPE_FILE = join(SETTINGS, 'bridge.pipe');
const PORT = 9333;
const HELLO = { v: 1, type: 'hello', version: '0', browser: '' };
const BROWSERS = [
  { id: 'edge', key: 'Microsoft\\Edge', exe: 'Microsoft\\Edge\\Application\\msedge.exe' },
  { id: 'chrome', key: 'Google\\Chrome', exe: 'Google\\Chrome\\Application\\chrome.exe' },
];

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 60000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await sleep(300);
  }
  throw new Error(`Timed out waiting for ${what} (last: ${last?.message ?? JSON.stringify(last)})`);
}
const withTimeout = (p, what, ms = 40000) => {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`No answer from ${what}`)), ms); })])
    .finally(() => clearTimeout(t));
};

// ---------- the helper, started the way a browser starts it ----------

function frame(msg) {
  const body = Buffer.from(JSON.stringify(msg));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(body.length);
  return Buffer.concat([len, body]);
}
function helper(input, origin = ORIGIN) {
  const p = spawn(EXE, [origin, '--parent-window=0'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const out = [];
  p.stdout.on('data', d => out.push(d));
  p.stdin.on('error', () => {}); // a refused message can close the pipe before it's all written
  p.stdin.end(input);
  return withTimeout(new Promise((yes, no) => {
    p.on('error', no);
    p.on('close', code => {
      const b = Buffer.concat(out);
      if (b.length < 4 || b.readUInt32LE(0) !== b.length - 4) return no(new Error(`Bad frame from the helper: ${b.toString('hex')}`));
      yes({ code, reply: JSON.parse(b.subarray(4)) });
    });
  }), 'the helper').finally(() => p.kill());
}
const ask = async (msg, origin) => (await helper(frame(msg), origin)).reply;

// ---------- Stepwise itself, driven through its window ----------

const startApp = () => spawn(EXE, [], { stdio: 'ignore' });

async function inWindow(expression) {
  const page = await until('the Stepwise window', async () =>
    (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  try {
    await withTimeout(new Promise((yes, no) => { ws.onopen = yes; ws.onerror = no; }), 'the Stepwise window');
    const got = new Promise(yes => { ws.onmessage = e => yes(JSON.parse(e.data)); });
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    const { result } = await withTimeout(got, 'the Stepwise window');
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  } finally {
    ws.close();
  }
}
const invoke = cmd => inWindow(`window.__TAURI__.core.invoke(${JSON.stringify(cmd)})`);
const running = () => until('Stepwise to answer', async () => (await ask(HELLO)).ok);
async function quitApp() {
  await invoke('quit').catch(() => {}); // the window can go before it answers
  await until('Stepwise to remove bridge.pipe', () => !existsSync(PIPE_FILE));
}

// ---------- a browser with the extension loaded ----------

async function openBrowser(exe) {
  const profile = mkdtempSync(join(tmpdir(), 'stepwise-browser-'));
  const p = spawn(exe, [`--user-data-dir=${profile}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
    '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const waiting = new Map();
  let next = 0;
  let buf = Buffer.alloc(0);
  p.stdio[3].on('error', () => {});
  p.stdio[4].on('error', () => {});
  p.stdio[4].on('data', d => {
    buf = Buffer.concat([buf, d]);
    for (let i; (i = buf.indexOf(0)) >= 0; buf = buf.subarray(i + 1)) {
      const m = JSON.parse(buf.subarray(0, i));
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
    }
  });
  const send = async (method, params = {}, sessionId) => {
    const id = ++next;
    const got = new Promise(yes => waiting.set(id, yes));
    p.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    const m = await withTimeout(got, `${method} in the browser`);
    if (m.error) throw new Error(`${method}: ${m.error.message}`);
    return m.result;
  };
  const { id } = await send('Extensions.loadUnpacked', { path: EXTENSION });
  assert.strictEqual(id, EXT_ID, 'the extension has its fixed ID');
  return {
    /** Opens the extension's popup page in a tab; returns a way to run code in it. */
    async popup() {
      const { targetId } = await send('Target.createTarget', { url: `${ORIGIN}popup.html` });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const run = async expression => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
        if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
        return r.result.value;
      };
      await until('the popup page', () => run(`document.readyState === 'complete' && !!globalThis.chrome?.runtime?.id`));
      return run;
    },
    async close() {
      const gone = new Promise(yes => p.on('exit', yes));
      await send('Browser.close').catch(() => {});
      await withTimeout(gone, 'the browser closing').catch(() => p.kill());
    },
  };
}
async function popupStatus(browser) {
  const run = await browser.popup();
  return until('the popup status', () => run(`document.getElementById('status')?.textContent`));
}

function registered(key) {
  try {
    const out = execFileSync('reg', ['query', `HKCU\\Software\\${key}\\NativeMessagingHosts\\${HOST}`, '/ve'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return out.match(/REG_SZ\s+(.+?)\r?\n/)[1];
  } catch {
    return null;
  }
}

// ---------- another Windows account ----------

// Signs in as a new ordinary user and, as them, tries to read bridge.pipe and to open the pipe.
function asAnotherUser(pipeName) {
  const user = 'stepwise-other';
  const script = `
$ErrorActionPreference = 'Stop'
$pw = ConvertTo-SecureString $env:SW_PW -AsPlainText -Force
New-LocalUser -Name $env:SW_USER -Password $pw | Out-Null
try {
  Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $env:SW_USER
  Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.Principal;
using Microsoft.Win32.SafeHandles;
public static class Other {
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool LogonUserW(string user, string domain, string pw, int type, int provider, out SafeAccessTokenHandle token);
  static string Try(Action a) { try { a(); return "allowed"; } catch (Exception e) { return e.GetType().Name; } }
  public static string Run(string user, string pw, string file, string pipe) {
    SafeAccessTokenHandle token;
    if (!LogonUserW(user, ".", pw, 2, 0, out token)) throw new System.ComponentModel.Win32Exception();
    return WindowsIdentity.RunImpersonated(token, () =>
      WindowsIdentity.GetCurrent().Name.Split('\\\\')[1] + " " + Try(() => File.ReadAllText(file)) + " " +
      Try(() => { using (var p = new NamedPipeClientStream(".", pipe, PipeDirection.InOut)) p.Connect(3000); }));
  }
}
'@
  [Other]::Run($env:SW_USER, $env:SW_PW, $env:SW_FILE, $env:SW_PIPE)
} finally {
  Remove-LocalUser -Name $env:SW_USER
}`;
  const out = execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    env: { ...process.env, SW_USER: user, SW_PW: `Sw1!${randomBytes(12).toString('hex')}`, SW_FILE: PIPE_FILE, SW_PIPE: pipeName },
  });
  return out.trim().split(' ');
}

// ---------- the test ----------

const programs = ['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'].map(v => process.env[v]).filter(Boolean);
for (const b of BROWSERS) {
  b.path = programs.map(r => join(r, b.exe)).find(existsSync);
  assert.ok(b.path, `${b.id} is installed`);
}

assert.deepStrictEqual(await ask(HELLO), { ok: false, error: 'not-running' });
console.log('helper says when Stepwise is closed ok');

startApp();
await running();
const name = readFileSync(PIPE_FILE, 'utf8');
assert.match(name, /^\\\\\.\\pipe\\stepwise-[0-9a-f]{32}$/);
assert.strictEqual(await invoke('bridge_owner'), true);
const hello = await ask(HELLO);
assert.strictEqual(hello.app_version, JSON.parse(readFileSync(join(EXTENSION, '..', 'package.json'))).version);
console.log('helper reaches Stepwise over the pipe ok');

assert.deepStrictEqual(await helper(frame(HELLO), 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/'), { code: 1, reply: { ok: false, error: 'forbidden' } });
const big = Buffer.alloc(4);
big.writeUInt32LE((1 << 20) + 1);
assert.strictEqual((await helper(big)).reply.error, 'bad-request');
assert.strictEqual((await ask({ v: 1, type: 'take-ticket', ticket: '0123456789abcdef' })).error, 'unknown-ticket');
assert.strictEqual((await ask({ v: 2, type: 'hello' })).error, 'bad-version');
const many = await Promise.all(Array.from({ length: 8 }, () => ask(HELLO)));
assert.ok(many.every(r => r.ok), JSON.stringify(many));
console.log('refusals and several messages at once ok');

assert.deepStrictEqual(asAnotherUser(name.replace('\\\\.\\pipe\\', '')), ['stepwise-other', 'UnauthorizedAccessException', 'UnauthorizedAccessException']);
assert.ok((await ask(HELLO)).ok);
console.log('another account is kept out ok');

const conns = await invoke('connect_browsers');
for (const b of BROWSERS) {
  const c = conns.find(x => x.id === b.id);
  assert.ok(c.installed && c.connected && !c.stale, JSON.stringify(c));
  const file = registered(b.key);
  assert.strictEqual(file, join(SETTINGS, 'browsers', `${b.id}.json`));
  assert.deepStrictEqual(JSON.parse(readFileSync(file, 'utf8')).allowed_origins, [ORIGIN]);
}
console.log('Connect registers Edge and Chrome ok');

for (const b of BROWSERS) {
  const browser = await openBrowser(b.path);
  try {
    assert.match(await popupStatus(browser), /^Connected to Stepwise ✓/);
    await quitApp();
    assert.strictEqual(await popupStatus(browser), 'Stepwise isn’t open');
    // "Open Stepwise", from the browser: Stepwise has to start, and outlive the browser.
    const run = await browser.popup();
    assert.deepStrictEqual(await run(`chrome.runtime.sendNativeMessage('${HOST}', { v: 1, type: 'open-app' })`), { ok: true });
    await running();
    assert.match(await popupStatus(browser), /^Connected to Stepwise ✓/);
  } finally {
    await browser.close();
  }
  await sleep(2000);
  assert.ok((await ask(HELLO)).ok, 'Stepwise stays open after the browser closes');
  console.log(`extension in ${b.id} ok`);
}

await invoke('disconnect_browsers');
for (const b of BROWSERS) {
  assert.strictEqual(registered(b.key), null);
  assert.ok(!existsSync(join(SETTINGS, 'browsers', `${b.id}.json`)));
  const browser = await openBrowser(b.path);
  try {
    assert.strictEqual(await popupStatus(browser), 'Not connected to Stepwise');
  } finally {
    await browser.close();
  }
}
console.log('Disconnect undoes it ok');

await quitApp();
process.exit(0);
