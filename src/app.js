/* Stepwise app: rendering, editing, folder storage. Format logic lives in core.js. */
(function () {
  'use strict';
  const S = window.Stepwise;
  const $ = sel => document.querySelector(sel);

  // ---------- small helpers ----------

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }

  const ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    block: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    repeat: '<path d="M17 3l3 3-3 3"/><path d="M4 11V9a3 3 0 0 1 3-3h13"/><path d="M7 21l-3-3 3-3"/><path d="M20 13v2a3 3 0 0 1-3 3H4"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    sparkle: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    x: '<path d="M7 7l10 10M17 7 7 17"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    chevdown: '<path d="m7 10 5 5 5-5"/>',
    chevleft: '<path d="m15 6-6 6 6 6"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h1M10.5 10h1M14.5 10h1M17 10h.5M7 14h10"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15"/>',
    sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>',
    focus: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    checks: '<path d="M4 6.5l1.5 1.5L8 5.5M4 12.5 5.5 14 8 11.5M4 18.5 5.5 20 8 17.5M11 7h9M11 13h9M11 19h9"/>',
    export: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
    collapse: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15M8 10l2 2-2 2"/>',
    send: '<path d="M20.5 3.5 10 14"/><path d="m20.5 3.5-6.5 17-4-6.5-6.5-4z"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    play: '<path d="M7.5 5v14l11-7z"/>',
    alert: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4M12 16.8v.2"/>',
    grip: '<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>',
  };
  function icon(name) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', name === 'grip' ? 'icon fill' : 'icon');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICONS[name];
    return s;
  }
  function logo() {
    const s = icon('x');
    s.setAttribute('class', 'logo');
    s.innerHTML = '<rect width="24" height="24" rx="6" fill="var(--accent)"/><path d="M5 17h4.5v-4.5H14V8h5" fill="none" stroke="var(--accent-ink)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
    return s;
  }
  const iconBtn = (name, label, onclick, cls = '') => h('button', { type: 'button', class: `icon-btn ${cls}`, title: label, 'aria-label': label, onclick }, icon(name));

  // A test case's state as a small shape: half full while it's being designed, ticked when it's
  // ready, struck through when it's closed.
  const STATE_ICONS = {
    Design: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.6a3.4 3.4 0 0 1 0 6.8z" fill="currentColor"/>',
    Ready: '<circle cx="8" cy="8" r="6.8" fill="currentColor"/><path d="m5 8.2 2.1 2.1L11 6.2" fill="none" stroke="var(--state-mark)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    Closed: '<circle cx="8" cy="8" r="6.8" fill="currentColor"/><path d="M5.2 8h5.6" stroke="var(--state-mark)" stroke-width="1.7" stroke-linecap="round"/>',
  };
  // How a test run went, for a whole run or one of its steps. Shapes as well as colours.
  const RESULT_ICONS = {
    passed: STATE_ICONS.Ready,
    failed: '<circle cx="8" cy="8" r="6.8" fill="currentColor"/><path d="m5.6 5.6 4.8 4.8M10.4 5.6l-4.8 4.8" stroke="var(--state-mark)" stroke-width="1.7" stroke-linecap="round"/>',
    blocked: '<path d="M5.2 1.2h5.6l4 4v5.6l-4 4H5.2l-4-4V5.2z" fill="currentColor"/><path d="M8 4.6v4M8 11.2v.1" stroke="var(--state-mark)" stroke-width="1.8" stroke-linecap="round"/>',
    skipped: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m5.6 5.4 2.6 2.6-2.6 2.6M8.4 5.4 11 8l-2.6 2.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
    none: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.2 2.5"/>',
  };
  const RESULT_NAMES = { passed: 'Passed', failed: 'Failed', blocked: 'Blocked', skipped: 'Skipped' };

  // `name` can come from a file, so it can be any text: only ever show it as text.
  function shapeIcon(markup, name, cls) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 16 16');
    s.setAttribute('class', cls);
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', name);
    s.innerHTML = markup;
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = name;
    s.prepend(title);
    return s;
  }
  function stateIcon(name) {
    const known = Object.hasOwn(STATE_ICONS, name) ? name : 'Design';
    return shapeIcon(STATE_ICONS[known], name, `state-ic ${known.toLowerCase()}`);
  }
  // `beside` a word that says the same thing, it's only decoration.
  function resultIcon(result, beside) {
    const known = Object.hasOwn(RESULT_NAMES, result) ? result : 'none';
    const s = shapeIcon(RESULT_ICONS[known], RESULT_NAMES[known] || 'Not run', `result-ic ${known}`);
    if (beside) {
      s.querySelector('title').remove();
      for (const a of ['role', 'aria-label']) s.removeAttribute(a);
      s.setAttribute('aria-hidden', 'true');
    }
    return s;
  }

  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };

  // The Rust side of the app (src-tauri) reads and writes files and keeps the folder list.
  const invoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);
  const listen = (event, fn) => window.__TAURI__.event.listen(event, e => fn(e.payload));

  const firstLine = t => String(t || '').split('\n')[0];
  const clip = (t, n = 48) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const baseName = p => String(p || '').split(/[\\/]/).filter(Boolean).pop() || String(p || '');
  const isMac = /Mac/i.test(navigator.platform);
  const MOD = isMac ? '⌘' : 'Ctrl+';
  const ALT = isMac ? '⌥' : 'Alt+';
  const PASTE = isMac ? '⌘V' : 'Ctrl+V';

  // ---------- state ----------

  const state = {
    project: S.createProject(),
    mode: 'demo',
    root: null,
    folders: [],
    current: null,
    sel: null,
    tab: LS.get('sw.tab', 'details'),
    expanded: new Set(),
    picked: new Set(),
    anchor: null,
    exportOpts: Object.assign({ blocks: 'inline', repeats: 'text', titleRow: 'own' }, LS.get('sw.export', {})),
    search: '',
    collapsed: new Set(LS.get('sw.collapsed', [])),
    dirty: new Set(),
    deleted: new Set(),
    saveTimer: null,
    saveState: 'saved',
    drag: null,
    copyPos: {},
    review: new Map(), // path -> { before, after }: changes made outside the app, not reviewed yet
    disk: {}, // path -> text, as Stepwise last read or wrote it
    away: new Map(), // folder -> its disk texts when you switched away from it
    conflicts: new Map(), // path -> your unsaved version, when the file changed on disk meanwhile
    copyFlash: null,
    // Stepwise's own settings (the app's config folder, not the test case folder). save_settings
    // writes the whole object, so it's only ever saved whole, through saveSettings.
    // send_with: 'extension' (the direct connection, or copy and paste where there's none),
    // 'clipboard' (the extension with copy and paste), 'cells' (copy mode) or null (ask).
    settings: { assistant: null, browser: null, send_with: null, extension_seen: false, auto_fill: true },
    browsers: null, // [{ id, name, extension }] installed here, once asked for
    extCheck: null, // { browser, version } from "Check the extension" with copy and paste, this session
    waiting: new Map(), // case id -> { until, timer }: sent with copy and paste, waiting for its ADO ID
    conn: null, // [{ id, name, installed, connected, stale, available }]: Chrome and Edge, once asked for
    hellos: LS.get('sw.hellos', {}), // browser name -> { version, at }: the extension's last hello from there
    tickets: S.createTicketBook(), // one-time tickets on the addresses Stepwise opens
    sends: new Map(), // case id -> where a direct Send to ADO has got to (see startSend)
    runs: [], // finished test runs in this folder, newest first
    running: LS.get('sw.running', {}), // folder -> case id -> a run you haven't saved yet
    held: LS.get('sw.held', {}), // folder -> [{ ado_id, file, title }]: IDs saved for a folder that isn't open
  };
  const P = () => state.project;

  function currentItem() {
    const s = state.sel;
    if (!s) return null;
    if (s.kind === 'case') return P().cases[s.id] || null;
    if (s.kind === 'block') return P().blocks[s.id] || null;
    return null;
  }

  // Whether what was open before can be shown again. (Outside changes never is: they may be gone.)
  function canOpen(sel) {
    if (!sel) return false;
    if (sel.kind === 'coverage') return true;
    if (sel.kind === 'run') return !!runOf(sel.id);
    if (sel.kind === 'result') return state.runs.some(r => r.path === sel.path);
    return !!currentItem();
  }

  function sortedCases() {
    return Object.values(P().cases).sort((a, b) => (a.suite || '~').localeCompare(b.suite || '~') || a.title.localeCompare(b.title));
  }
  function sortedBlocks() {
    return Object.values(P().blocks).sort((a, b) => a.title.localeCompare(b.title));
  }
  function lintOf(item) {
    return item.kind === 'case' ? S.lintCase(P(), item) : S.lintBlock(P(), item);
  }
  // Only http(s) URLs become links, so a shared stepwise.json can't smuggle in javascript: links.
  function safeBaseUrl(text) {
    try {
      const u = new URL(String(text || '').trim());
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href.replace(/\/+$/, '') : null;
    } catch (e) {
      return null;
    }
  }
  function adoUrl(id) {
    const base = safeBaseUrl(P().settings.adoBaseUrl);
    return base ? `${base}/_workitems/edit/${encodeURIComponent(id)}` : null;
  }

  // ---------- Stepwise's settings and the browser ADO opens in ----------

  function saveSettings(patch) {
    Object.assign(state.settings, patch);
    return invoke('save_settings', { settings: { ...state.settings } }).catch(e => console.error(e));
  }
  function markExtensionSeen() {
    if (!state.settings.extension_seen) saveSettings({ extension_seen: true });
  }

  // Names for browsers that may no longer be installed (ids from src-tauri/src/browsers.rs).
  const BROWSER_NAMES = {
    edge: 'Microsoft Edge', chrome: 'Google Chrome', arc: 'Arc', brave: 'Brave', vivaldi: 'Vivaldi',
    opera: 'Opera', chromium: 'Chromium', safari: 'Safari', firefox: 'Firefox',
  };
  const browserName = id => (id ? state.browsers?.find(b => b.id === id)?.name || BROWSER_NAMES[id] || id : 'Default browser');
  async function loadBrowsers() {
    if (!state.browsers) state.browsers = await invoke('list_browsers').catch(() => []);
    return state.browsers;
  }

  // ---------- the direct connection with the browser extension ----------
  // Connect tells Chrome and Edge that the Stepwise extension may start Stepwise's helper, which
  // passes each message to this window as a "bridge-request" (answered in answerBridge). When you
  // choose it, or the connection isn't available, the extension works with copy and paste instead.

  const DIRECT_IDS = ['edge', 'chrome'];
  async function loadConnection() {
    const list = await invoke('connection_status').catch(() => []);
    state.conn = Array.isArray(list) ? list : [];
    return state.conn;
  }
  const directAvailable = () => !!state.conn && state.conn.some(b => b.available !== false);
  const connectedBrowsers = () => (directAvailable() ? state.conn.filter(b => b.connected && b.available !== false) : []);
  // Send to ADO and Get from ADO go over the connection unless you chose copy and paste.
  const directActive = () => state.settings.send_with !== 'clipboard' && connectedBrowsers().length > 0;
  // Whether ADO links open in a browser the extension can reach: the one chosen for ADO, or with the
  // default browser, any connected one (Stepwise can't tell which the default is).
  function browserConnected(id) {
    if (!id) return connectedBrowsers().length > 0;
    return connectedBrowsers().some(b => b.id === id);
  }
  const shortName = n => String(n || '').replace(/^(Microsoft|Google) /, '');
  // "Edge" in "Opening in Edge…": the browser chosen for ADO, or the only connected one.
  function sendBrowser() {
    if (state.settings.browser) return shortName(browserName(state.settings.browser));
    const on = connectedBrowsers();
    return on.length === 1 ? shortName(on[0].name || BROWSER_NAMES[on[0].id]) : 'your browser';
  }
  const helloFor = b => state.hellos[b.name] || state.hellos[BROWSER_NAMES[b.id]] || null;
  function ago(t) {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${plural(m, 'minute')} ago`;
    const hrs = Math.round(m / 60);
    if (hrs < 24) return `${plural(hrs, 'hour')} ago`;
    const days = Math.round(hrs / 24);
    return days === 1 ? 'yesterday' : `${days} days ago`;
  }
  // One browser's line in the connection box and the browser menu.
  function connState(b) {
    if (!b.installed) return { key: 'off', text: 'Not installed' };
    if (!b.connected) return { key: 'off', text: 'Not connected' };
    if (b.stale) return { key: 'warn', text: 'Needs connecting again' };
    const hi = helloFor(b);
    if (!hi) return { key: 'ready', text: 'Ready — waiting for the extension' };
    return { key: 'ok', text: `Connected ✓${hi.version ? ` extension ${hi.version}` : ''}, ${ago(hi.at)}` };
  }
  // The connection in a few words, for Settings and the top of the connection box.
  function connSummary() {
    if (!directAvailable()) return { ok: !!state.extCheck, text: 'Not connected' };
    if (state.settings.send_with === 'clipboard') return { ok: false, text: 'Using copy and paste with the extension' };
    const on = connectedBrowsers();
    if (!on.length) return { ok: false, text: 'Not connected' };
    const heard = on.filter(helloFor);
    return heard.length ? { ok: true, text: `Connected ✓ ${heard.map(b => b.name).join(', ')}` } : { ok: false, text: 'Ready — waiting for the extension' };
  }

  // The app's version, for the extension's hello. The window can't read it (no app permission), so
  // this follows package.json.
  let appVersion = '0.2.0';
  invoke('app_version').then(v => { if (v) appVersion = v; }, () => {});

  const front = () => invoke('bring_to_front').catch(() => {});
  // A question from the extension waits for any dialog that's open to close first.
  async function whenNoDialog() { while ($('#dialog').open) await sleep(300); }
  const folderKey = () => (state.mode === 'folder' ? state.root : null);
  const folderName = () => (state.mode === 'demo' ? 'the demo' : folderLabel(state.current) || baseName(state.root));

  // The case as the extension gets it: what Send to ADO sends (the same as the clipboard payload).
  function caseForExtension(c) {
    const rows = S.flatten(P(), c, state.exportOpts);
    const desc = copySequence(c, rows).find(x => x.key === 'desc')?.text || '';
    return S.extensionCase(c.title, rows, desc, { file: c.id, ado_id: String(c.ado_id || '').trim() });
  }

  async function onBridgeRequest(payload) {
    const rid = payload && payload.rid;
    if (rid == null) return;
    let reply;
    try {
      reply = await answerBridge(payload.msg);
    } catch (e) {
      console.error(e);
      reply = { ok: false, error: 'failed' };
    }
    invoke('bridge_reply', { rid, reply }).catch(e => console.error(e));
  }

  // Everything from the extension is untrusted: S.checkBridgeMessage checks its shape (the same
  // rules as for a paste), and Stepwise only ever hands over the case you sent or have open.
  function answerBridge(raw) {
    const m = S.checkBridgeMessage(raw);
    if (m.error) return { ok: false, error: m.error, ...(m.error === 'bad-version' ? { app_version: appVersion } : {}) };
    const cur = openCase();
    switch (m.type) {
      case 'hello': {
        if (m.browser) {
          state.hellos[m.browser] = { version: m.version, at: Date.now() };
          LS.set('sw.hellos', state.hellos);
        }
        markExtensionSeen();
        connectionChanged();
        return {
          ok: true, app_version: appVersion, folder: folderName(),
          case: cur ? { title: cur.title, file: cur.id, ado_id: String(cur.ado_id || '').trim(), steps: S.flatten(P(), cur, state.exportOpts).length } : null,
        };
      }
      case 'open-case':
        return cur ? { ok: true, case: caseForExtension(cur) } : { ok: false, error: 'no-case' };
      case 'status': {
        const o = Object.values(P().cases).find(x => String(x.ado_id || '').trim() === m.ado_id);
        return { ok: true, linked: !!o, title: o ? o.title : '' };
      }
      case 'take-ticket': {
        const r = state.tickets.take(m.ticket);
        if (r.error) return { ok: false, error: r.error };
        const t = r.ticket;
        clearTimeout(t.timer);
        markExtensionSeen();
        if (t.mode === 'check') { checkPassed(m.browser); return { ok: true, mode: 'check' }; }
        if (t.mode === 'get') {
          const b = shortName(m.browser) || sendBrowser();
          t.timer = setTimeout(() => {
            if (!t.got) toast(`ADO #${t.ado_id} opened in ${b}, but Stepwise didn’t get a Test Case from it.`, null, 10000);
          }, 30000);
          return { ok: true, mode: 'get', ado_id: t.ado_id };
        }
        const c = t.folder === folderKey() ? P().cases[t.file] : null;
        if (!c) return { ok: false, error: 'no-case' };
        const auto = t.mode === 'new' && state.settings.auto_fill !== false;
        pageTook(c, t, auto, m.browser);
        return { ok: true, mode: t.mode, case: caseForExtension(c), auto };
      }
      case 'saved': {
        const t = m.ticket ? state.tickets.get(m.ticket) : null;
        const sent = t && (t.mode === 'new' || t.mode === 'update');
        // The ticket names the case that was sent, even if the page says otherwise.
        const r = { ado_id: m.ado_id, file: sent ? t.file : m.file, title: m.title };
        // Without the ticket (a click on Fill, or an ID held while Stepwise was closed), the file
        // name alone isn't enough: another folder can have a case with the same name.
        const named = !sent && P().cases[r.file];
        const norm = x => String(x || '').trim().replace(/\s+/g, ' ').toLowerCase();
        if (named && norm(named.title) !== norm(r.title)) r.file = '';
        if (sent && t.folder !== folderKey()) { hold(t.folder, r); return { ok: true, result: 'held' }; }
        return { ok: true, result: linkSaved(r, { direct: true }) };
      }
      case 'ado-case': {
        const t = m.ticket ? state.tickets.get(m.ticket) : null;
        const fetched = !!t && t.mode === 'get' && (!t.ado_id || t.ado_id === m.case.ado_id);
        if (fetched) { clearTimeout(t.timer); t.got = true; }
        return { ok: true, result: takeAdoCase(m.case, { fetched }) };
      }
    }
    return { ok: false, error: 'unknown-type' };
  }

  // A hello, Connect or Disconnect: the connection box and the Send menu show the new state.
  function connectionChanged() {
    setupView?.refresh();
    renderTop();
  }

  // ADO IDs saved for a case in another folder wait (here and in this computer's storage) until
  // that folder is open, then link like any other.
  const heldKey = folder => (folder == null ? '(demo)' : folder);
  function hold(folder, r) {
    const key = heldKey(folder);
    const list = (state.held[key] || []).filter(x => x.ado_id !== r.ado_id || x.file !== r.file);
    state.held[key] = [...list, { ado_id: r.ado_id, file: r.file, title: r.title || '' }].slice(-50);
    LS.set('sw.held', state.held);
    const entry = state.folders.find(f => f.path === folder);
    const where = folder == null ? 'the sample project' : `“${folderLabel(entry) || baseName(folder)}”`;
    toast(`ADO #${r.ado_id} is for “${r.title || r.file}” in ${where}. It’ll be linked when you open that folder.`,
      { label: 'Open it now', run: () => (folder == null ? switchToDemo() : openFolder(folder, { entry })) }, 12000);
  }
  function linkHeld() {
    const key = heldKey(folderKey());
    const list = state.held[key];
    if (!list || !list.length) return;
    delete state.held[key];
    LS.set('sw.held', state.held);
    for (const r of list) {
      const c = P().cases[r.file];
      if (c && String(c.ado_id || '').trim() === r.ado_id) continue;
      linkSaved(r, { direct: true });
    }
  }

  // ADO's own sites, and the host of this project's ADO address (Azure DevOps Server).
  function isAdoUrl(url) {
    let host;
    try { host = new URL(url).hostname.toLowerCase(); } catch (e) { return false; }
    if (host === 'dev.azure.com' || host.endsWith('.visualstudio.com')) return true;
    const base = safeBaseUrl(P().settings.adoBaseUrl);
    return !!base && new URL(base).hostname.toLowerCase() === host;
  }

  // Web links open outside the app: ADO links in the browser chosen for ADO, anything else in the
  // default browser. If the chosen browser has gone, the default is used and you're told once.
  // With `quiet`, the caller says so instead: the result is then the sentence to put first in its
  // own message ('' when there's nothing to tell), or null when the link couldn't be opened.
  const missingBrowserTold = new Set();
  async function openWeb(url, quiet) {
    const browser = isAdoUrl(url) ? state.settings.browser || null : null;
    try {
      const found = await invoke('open_url', { url, browser });
      let note = '';
      if (browser && found === false && !missingBrowserTold.has(browser)) {
        missingBrowserTold.add(browser);
        note = `Couldn’t find ${browserName(browser)}, so ADO opened in your default browser.`;
        if (!quiet) toast(note, null, 6000);
      }
      return quiet ? note : true;
    } catch (err) {
      toast(`Couldn’t open the link: ${err}`);
      return quiet ? null : false;
    }
  }

  // ---------- files ----------

  function loadFiles(files) {
    const p = S.createProject();
    for (const [path, text] of Object.entries(files)) {
      const m = path.match(/^(cases|blocks)\/([^/]+)\.md$/);
      if (m && m[1] === 'cases') p.cases[m[2]] = S.parseCase(m[2], text);
      else if (m) p.blocks[m[2]] = S.parseBlock(m[2], text);
      else if (path === 'stepwise.json') { try { Object.assign(p.settings, JSON.parse(text)); } catch (e) { /* keep defaults */ } }
    }
    S.resolveReferences(p);
    return p;
  }
  const pathOf = item => `${item.kind === 'case' ? 'cases' : 'blocks'}/${item.id}.md`;
  const serialize = item => (item.kind === 'case' ? S.writeCase(item, S.blockTitleFn(P())) : S.writeBlock(item));
  const settingsText = () => JSON.stringify(P().settings, null, 2) + '\n';

  function allFiles() {
    const out = { 'stepwise.json': settingsText() };
    for (const c of Object.values(P().cases)) out[pathOf(c)] = serialize(c);
    for (const b of Object.values(P().blocks)) out[pathOf(b)] = serialize(b);
    return out;
  }

  function fileFor(key) {
    if (key === 'settings') return ['stepwise.json', settingsText()];
    const [kind, id] = key.split(':');
    const item = kind === 'case' ? P().cases[id] : P().blocks[id];
    return item ? [pathOf(item), serialize(item)] : [null, null];
  }

  // Paths are relative to the open folder; the Rust side refuses anything outside it.
  // state.disk holds each data file's text as Stepwise last read or wrote it. Saves send it along
  // as the version the edit was based on, so a file changed on disk in the meantime is never
  // overwritten unseen (the save is refused with "changed-on-disk" instead).
  const CONFLICT = 'changed-on-disk';
  const diskText = path => (path in state.disk ? state.disk[path] : null);
  const isDataPath = path => path === 'stepwise.json' || /^(cases|blocks)\/[^/]+\.md$/.test(path);
  async function writeFile(path, text, base = diskText(path)) {
    await invoke('write_text', { path, text, base });
    if (isDataPath(path)) state.disk[path] = text;
  }
  async function removeFile(path, base = diskText(path)) {
    await invoke('remove_file', { path, base });
    delete state.disk[path];
  }
  const readText = path => invoke('read_text', { path });
  const keyOf = path => {
    if (path === 'stepwise.json') return 'settings';
    const m = path.match(/^(cases|blocks)\/(.+)\.md$/);
    return m ? `${m[1] === 'cases' ? 'case' : 'block'}:${m[2]}` : null;
  };
  // Ids already in use, ignoring case: on Windows and macOS disks "Login.md" and "login.md" are one file.
  const usedIds = map => new Set(Object.keys(map).map(k => k.toLowerCase()));

  // ---------- saving ----------

  function touch(...items) {
    for (const item of items) state.dirty.add(item === 'settings' ? 'settings' : `${item.kind}:${item.id}`);
    setSave('pending');
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(flush, 450);
    scheduleLive();
  }

  // One save at a time: an overlapping save would send an out-of-date base text and take its own
  // earlier write for an outside change.
  let saving = Promise.resolve();
  function flush() {
    saving = saving.then(flushNow, flushNow);
    return saving;
  }

  async function flushNow() {
    clearTimeout(state.saveTimer);
    const keys = [...state.dirty];
    const deleted = [...state.deleted];
    state.dirty.clear();
    state.deleted.clear();
    if (!keys.length && !deleted.length) return;
    setSave('saving');
    let failed = false;
    if (state.mode === 'folder') {
      for (const key of keys) {
        const [path, text] = fileFor(key);
        if (!path) continue;
        if (state.conflicts.has(path)) { state.conflicts.set(path, text); continue; }
        try {
          await writeFile(path, text);
          if (state.review.delete(path)) { saveReview(); renderSide(); }
        } catch (err) {
          if (err === CONFLICT) { startConflict(path, text); continue; }
          state.dirty.add(key);
          failed = true;
          console.error(err);
        }
      }
      for (const path of deleted) {
        if (state.conflicts.has(path)) { state.conflicts.set(path, null); continue; }
        try {
          await removeFile(path);
        } catch (err) {
          if (err === CONFLICT) { startConflict(path, null); continue; }
          state.deleted.add(path);
          failed = true;
          console.error(err);
        }
      }
    } else {
      LS.set('sw.demo', allFiles());
    }
    // Edits that couldn't be saved stay unsaved and are tried again shortly.
    if (failed) retryLater();
    setSave(failed ? 'error' : state.conflicts.size ? 'conflict' : state.dirty.size ? 'pending' : 'saved');
    const count = Object.keys(P().cases).length;
    if (state.mode === 'folder' && state.current && state.current.cases !== count) { state.current.cases = count; saveFolders(); }
  }

  // In narrow windows only a dot shows (with the text as its tooltip), unless something's wrong.
  // A conflict is a button: it's the way back to choosing a version after closing the question.
  function setSave(s) {
    state.saveState = s;
    const el = $('#save');
    if (!el) return;
    const text = {
      pending: 'Unsaved changes', saving: 'Saving…', saved: 'All changes saved',
      error: "Couldn't save. Trying again…", conflict: 'Changed on disk: choose a version',
    }[s];
    el.className = `save ${s}`;
    el.title = text;
    el.replaceChildren(h('span', { class: 'save-dot', 'aria-hidden': 'true' }),
      s === 'conflict' ? h('button', { class: 'link save-text', type: 'button', onclick: resolveConflicts }, text) : h('span', { class: 'save-text' }, text));
  }

  // ---------- conflicts ----------
  // A file changed on disk (by an AI assistant, a teammate or a sync service) while you had unsaved edits
  // to it. Nothing is dropped: you choose which version to keep. state.conflicts maps the path to
  // your version (null if you deleted it).

  let resolving = null;
  function startConflict(path, mine) {
    state.conflicts.set(path, mine);
    setSave('conflict');
    resolveConflicts();
  }

  function resolveConflicts() {
    resolving = resolving || (async () => {
      try {
        while (state.conflicts.size) {
          while ($('#dialog').open) await sleep(300);
          const [path, mine] = state.conflicts.entries().next().value;
          if (!(await resolveConflict(path, mine))) break; // dismissed: ask again from the save status
        }
      } finally {
        resolving = null;
        setSave(state.conflicts.size ? 'conflict' : state.dirty.size ? 'pending' : 'saved');
      }
    })();
    return resolving;
  }

  async function resolveConflict(path, mine) {
    let disk;
    try {
      disk = await readText(path);
    } catch (e) {
      toast(`Couldn't read ${path}: ${e}`);
      return false;
    }
    if (disk === mine) {
      state.conflicts.delete(path);
      if (disk == null) delete state.disk[path]; else state.disk[path] = disk;
      return true;
    }
    const key = keyOf(path);
    const [kind, id] = (key || '').split(':');
    const item = kind === 'case' ? P().cases[id] : kind === 'block' ? P().blocks[id] : null;
    const name = (item && item.title) || path;
    const choice = await ask({
      title: `“${name}” was changed outside Stepwise`,
      body: disk == null
        ? `${path} was deleted on disk (by an AI assistant, a teammate or a sync service) while you had unsaved edits to it.`
        : mine == null
          ? `You deleted ${path} here, but it was changed on disk (by an AI assistant, a teammate or a sync service) before that was saved.`
          : `${path} changed on disk (by an AI assistant, a teammate or a sync service) while you had unsaved edits to it. Which version do you want to keep?`,
      buttons: [
        { label: disk == null ? 'Leave it deleted' : mine == null ? 'Keep the file' : 'Use the version on disk', value: 'disk' },
        { label: mine == null ? 'Delete it' : 'Keep my version', value: 'mine', primary: true },
      ],
    });
    if (!choice) return false;
    if (choice === 'mine') {
      try {
        if (mine == null) await removeFile(path, disk);
        else await writeFile(path, mine, disk);
      } catch (e) {
        if (e === CONFLICT) return true; // changed yet again: the loop asks again with the newest version
        toast(`Couldn't save ${path}: ${e}`);
        return false;
      }
      if (state.review.delete(path)) saveReview();
      state.conflicts.delete(path);
      renderSide();
      return true;
    }
    // Take the version on disk.
    state.conflicts.delete(path);
    if (key) state.dirty.delete(key);
    if (disk == null) delete state.disk[path]; else state.disk[path] = disk;
    refreshAfterChanges([{ path, after: disk }]);
    return true;
  }

  // Before switching folders or quitting: save, settle any conflicts, and ask before dropping edits
  // that couldn't be saved. False means stay.
  async function settle(verb = 'switch') {
    await flush();
    if (state.conflicts.size) await resolveConflicts();
    if (state.conflicts.size) {
      toast('Choose which version to keep first.');
      return false;
    }
    if (!state.dirty.size && !state.deleted.size) return true;
    clearTimeout(state.saveTimer); // no retries while you decide
    const r = await ask({
      title: 'Some changes couldn’t be saved',
      body: `Stepwise couldn’t write them to the folder. If you ${verb} now, they’re lost.`,
      buttons: [{ label: `Don’t ${verb}` }, { label: `${verb[0].toUpperCase()}${verb.slice(1)} anyway`, value: 'go', primary: true }],
    });
    if (!r) retryLater();
    return !!r;
  }

  const retryLater = () => {
    clearTimeout(state.saveTimer);
    if (state.dirty.size || state.deleted.size) state.saveTimer = setTimeout(flush, 5000);
  };

  // Unsaved edits belong to the folder you're leaving: never write them into the next one.
  function dropUnsaved() {
    clearTimeout(state.saveTimer);
    state.dirty.clear();
    state.deleted.clear();
  }

  // ---------- opening folders ----------

  async function openFolder(path, opts = {}) {
    if (!path) {
      path = await invoke('pick_folder');
      if (!path) return;
    }
    const name = opts.entry ? folderLabel(opts.entry) : baseName(path);
    const failed = e => toast(`Couldn't open “${name}”: ${e}`, opts.entry && { label: 'Remove from list', run: () => forgetFolder(opts.entry) });
    let info;
    try {
      info = await invoke('folder_info', { path });
    } catch (e) {
      return failed(e);
    }
    // A folder counts as set up once it has stepwise.json or any cases or blocks, even if it's empty.
    // Folders from the list were set up before, so just add back whatever's missing.
    let choice = opts.entry ? 'empty' : null;
    if (!info.setUp && !choice) {
      choice = await ask({
        title: `Set up “${info.name}” for Stepwise?`,
        body: 'This adds cases/ and blocks/ folders, a stepwise.json settings file, and an AGENTS.md, CLAUDE.md and a few commands so AI assistants such as Claude and Codex can work on the test cases with you. Nothing already in the folder is changed.',
        buttons: [{ label: 'Cancel' }, { label: 'Add sample cases too', value: 'sample' }, { label: 'Set up', value: 'empty', primary: true }],
      });
      if (!choice) return;
    }
    if (!(await settle())) return;
    let opened;
    try {
      opened = await invoke('open_workspace', { path: info.path, setup: !info.setUp });
    } catch (e) {
      retryLater(); // still in the same folder, so keep trying to save its edits
      return failed(e);
    }
    dropUnsaved();
    // Remember how the folder you're leaving looked, to show what changes there meanwhile.
    if (state.mode === 'folder' && state.root !== opened.path) state.away.set(state.root, state.disk);
    state.mode = 'folder';
    state.root = opened.path;
    state.disk = { ...opened.files };
    try {
      if (choice === 'sample' && !info.setUp) {
        for (const [p, text] of Object.entries(window.StepwiseSample)) {
          if (p === 'stepwise.json') continue;
          await writeFile(p, text);
          opened.files[p] = text;
        }
      }
    } catch (e) {
      console.error(e);
      toast(`Couldn't add the sample cases: ${e}`);
    }
    state.project = loadFiles(opened.files);
    await loadRuns();
    state.picked.clear();
    state.review = await restoreReview(opened.path, opened.files);
    saveReview();
    LS.set('sw.mode', 'folder');
    await rememberFolder(opened.path);
    // Setting up a new folder (which says it adds these) counts as a yes.
    await offerAiFiles(state.current, !info.setUp && !opts.entry);
    // Come back to the case you were on in this folder.
    const last = state.current && state.current.sel;
    state.sel = last;
    if (!canOpen(last)) selectFirst();
    renderAll();
    $('#main').scrollTop = 0;
    setSave('saved');
    state.watchWarned = false;
    const problems = [];
    if (opened.skipped.length) problems.push(`Couldn't read ${plural(opened.skipped.length, 'file')} (${clip(opened.skipped.join(', '), 80)}), so ${opened.skipped.length === 1 ? 'it isn’t' : 'they aren’t'} shown.`);
    if (opened.watch_error) problems.push(watchProblem(opened.watch_error));
    if (problems.length) toast(problems.join(' '), null, 12000);
    else if (!opts.quiet) toast(`Opened ${folderLabel(state.current)}`);
    linkHeld();
  }

  function watchProblem(error) {
    state.watchWarned = true;
    return `Stepwise can't watch this folder for changes made outside it (${error}). It still won't overwrite them: saving checks the file first.`;
  }

  // ---------- remembered folders ----------
  // Kept by the Rust side as JSON in Stepwise's own settings folder, never in a file inside a
  // repository or a test case folder.

  const folderLabel = f => (f ? f.label || baseName(f.path) : '');
  function folderSub(f) {
    const bits = [];
    if (f.label && f.label !== baseName(f.path)) bits.push(baseName(f.path));
    bits.push(plural(f.cases || 0, 'case'));
    if (f.ado) bits.push(f.ado);
    return bits.join(' · ');
  }
  function adoLabel(url) {
    const base = safeBaseUrl(url);
    if (!base) return '';
    const u = new URL(base);
    const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    return u.hostname === 'dev.azure.com' ? parts.join(' / ') : [u.hostname, ...parts].join(' / ');
  }
  const saveFolders = () => invoke('save_folders', { folders: state.folders }).catch(e => console.error(e));

  async function rememberFolder(path) {
    let entry = state.folders.find(f => f.path === path);
    if (!entry) state.folders.push(entry = { path, label: '', sel: null });
    Object.assign(entry, { cases: Object.keys(P().cases).length, ado: adoLabel(P().settings.adoBaseUrl), opened: Date.now() });
    state.folders.sort((a, b) => b.opened - a.opened);
    state.folders = state.folders.slice(0, 15);
    state.current = entry;
    await saveFolders();
  }

  function forgetFolder(f) {
    state.folders = state.folders.filter(x => x !== f);
    // Its unreviewed changes (copies of case text) go too, and nothing more is remembered about it.
    state.away.delete(f.path);
    delete state.running[f.path];
    saveRunning();
    invoke('save_review', { folder: f.path, entries: {} }).catch(e => console.error(e));
    if (state.current === f) state.current = null;
    saveFolders();
    renderTop();
    if (menuOpen()) renderSwitcher();
  }

  async function renameFolder(f) {
    setMenu(false);
    const r = await ask({
      title: 'Rename in this list',
      body: 'Only changes the name Stepwise shows. The folder on disk keeps its name.',
      input: { value: folderLabel(f) },
      buttons: [{ label: 'Cancel' }, { label: 'Rename', value: 'ok', primary: true }],
    });
    if (!r) return;
    const text = r.text.trim();
    f.label = text && text !== baseName(f.path) ? text : '';
    saveFolders();
    renderTop();
  }

  function switchTo(f) {
    setMenu(false);
    if (state.mode === 'folder' && f === state.current) return;
    openFolder(f.path, { entry: f });
  }

  async function switchToDemo() {
    setMenu(false);
    if (state.mode === 'demo') return;
    if (!(await settle())) return;
    dropUnsaved();
    await invoke('close_workspace');
    state.away.set(state.root, state.disk);
    Object.assign(state, { mode: 'demo', root: null, current: null, disk: {}, review: new Map() });
    state.picked.clear();
    state.project = loadFiles(LS.get('sw.demo', null) || window.StepwiseSample);
    await loadRuns();
    LS.set('sw.mode', 'demo');
    selectFirst();
    renderAll();
    setSave('saved');
    linkHeld();
  }

  function renderSwitcher() {
    const menu = $('#switcher');
    const check = on => h('span', { class: 'mi-check' }, on ? icon('check') : null);
    const text = (name, sub) => h('span', { class: 'mi-text' }, h('span', { class: 'mi-name' }, name), sub ? h('span', { class: 'mi-sub' }, sub) : null);
    const rows = state.folders.map(f => {
      const current = state.mode === 'folder' && f === state.current;
      return h('div', { class: 'menu-row' },
        h('button', { class: 'menu-item', type: 'button', title: f.path, 'aria-current': current ? 'true' : null, onclick: () => switchTo(f) },
          check(current), text(folderLabel(f), folderSub(f))),
        iconBtn('pencil', `Rename ${folderLabel(f)}`, () => renameFolder(f)),
        iconBtn('x', `Remove ${folderLabel(f)} from this list`, () => forgetFolder(f)));
    });
    menu.replaceChildren(...[
      h('div', { class: 'menu-head' }, 'Your folders'),
      ...(rows.length ? rows : [h('p', { class: 'menu-note' }, 'Folders you open show up here, so you can switch between them.')]),
      h('div', { class: 'menu-sep' }),
      h('button', { class: 'menu-item', type: 'button', onclick() { setMenu(false); openFolder(); } },
        h('span', { class: 'mi-check' }, icon('plus')), text('Open another folder…')),
      h('button', { class: 'menu-item', type: 'button', 'aria-current': state.mode === 'demo' ? 'true' : null, onclick: switchToDemo },
        check(state.mode === 'demo'), text('Sample project', 'Demo data, kept inside Stepwise')),
      h('p', { class: 'menu-note foot' }, 'Stepwise keeps this list in its own settings, never in a file in your folders.'),
    ]);
  }

  // The folder menu is a popover. Older WebKit (Safari 16 and earlier, so macOS before Sonoma
  // without updates) has no popover API; there it's shown with a class instead.
  const hasPopover = typeof HTMLElement.prototype.showPopover === 'function';
  const menuOpen = () => (hasPopover ? $('#switcher').matches(':popover-open') : $('#switcher').classList.contains('open'));
  function setMenu(open) {
    const menu = $('#switcher');
    if (open === menuOpen()) return;
    if (hasPopover) return open ? menu.showPopover() : menu.hidePopover();
    if (open) renderSwitcher();
    menu.classList.toggle('open', open);
    if (open) {
      placeSwitcher();
      $('#switcher .menu-item[aria-current="true"], #switcher .menu-item')?.focus();
    }
  }

  function placeSwitcher() {
    const btn = $('#top .proj') || $('#side-head .proj');
    if (btn) placeMenu($('#switcher'), btn, { gap: 6 });
  }

  // Popover menus sit under the control that opened them, or above it when it doesn't fit below
  // (or under 200 px is left there) and there's more room above. Positioned by hand: WKWebView has
  // no CSS anchor positioning. fit(space) can shrink the menu to the room on that side.
  function placeMenu(menu, anchor, { gap = 4, fit, alignEnd } = {}) {
    const r = anchor.getBoundingClientRect();
    const below = innerHeight - r.bottom - gap - 8, above = r.top - gap - 8;
    const up = above > below && (below < 200 || menu.offsetHeight > below);
    if (fit) fit(up ? above : below);
    const height = menu.offsetHeight;
    menu.style.top = `${up ? Math.max(8, r.top - gap - height) : r.bottom + gap}px`;
    const left = alignEnd ? r.right - menu.offsetWidth : r.left;
    menu.style.left = `${Math.max(8, Math.min(left, innerWidth - menu.offsetWidth - 8))}px`;
  }

  // AGENTS.md, CLAUDE.md and the Claude commands tell AI assistants how test cases are written here
  // and hold the workflows the Work with AI prompts refer to. Stepwise adds them only with your OK,
  // asked once per folder, and never puts back ones you deleted. When a newer Stepwise changes
  // them, it offers the update once, and keeps any edits you made to AGENTS.md.
  const W = window.StepwiseWorkspace;

  async function aiFilesPlan() {
    const existing = {};
    for (const path of Object.keys(W.files)) existing[path] = await readText(path).catch(() => null);
    return W.plan(existing);
  }

  function aiFilesList(todo) {
    const what = { add: 'new', update: 'updated', append: 'adds the workflows at the end and keeps your text' };
    return h('ul', { class: 'file-list' }, todo.map(f => h('li', {}, h('code', {}, f.path), ` (${what[f.why]})`)));
  }

  async function offerAiFiles(entry, agreed) {
    if (!entry || entry.claudeFiles === false) return;
    // The version of the files this folder was last asked about: 0 if never.
    const since = entry.claudeFiles ? entry.filesVersion || 1 : 0;
    if (since >= W.VERSION) return;
    let todo = await aiFilesPlan();
    // An update only adds files that are new since then, never ones you deleted.
    if (since) todo = todo.filter(f => f.why !== 'add' || (W.since[f.path] || 1) > since);
    if (todo.length && !agreed) {
      const r = await ask(since ? {
        title: 'Update the AI instructions in this folder?',
        body: h('div', {},
          h('p', {}, 'This version of Stepwise has new instructions for AI assistants, including how to turn a recorded test session into cases, and works with Codex as well as Claude. It can update these files:'),
          aiFilesList(todo),
          h('p', { class: 'help' }, 'Nothing else in the folder changes. You can do this later in Settings.')),
        buttons: [{ label: 'Not now', value: 'no' }, { label: 'Update files', value: 'yes', primary: true }],
      } : {
        title: 'Help AI assistants work in this folder?',
        body: h('div', {},
          h('p', {}, 'Stepwise can add these files. They tell Claude, Codex and other assistants how test cases are written here, and hold the workflows Work with AI uses:'),
          aiFilesList(todo),
          h('p', { class: 'help' }, 'Nothing else in the folder changes. You can add them later in Settings.')),
        buttons: [{ label: 'Don’t add', value: 'no' }, { label: 'Add files', value: 'yes', primary: true }],
      });
      if (!r) return; // closed without answering: ask again next time
      agreed = r === 'yes';
    }
    if (!since) entry.claudeFiles = !todo.length || agreed;
    entry.filesVersion = W.VERSION;
    saveFolders();
    if (todo.length && agreed) await writeAiFiles(todo);
  }

  // Adds or updates every file that needs it, including ones deleted earlier: you asked for them.
  async function addAiFiles() {
    const n = await writeAiFiles(await aiFilesPlan());
    if (state.current) Object.assign(state.current, { claudeFiles: true, filesVersion: W.VERSION });
    saveFolders();
    return n;
  }

  async function writeAiFiles(todo) {
    let n = 0;
    try {
      for (const f of todo) { await writeFile(f.path, f.text); n++; }
    } catch (e) {
      console.error(e);
      toast(`Couldn't write the AI instruction files: ${e}`);
    }
    return n;
  }

  // ---------- changes made outside the app ----------
  // The Rust side watches cases/, blocks/ and stepwise.json and reports edits made by an AI assistant, a
  // teammate or git (never the app's own writes), with each file's text before and after. Each
  // changed file waits in "Outside changes" until you keep or undo it.

  function applyChanges(changes) {
    for (const { path, after } of changes) {
      const key = keyOf(path);
      if (!key) continue;
      if (key === 'settings') {
        let settings = {};
        try { settings = JSON.parse(after || '{}'); } catch (e) { /* keep defaults */ }
        P().settings = Object.assign(S.createProject().settings, settings);
        continue;
      }
      const [kind, id] = key.split(':');
      const map = kind === 'case' ? P().cases : P().blocks;
      if (after == null) delete map[id];
      else map[id] = kind === 'case' ? S.parseCase(id, after) : S.parseBlock(id, after);
    }
    S.resolveReferences(P());
  }

  function onExternalChanges({ root, changes }) {
    if (state.mode !== 'folder' || root !== state.root) return;
    const applied = [];
    for (const change of changes) {
      const { path, before, after } = change;
      const key = keyOf(path);
      // Already being settled, or you have unsaved edits to it: ask which version to keep.
      if (state.conflicts.has(path)) continue;
      if ((key && state.dirty.has(key)) || state.deleted.has(path)) {
        const mine = state.deleted.has(path) ? null : fileFor(key)[1];
        if (key) state.dirty.delete(key);
        state.deleted.delete(path);
        startConflict(path, mine);
        continue;
      }
      if (after == null) delete state.disk[path]; else state.disk[path] = after;
      // Keep the text from before the first change you haven't reviewed, so Undo goes all the way back.
      const first = state.review.has(path) ? state.review.get(path).before : before;
      if (first === after) state.review.delete(path);
      else state.review.set(path, { before: first, after });
      applied.push(change);
    }
    if (!applied.length) return;
    saveReview();
    changes = applied;
    refreshAfterChanges(changes);
    toast(`${plural(changes.length, 'file')} changed outside Stepwise`, state.review.size ? { label: 'Review', run: () => select({ kind: 'review' }) } : null);
  }

  function refreshAfterChanges(changes) {
    const cur = state.sel && `${state.sel.kind}:${state.sel.id}`;
    applyChanges(changes);
    if (!state.sel || ((state.sel.kind === 'case' || state.sel.kind === 'block') && !currentItem())) selectFirst();
    renderTop();
    renderSide();
    // Leave the editor alone (and the caret where it is) unless what it shows has changed.
    if (state.sel?.kind === 'review' || changes.some(c => keyOf(c.path) === cur || c.path.startsWith('blocks/')) || !currentItem()) rerenderMain();
    renderPanel();
  }

  const pendingFor = item => state.review.has(pathOf(item));

  // Unreviewed changes are kept per folder (in Stepwise's settings, not the folder), so they
  // survive switching folders and quitting.
  function saveReview() {
    if (state.mode !== 'folder' || !state.current) return; // a folder removed from the list keeps nothing
    invoke('save_review', { folder: state.root, entries: Object.fromEntries(state.review) }).catch(e => console.error(e));
  }

  async function restoreReview(root, files) {
    const review = new Map();
    const saved = await invoke('load_review', { folder: root }).catch(() => ({}));
    for (const [path, r] of Object.entries(saved)) {
      if (isDataPath(path) && r && typeof r === 'object') review.set(path, { before: r.before ?? null, after: r.after ?? null });
    }
    // Changes made while you were in another folder (an assistant may still be working there).
    const away = state.away.get(root);
    if (away) {
      for (const path of new Set([...Object.keys(away), ...Object.keys(files)])) {
        const was = path in away ? away[path] : null, now = path in files ? files[path] : null;
        if (was !== now && !review.has(path)) review.set(path, { before: was, after: now });
      }
      state.away.delete(root);
    }
    // Bring each change up to date with the file as it is now.
    for (const [path, r] of review) {
      r.after = path in files ? files[path] : null;
      if (r.after === r.before) review.delete(path);
    }
    return review;
  }

  function keepChange(path) {
    state.review.delete(path);
    saveReview();
    renderSide();
    rerenderMain();
  }

  // Puts the file back the way it was before the change: rewrites it, deletes a new file, or
  // restores a deleted one.
  async function undoChange(path) {
    const r = state.review.get(path);
    if (!r) return true;
    await flush();
    try {
      if (r.before == null) await removeFile(path);
      else await writeFile(path, r.before);
    } catch (e) {
      toast(e === 'changed-on-disk' ? `${path} changed again. Review the newest version first.` : `Couldn't undo ${path}: ${e}`);
      return false;
    }
    state.review.delete(path);
    saveReview();
    state.dirty.delete(keyOf(path));
    refreshAfterChanges([{ path, after: r.before }]);
    return true;
  }

  async function undoAll() {
    const paths = [...state.review.keys()];
    const r = await ask({
      title: `Undo ${plural(paths.length, 'change')}?`,
      body: 'Every file listed goes back to how it was before it was changed outside Stepwise. New files are deleted and deleted files come back.',
      buttons: [{ label: 'Cancel' }, { label: 'Undo all', value: 'ok', primary: true }],
    });
    if (!r) return;
    let undone = 0;
    for (const p of paths) if (await undoChange(p)) undone++;
    toast(`Undid ${plural(undone, 'change')}`);
  }

  function keepAll() {
    const n = state.review.size;
    state.review.clear();
    saveReview();
    renderSide();
    rerenderMain();
    toast(`Kept ${plural(n, 'change')}`);
  }

  function renderReview() {
    const entries = [...state.review.entries()].sort(([a], [b]) => a.localeCompare(b));
    if (!entries.length) {
      return h('div', { class: 'empty' },
        h('h1', {}, 'No changes to review'),
        h('p', {}, 'When an AI assistant, a teammate or git changes files in this folder, they show up here so you can keep or undo each change.'));
    }
    return h('div', { class: 'doc review' },
      h('div', { class: 'rv-top' },
        h('div', {},
          h('h1', {}, 'Outside changes'),
          h('p', { class: 'help' }, `${plural(entries.length, 'file')} changed outside Stepwise since you last looked. Keep each change, or undo it to put the file back. Editing a file in Stepwise keeps its change.`)),
        h('div', { class: 'acts' },
          h('button', { class: 'btn', type: 'button', onclick: undoAll }, 'Undo all'),
          h('button', { class: 'btn primary', type: 'button', onclick: keepAll }, icon('check'), 'Keep all'))),
      entries.map(([path, r]) => renderFileChange(path, r)));
  }

  function renderFileChange(path, { before, after }) {
    const key = keyOf(path);
    const [kind, id] = (key || '').split(':');
    const item = kind === 'case' ? P().cases[id] : kind === 'block' ? P().blocks[id] : null;
    const status = before == null ? ['new', 'New'] : after == null ? ['gone', 'Deleted'] : ['changed', 'Changed'];
    const lines = S.diffLines(before, after);
    const added = lines.filter(l => l.type === 'add').length, removed = lines.filter(l => l.type === 'del').length;
    return h('section', { class: 'rv-file', 'data-path': path },
      h('div', { class: 'rv-head' },
        h('span', { class: `rv-status ${status[0]}` }, status[1]),
        h('span', { class: 'rv-name' },
          item ? h('button', { class: 'link', type: 'button', onclick: () => select({ kind, id }) }, item.title || id) : null,
          h('span', { class: 'path' }, path)),
        h('span', { class: 'rv-count' }, h('span', { class: 'add' }, `+${added}`), ' ', h('span', { class: 'del' }, `−${removed}`)),
        h('div', { class: 'acts' },
          h('button', { class: 'btn small', type: 'button', onclick: () => undoChange(path) }, 'Undo'),
          h('button', { class: 'btn small', type: 'button', onclick: () => keepChange(path) }, icon('check'), 'Keep'))),
      renderDiff(lines));
  }

  // Changed lines with three lines of context; longer unchanged stretches fold into one row.
  function renderDiff(lines) {
    const near = lines.map(() => false);
    lines.forEach((l, i) => { if (l.type !== 'same') for (let j = Math.max(0, i - 3); j <= Math.min(lines.length - 1, i + 3); j++) near[j] = true; });
    const rows = [];
    for (let i = 0; i < lines.length;) {
      if (!near[i]) {
        let j = i;
        while (j < lines.length && !near[j]) j++;
        rows.push(h('div', { class: 'dl skip' }, h('span', { class: 'mk' }), `${plural(j - i, 'unchanged line')}`));
        i = j;
        continue;
      }
      const l = lines[i++];
      rows.push(h('div', { class: `dl ${l.type}` }, h('span', { class: 'mk', 'aria-label': l.type === 'add' ? 'Added' : l.type === 'del' ? 'Removed' : null }, l.type === 'add' ? '+' : l.type === 'del' ? '−' : ''), l.text || ' '));
    }
    return h('div', { class: 'diff' }, rows);
  }

  // ---------- selection ----------

  // `from` is the case you came from when you open one of its blocks, so the block page can offer
  // a way back. Any other navigation forgets it.
  function select(sel, from) {
    state.backTo = from || null;
    state.sel = sel;
    state.picked.clear();
    state.anchor = null;
    state.copyFlash = null;
    state.todoOk = null;
    setDrawer('side', false);
    LS.set('sw.sel', sel);
    if (state.mode === 'folder' && state.current) { state.current.sel = sel; saveFolders(); }
    renderTop(); // Send to ADO depends on the open case
    renderSide();
    renderMain();
    renderPanel();
    $('#main').scrollTop = 0;
  }
  // ---------- layout ----------
  // The sidebar and the details panel can each be hidden (remembered), and ⌘\ hides both for
  // writing. A hidden panel leaves a slim rail with its tabs; clicking one slides the panel out over
  // the editor. Narrower windows make them slide-out drawers whatever you chose: the sidebar at
  // 1000 px and below, the panel at 1240 px and below (with the rail down to 760 px).

  const WIDE_SIDE = matchMedia('(min-width: 1001px)');
  const WIDE_PANEL = matchMedia('(min-width: 1241px)');
  const ROOM_FOR_RAIL = matchMedia('(min-width: 761px)');
  const layoutClass = name => $('.app').classList.contains(name);
  state.layout = Object.assign({ sideHidden: false, panelHidden: false }, LS.get('sw.layout', {}));

  function applyLayout() {
    const app = $('.app');
    const sideFloat = !WIDE_SIDE.matches;
    const panelFloat = !WIDE_PANEL.matches || state.layout.panelHidden;
    app.classList.toggle('side-float', sideFloat);
    app.classList.toggle('side-hidden', !sideFloat && state.layout.sideHidden);
    app.classList.toggle('panel-float', panelFloat);
    app.classList.toggle('has-rail', panelFloat && ROOM_FOR_RAIL.matches);
    if (!sideFloat) app.classList.remove('side-open');
    if (!panelFloat) app.classList.remove('panel-open');
  }

  function setLayout(change) {
    Object.assign(state.layout, change);
    LS.set('sw.layout', state.layout);
    applyLayout();
    renderTop();
    renderPanel();
    for (const b of document.querySelectorAll('.focus-btn')) syncFocusBtn(b);
  }

  const writing = () => state.layout.sideHidden && state.layout.panelHidden;
  // Focus belongs to the case (or block) you're writing, so it sits in that page's own toolbar.
  function syncFocusBtn(b) {
    const on = writing();
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? `Show the sidebar and details panel again (${MOD}\\)` : `Focus on this ${b.dataset.what}: hide the sidebar and details panel (${MOD}\\)`;
  }
  function focusBtn(what) {
    const b = h('button', { class: 'btn ghost small focus-btn not-tiny', type: 'button', 'data-what': what, onclick: toggleWriting }, icon('focus'), h('span', {}, 'Focus'));
    syncFocusBtn(b);
    return b;
  }
  function toggleWriting() {
    const on = !writing();
    setDrawer('side', false);
    setDrawer('panel', false);
    setLayout({ sideHidden: on, panelHidden: on });
  }

  // The sidebar button: a drawer in narrow windows, otherwise show or hide the sidebar.
  function toggleSide() {
    if (layoutClass('side-float')) return toggleDrawer('side');
    setLayout({ sideHidden: !state.layout.sideHidden });
    $('.side-toggle')?.focus(); // the button moves between the sidebar and the top bar
  }

  // Slide-out drawers. Opening one moves focus into it; closing it puts focus back where it was.
  let drawerReturn = null;
  function setDrawer(which, open) {
    const app = $('.app');
    const was = app.classList.contains(`${which}-open`);
    if (open) app.classList.remove(which === 'side' ? 'panel-open' : 'side-open');
    app.classList.toggle(`${which}-open`, open);
    if (open === was) return;
    const el = which === 'side' ? $('.side') : $('#panel');
    if (which === 'panel') renderRail();
    if (open && app.classList.contains(`${which}-float`)) {
      drawerReturn = document.activeElement;
      (which === 'side' ? $('#search') : el.querySelector('.tab[aria-selected="true"]') || el.querySelector('button'))?.focus();
    } else if (!open && el.contains(document.activeElement)) {
      // The rail redraws its buttons, so go back to the one for this tab.
      const back = drawerReturn && drawerReturn.isConnected && drawerReturn !== document.body ? drawerReturn
        : $(`.app.has-rail #rail .rail-btn[data-tab="${state.tab}"]`) || $('#top .only-tiny');
      back?.focus();
      drawerReturn = null;
    }
  }
  function toggleDrawer(which) {
    setDrawer(which, !$('.app').classList.contains(`${which}-open`));
  }
  function openPanelAt(tab) {
    const open = layoutClass('panel-open') && state.tab === tab;
    state.tab = tab;
    LS.set('sw.tab', tab);
    renderPanel();
    setDrawer('panel', !open);
  }

  // Opens the Details tab at one of the case's fields, sliding the panel out if it's hidden.
  function openDetail(key) {
    state.tab = 'details';
    LS.set('sw.tab', state.tab);
    renderPanel();
    if (layoutClass('panel-float')) setDrawer('panel', true);
    requestAnimationFrame(() => $(`#panel [data-key="${key}"]`)?.focus());
  }

  function selectFirst() {
    const c = sortedCases()[0];
    state.sel = c ? { kind: 'case', id: c.id } : null;
  }

  // ---------- rendering: top bar ----------

  function renderAll() {
    renderTop();
    renderSide();
    renderMain();
    renderPanel();
  }

  // The project (and the button that hides the sidebar) sit at the top of the sidebar. While the
  // sidebar is hidden or a drawer, they move to the top bar.
  function renderTop() {
    const sideGone = layoutClass('side-float') || layoutClass('side-hidden');
    const toggle = h('button', {
      class: 'icon-btn side-toggle', type: 'button', title: 'Show or hide the test cases', 'aria-label': 'Test cases',
      'aria-expanded': layoutClass('side-float') ? String(layoutClass('side-open')) : String(!state.layout.sideHidden), onclick: toggleSide,
    }, icon('sidebar'));
    const proj = h('button', {
      class: 'proj', type: 'button', popovertarget: 'switcher', title: `Switch folder (${MOD}O)`,
      onclick: hasPopover ? null : () => setMenu(!menuOpen()),
    },
      logo(),
      h('span', { class: 'name' }, state.mode === 'folder' ? folderLabel(state.current) || baseName(state.root) : 'Sample project'),
      icon('chevdown'));
    $('#side-head').replaceChildren(...(sideGone ? [] : [proj, toggle]));
    $('#side-foot').replaceChildren(...(state.mode === 'demo' ? [h('div', { class: 'demo-note' },
      h('p', {}, 'This is a sample to try things out in. Your edits stay inside Stepwise.'),
      h('button', { class: 'btn small', type: 'button', onclick: () => openFolder() }, icon('folder'), 'Open your own folder'))] : []));
    $('#top').replaceChildren(...[
      ...(sideGone ? [toggle, proj] : []),
      h('span', { class: 'save', id: 'save' }),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn ghost', type: 'button', title: 'Open this folder in your AI assistant', onclick: aiDialog }, icon('sparkle'), h('span', { class: 't-label' }, 'Work with AI')),
      h('button', { class: 'btn ghost only-tiny', type: 'button', title: 'Details, checks and preview', 'aria-expanded': String(layoutClass('panel-open')), onclick: () => toggleDrawer('panel') }, icon('panel'), h('span', { class: 't-label' }, 'Details')),
      iconBtn('gear', 'Settings', settingsDialog),
      sendButton(),
    ].filter(Boolean));
    setSave(state.saveState);
  }

  // Send to ADO, and a menu with the other ways in and out of ADO. The main part does what you
  // chose the first time (the extension, or copy mode cell by cell). While copy mode is on it shows
  // pressed, and pressing it leaves copy mode.
  const openCase = () => (state.sel?.kind === 'case' ? currentItem() : null);
  function sendButton() {
    const c = openCase();
    const how = state.settings.send_with;
    const direct = how !== 'clipboard' && directActive();
    const title = state.copyMode ? 'Leave copy mode'
      : !c ? 'Open a test case to send it to ADO'
        : how === 'cells' ? 'Copy this case into ADO cell by cell, side by side'
          : c.ado_id ? `Update ADO #${c.ado_id}: ${direct ? 'open it, and review the update there' : 'copy the case and open it in ADO'}`
            : direct ? 'Open a new Test Case in ADO and fill it in' : 'Copy this case and open a new Test Case in ADO';
    return h('div', { class: 'split', role: 'group', 'aria-label': 'Send to ADO' },
      h('button', {
        class: 'btn primary split-main', type: 'button', title, 'aria-disabled': c || state.copyMode ? null : 'true',
        'aria-pressed': state.copyMode || how === 'cells' ? String(!!state.copyMode) : null,
        onclick() {
          if (state.copyMode) return setCopyMode(false);
          if (c) sendToAdo(c);
        },
      }, icon('send'), h('span', { class: 't-label' }, state.copyMode ? 'Leave copy mode' : 'Send to ADO')),
      h('button', {
        class: 'btn primary split-more', type: 'button', title: 'More ways to send, and getting cases from ADO', 'aria-label': 'More ways to send to ADO',
        'aria-haspopup': 'menu', 'aria-expanded': String(popOpen('sendmenu')), 'aria-controls': 'sendmenu',
        popovertarget: 'sendmenu', onclick: hasPopover ? null : () => setPop('sendmenu', !popOpen('sendmenu')),
      }, icon('chevdown')));
  }

  // Menu items: a check or icon, a name with an optional second line, and a shortcut.
  function menuItem({ label, sub, kbd, ic, end, checked, disabled, run, keepOpen, current }) {
    return h('button', {
      class: 'menu-item', type: 'button', role: checked != null ? 'menuitemradio' : 'menuitem', disabled,
      'aria-checked': checked != null ? String(!!checked) : null, 'aria-current': current ? 'true' : null,
      onclick() { if (!keepOpen) closePops(); run(); },
    }, h('span', { class: 'mi-check' }, ic ? icon(ic) : checked ? icon('check') : null),
      h('span', { class: 'mi-text' }, h('span', { class: 'mi-name' }, label), sub ? h('span', { class: 'mi-sub' }, sub) : null),
      kbd ? h('kbd', { class: 'mi-kbd' }, kbd) : null,
      end ? h('span', { class: 'mi-end' }, icon(end)) : null);
  }
  const menuSep = () => h('div', { class: 'menu-sep', role: 'separator' });

  // How a browser works with Stepwise, for the browser menu.
  function browserSub(id) {
    if (!id) return 'Whatever your system opens links in';
    const b = (state.browsers || []).find(x => x.id === id);
    if (DIRECT_IDS.includes(id) && directAvailable()) {
      const entry = state.conn.find(x => x.id === id);
      if (entry) {
        const st = connState(entry);
        return st.key === 'ok' ? `Connected ✓ · ${ago(helloFor(entry).at)}` : st.text;
      }
    }
    if (!b) return 'Not found on this computer';
    return b.extension ? (DIRECT_IDS.includes(id) ? 'Works with the extension' : 'Extension with copy and paste') : 'Cell by cell only';
  }

  function renderSendMenu(view) {
    const menu = $('#sendmenu');
    const c = openCase();
    const how = state.settings.send_with;
    const direct = directActive();
    const needCase = c ? null : 'Open a test case first';
    if (view === 'browser') {
      const list = state.browsers || [];
      const pick = id => menuItem({
        label: id ? browserName(id) : 'Default browser', checked: (state.settings.browser || null) === id, sub: browserSub(id),
        run() { saveSettings({ browser: id }); renderTop(); toast(`ADO links open in ${id ? browserName(id) : 'your default browser'}.`); },
      });
      menu.replaceChildren(...[
        menuItem({ label: 'Back', ic: 'chevleft', keepOpen: true, run: () => { renderSendMenu(); menu.querySelector('.menu-item:last-of-type')?.focus(); } }),
        h('div', { class: 'menu-head' }, 'Open ADO in'),
        pick(null), ...list.map(b => pick(b.id)),
        state.settings.browser && !list.some(b => b.id === state.settings.browser) ? pick(state.settings.browser) : null,
      ].filter(Boolean));
      return;
    }
    const adoId = c && String(c.ado_id || '').trim();
    // The browser line says at a glance whether Send to ADO will reach the extension.
    const viaClipboard = how === 'clipboard' || !directAvailable();
    const browserLine = ['Browser: ', browserName(state.settings.browser),
      viaClipboard ? null : browserConnected(state.settings.browser)
        ? h('span', { class: 'conn-mark ok' }, ' ✓') : h('span', { class: 'conn-mark warn' }, ' · not connected')];
    menu.replaceChildren(...[
      menuItem({
        label: 'Send with the browser extension', ic: 'send', disabled: !c, run: () => sendToAdo(c, 'extension'),
        sub: needCase || (how === 'extension' || how === 'clipboard' ? 'The Send to ADO button does this' : direct ? 'Opens ADO and fills in the Test Case' : 'Copies the case and opens it in ADO'),
      }),
      menuItem({ label: 'Send cell by cell (no extension)', ic: 'copy', sub: needCase || (how === 'cells' ? 'The Send to ADO button does this' : 'You paste each cell yourself'), disabled: !c, run: () => sendToAdo(c, 'cells') }),
      direct ? null : menuItem({ label: 'Copy for the extension without opening ADO', sub: needCase || 'For when ADO is already open', disabled: !c, run: () => sendToAdo(c, 'extension', { open: false }) }),
      menuSep(),
      menuItem({ label: 'Get a case from ADO…', ic: 'download', kbd: direct ? null : PASTE, run: getFromAdoDialog }),
      adoId ? menuItem({ label: `Get changes from ADO #${adoId}`, sub: direct ? 'Opens it, and shows what changed there' : 'Paste it here after Copy for Stepwise in ADO', run: () => getFromAdo(adoId) }) : null,
      menuItem({ label: 'Export CSV…', ic: 'export', sub: 'For Test Plans’ CSV import', run: exportDialog }),
      menuSep(),
      menuItem({ label: 'Browser connection…', ic: 'link', sub: connSummary().text, run: setupDialog }),
      menuItem({
        label: browserLine, sub: viaClipboard && how !== 'cells' ? 'With copy and paste' : null, end: 'chevron', keepOpen: true,
        async run() { await Promise.all([loadBrowsers(), loadConnection()]); renderSendMenu('browser'); menu.querySelector('.menu-item[aria-checked="true"]')?.focus(); },
      }),
    ].filter(Boolean));
  }

  function renderAddMenu() {
    $('#addmenu').replaceChildren(
      menuItem({ label: 'New test case', ic: 'plus', run: newCaseDialog }),
      menuItem({ label: 'Get a case from ADO…', ic: 'download', kbd: directActive() ? null : PASTE, run: getFromAdoDialog }));
  }

  // The Send menu and the sidebar's + menu are popovers like the folder menu, with a class instead
  // where there's no popover API. Arrow keys move between items; closing puts focus back on the
  // button that opened it.
  const POPS = {
    sendmenu: { anchor: () => $('#top .split-more'), render: () => renderSendMenu(), alignEnd: true },
    addmenu: { anchor: () => $('#side .add-btn'), render: renderAddMenu, alignEnd: true },
  };
  const popOpen = id => { const m = document.getElementById(id); return !!m && (hasPopover ? m.matches(':popover-open') : m.classList.contains('open')); };
  function setPop(id, open) {
    const m = document.getElementById(id);
    if (open === popOpen(id)) return;
    if (hasPopover) return open ? m.showPopover() : m.hidePopover();
    if (open) POPS[id].render();
    m.classList.toggle('open', open);
    afterPop(id, open);
  }
  function closePops() { for (const id of Object.keys(POPS)) setPop(id, false); }
  function placePop(id) {
    const a = POPS[id].anchor();
    if (a) placeMenu(document.getElementById(id), a, { alignEnd: POPS[id].alignEnd });
  }
  function afterPop(id, open) {
    const m = document.getElementById(id);
    const a = POPS[id].anchor();
    a?.setAttribute('aria-expanded', String(open));
    if (open) {
      placePop(id);
      m.style.visibility = '';
      m.querySelector('.menu-item:not(:disabled)')?.focus();
    } else if (m.contains(document.activeElement) || document.activeElement === document.body) {
      a?.focus();
    }
  }
  function setupPops() {
    for (const id of Object.keys(POPS)) {
      const m = document.getElementById(id);
      m.addEventListener('beforetoggle', e => { if (e.newState === 'open') { m.style.visibility = 'hidden'; POPS[id].render(); } });
      m.addEventListener('toggle', e => afterPop(id, e.newState === 'open'));
      m.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !hasPopover) { e.preventDefault(); setPop(id, false); return; }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const items = [...m.querySelectorAll('.menu-item:not(:disabled)')];
        const at = items.indexOf(document.activeElement);
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
          : (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      });
    }
    if (!hasPopover) {
      document.addEventListener('pointerdown', e => {
        for (const id of Object.keys(POPS)) {
          if (popOpen(id) && !e.target.closest(`#${id}`) && !POPS[id].anchor()?.contains(e.target)) setPop(id, false);
        }
      });
    }
  }

  // ---------- rendering: sidebar ----------

  function matches(item, q) {
    if (!q) return true;
    const hay = [item.title, item.id, item.suite, ...(item.tags || []), ...(item.tests || []),
      ...item.steps.map(s => `${s.action || ''} ${s.expected || ''} ${s.note || ''}`)].join(' ').toLowerCase();
    return q.split(/\s+/).every(w => hay.includes(w));
  }

  function renderSide() {
    const q = state.search.trim().toLowerCase();
    const cur = state.sel || {};
    const kids = [];

    if (state.review.size || cur.kind === 'review') kids.push(h('button', {
      class: 'item flat nav', type: 'button', 'aria-current': cur.kind === 'review' ? 'true' : null,
      onclick: () => select({ kind: 'review' }),
    }, icon('sparkle'), h('span', { class: 't' }, 'Outside changes'), state.review.size ? h('span', { class: 'pill new' }, state.review.size) : null));
    kids.push(h('button', {
      class: 'item flat nav', type: 'button', 'aria-current': cur.kind === 'coverage' ? 'true' : null,
      onclick: () => select({ kind: 'coverage' }),
    }, icon('target'), h('span', { class: 't' }, 'Requirements coverage')));

    const cases = sortedCases().filter(c => matches(c, q));
    kids.push(h('div', { class: 'sec' }, h('span', {}, 'Test cases ', h('span', { class: 'c' }, Object.keys(P().cases).length)),
      h('button', {
        class: 'icon-btn add-btn', type: 'button', title: 'New test case, or paste one from ADO', 'aria-label': 'Add a test case',
        'aria-haspopup': 'menu', 'aria-expanded': String(popOpen('addmenu')), 'aria-controls': 'addmenu',
        popovertarget: 'addmenu', onclick: hasPopover ? null : () => setPop('addmenu', !popOpen('addmenu')),
      }, icon('plus'))));
    const groups = new Map();
    for (const c of cases) {
      const g = c.suite || 'No suite';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(c);
    }
    for (const [name, list] of groups) {
      const open = q || !state.collapsed.has(name);
      kids.push(h('button', {
        class: 'group-head', type: 'button', 'aria-expanded': open ? 'true' : 'false',
        onclick() {
          state.collapsed.has(name) ? state.collapsed.delete(name) : state.collapsed.add(name);
          LS.set('sw.collapsed', [...state.collapsed]);
          renderSide();
        },
      }, icon('chevron'), name, h('span', { class: 'c' }, list.length)));
      if (open) for (const c of list) {
        kids.push(h('button', {
          class: 'item', type: 'button', 'aria-current': caseOf(cur) === c.id ? 'true' : null,
          title: c.title || null, onclick: () => select({ kind: 'case', id: c.id }),
        }, stateIcon(c.state),
          h('span', { class: 'tx' }, h('span', { class: 't' }, c.title || 'Untitled test case'),
            c.ado_id || runOf(c.id) || pendingFor(c) ? h('span', { class: 'under' }, c.ado_id ? h('span', { class: 'm' }, `ADO #${c.ado_id}`) : null,
              runOf(c.id) ? h('span', { class: 'm on' }, 'Run in progress') : null, pendingFor(c) ? updatedPill(c) : null) : null),
          problemMark(c)));
      }
    }
    if (!cases.length) kids.push(h('div', { class: 'empty-side' }, q ? 'No matching test cases.' : 'No test cases yet.'));

    const blocks = sortedBlocks().filter(b => matches(b, q));
    kids.push(h('div', { class: 'sec' }, h('span', {}, 'Step blocks ', h('span', { class: 'c' }, Object.keys(P().blocks).length)), iconBtn('plus', 'New step block', newBlockDialog)));
    for (const b of blocks) {
      const uses = S.blockUsage(P(), b.id).length;
      kids.push(h('button', {
        class: 'item flat', type: 'button', 'aria-current': cur.kind === 'block' && cur.id === b.id ? 'true' : null,
        title: b.title || null, onclick: () => select({ kind: 'block', id: b.id }),
      }, icon('block'), h('span', { class: 'tx' }, h('span', { class: 't' }, b.title || 'Untitled block'),
        pendingFor(b) ? h('span', { class: 'under' }, updatedPill(b)) : null),
        problemMark(b),
        h('span', { class: 'm', title: `Used by ${plural(uses, 'test case')}` }, `${uses}×`)));
    }
    if (!blocks.length) kids.push(h('div', { class: 'empty-side' }, q ? 'No matching blocks.' : 'Select steps in a test case and choose “Make reusable block”.'));

    $('#side').replaceChildren(...kids);
  }

  // Says a case or block has something to fix; nothing when it's fine.
  function problemMark(item) {
    const issues = lintOf(item);
    const level = S.worstLevel(issues);
    if (level !== 'error' && level !== 'warn') return null;
    return h('span', { class: `mark ${level}`, title: lintTitle(issues), role: 'img', 'aria-label': lintTitle(issues) }, icon('alert'));
  }

  // The "updated" marker on a changed case or block leads to its change in the review.
  function updatedPill(item) {
    return h('span', {
      class: 'pill new', role: 'link', tabindex: '0', title: 'Changed outside Stepwise. Review the change',
      onclick(e) { e.stopPropagation(); reviewFile(pathOf(item)); },
      onkeydown(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); reviewFile(pathOf(item)); } },
    }, 'updated');
  }

  function reviewFile(path) {
    select({ kind: 'review' });
    const el = document.querySelector(`#main .rv-file[data-path="${CSS.escape(path)}"]`);
    if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('flash'); }
  }

  function lintTitle(issues) {
    const e = issues.filter(i => i.level === 'error').length, w = issues.filter(i => i.level === 'warn').length;
    if (!e && !w) return 'No problems found';
    return [e && plural(e, 'error'), w && plural(w, 'warning')].filter(Boolean).join(', ');
  }

  // Cheap refresh while typing: sidebar, panel and a few live labels in the editor.
  let liveTimer = null;
  function scheduleLive() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      renderSide();
      // Never redraw the panel under a field you're typing in: only its Checks count changes.
      const a = document.activeElement;
      if (a && $('#panel').contains(a) && a.matches('input, select, textarea')) { renderTabs(); renderRail(); } else renderPanel();
      updateLiveLabels();
    }, 160);
  }

  function updateLiveLabels() {
    const item = currentItem();
    if (!item) return;
    if (item.kind === 'case') refreshHeader(item);
    const issues = lintOf(item);
    document.querySelectorAll('#main .step').forEach(row => {
      const mine = issues.filter(i => i.step === row.dataset.id);
      const level = S.worstLevel(mine);
      const dot = row.querySelector('.gutter .dot');
      if (dot) { dot.className = `dot ${level === 'ok' || level === 'info' ? '' : level}`; dot.title = mine.map(x => x.msg).join('\n'); }
      const step = item.steps.find(o => o.id === row.dataset.id);
      row.classList.toggle('todo', !!step && S.stepTodos(step).length > 0);
      if (step) for (const k of ['action', 'expected']) row.classList.toggle(`no-${k}`, lacks(step, k));
    });
    if (item.kind === 'case') showAdoNumbers(item);
    renderTodoCount(item);
  }

  // ---------- TODOs ----------
  // An assistant drafting from a transcript writes "TODO: what should happen?" wherever you didn't
  // say. Rows with one get an amber dot, the steps heading counts them, and Next TODO (⌘⇧T) goes to
  // each in turn and selects it, ready to type over.

  const todoSteps = item => item.steps.filter(s => S.stepTodos(s).length);

  function renderTodoCount(item) {
    const el = $('#todo-count');
    if (!el) return;
    const n = item.steps.reduce((sum, s) => sum + S.stepTodos(s).length, 0);
    if (el.dataset.n === String(n)) return; // unchanged: don't announce it again
    el.dataset.n = n;
    el.replaceChildren(...(n ? [
      h('span', { class: 'todo-n' }, plural(n, 'TODO')),
      h('button', { class: 'link todo-next', type: 'button', title: `Go to the next TODO (${MOD}${isMac ? '⇧' : 'Shift+'}T)`, onclick: nextTodo }, 'Next TODO'),
    ] : []));
  }

  function nextTodo() {
    const item = currentItem();
    if (!item || (state.sel.kind !== 'case' && state.sel.kind !== 'block')) return;
    const todos = todoSteps(item);
    if (!todos.length) return toast('No TODOs left in this ' + (item.kind === 'case' ? 'test case' : 'block'));
    // The first one after the step you're in, wrapping round to the top.
    const here = document.activeElement?.closest?.('#main .step')?.dataset.id;
    const at = item.steps.findIndex(s => s.id === here);
    const s = todos.find(t => item.steps.indexOf(t) > at) || todos[0];
    const [key] = S.stepTodos(s)[0];
    const row = document.querySelector(`#main .step[data-id="${CSS.escape(s.id)}"]`);
    const cell = row && (row.querySelector(`[data-key="${CSS.escape(`${s.id}:${key}`)}"]`) || row.querySelector('.rich, input, .pick'));
    if (!cell) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    cell.focus({ preventScroll: true });
    selectTodoText(cell);
  }

  // Selects "TODO" (and what follows it on that line) in a field, so typing replaces it.
  function selectTodoText(el) {
    if (el.setSelectionRange) {
      const m = el.value.match(/\bTODO\b[^\n]*|\?\?\?/);
      if (m) el.setSelectionRange(m.index, m.index + m[0].length);
      return;
    }
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const m = n.nodeValue.match(/\bTODO\b.*|\?\?\?/);
      if (!m) continue;
      const r = document.createRange();
      r.setStart(n, m.index);
      r.setEnd(n, m.index + m[0].length);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      return;
    }
  }

  // ---------- rendering: main ----------

  function rerenderMain() {
    const a = document.activeElement;
    const key = a && a.dataset ? a.dataset.key : null;
    const start = a && a.selectionStart, end = a && a.selectionEnd;
    const scroll = $('#main').scrollTop;
    renderMain();
    $('#main').scrollTop = scroll;
    if (key) {
      const el = document.querySelector(`#main [data-key="${CSS.escape(key)}"]`);
      if (el) {
        el.focus({ preventScroll: true });
        if (el.isContentEditable) {
          const r = document.createRange();
          r.selectNodeContents(el);
          r.collapse(false);
          getSelection().removeAllRanges();
          getSelection().addRange(r);
        } else {
          try { if (start != null) el.setSelectionRange(start, end); } catch (e) { /* not a text field */ }
        }
      }
    }
  }

  function renderMain() {
    // A picker or the shortcuts must never point at a row that's about to go.
    closePicker(false);
    setKeys(false);
    const sel = state.sel;
    const main = $('#main');
    main.classList.toggle('running', !!openRun() && !openRun().finishing);
    syncRunOnTop();
    if (sel && sel.kind === 'coverage') return main.replaceChildren(renderCoverage());
    if (sel && sel.kind === 'review') return main.replaceChildren(renderReview());
    const run = openRun();
    if (run) return main.replaceChildren(...(run.finishing ? [renderFinish(run)] : [renderRun(run), renderRunBar(run)]));
    const result = sel?.kind === 'result' && state.runs.find(r => r.path === sel.path);
    if (result) return main.replaceChildren(renderResult(result));
    const item = currentItem();
    if (!item) {
      const none = !Object.keys(P().cases).length;
      return main.replaceChildren(h('div', { class: 'empty' },
        h('h1', {}, none ? 'No test cases yet' : 'No test case selected'),
        h('p', {}, none
          ? ['Write your first one, or ', h('button', { class: 'link', type: 'button', onclick: aiDialog }, 'work with AI'), ' to draft some from a user story or a recorded test session.']
          : 'Pick one from the list, or start a new one.'),
        h('button', { class: 'btn primary', type: 'button', onclick: newCaseDialog }, icon('plus'), 'New test case')));
    }
    main.replaceChildren(item.kind === 'case' ? renderCase(item) : renderBlock(item));
    if (item.kind === 'case') showAdoNumbers(item);
    renderTodoCount(item);
    renderCopyStrip();
  }

  function field(label, control, cls) {
    return h('label', { class: cls }, h('span', { class: 'lbl' }, label), control);
  }
  function input(item, key, props = {}) {
    return h('input', {
      class: 'field', value: item[key] || '', 'data-key': key, ...props,
      oninput(e) { item[key] = e.target.value; touch(item); },
    });
  }
  function textArea(item, key, placeholder, label) {
    return richField({ value: item[key], placeholder, label, key, cls: 'field', onChange(v) { item[key] = v; touch(item); } });
  }

  // A formatted-text field: ⌘B bold, ⌘I italic, stored as Markdown (**bold**, *italic*).
  function richField({ value, onChange, placeholder, key, label, cls, onKeydown }) {
    const el = h('div', {
      class: `rich ${cls}`, contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true',
      'aria-label': label || placeholder, 'data-placeholder': placeholder, 'data-key': key,
    });
    el.innerHTML = S.inlineToHtml(value);
    el.addEventListener('input', () => {
      if (!el.textContent) el.innerHTML = ''; // lets the placeholder show again
      onChange(domToInline(el));
    });
    el.addEventListener('keydown', e => {
      if (onKeydown) onKeydown(e);
      if (e.defaultPrevented) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.altKey && !e.shiftKey && (e.key === 'b' || e.key === 'i')) {
        e.preventDefault();
        document.execCommand(e.key === 'b' ? 'bold' : 'italic');
      } else if (mod && e.key === 'u') {
        e.preventDefault(); // underline isn't kept in the files, so don't offer it
      } else if (e.key === 'Enter' && !mod) {
        e.preventDefault();
        document.execCommand('insertLineBreak');
      }
    });
    el.addEventListener('paste', e => {
      e.preventDefault();
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    });
    el.addEventListener('drop', e => e.preventDefault());
    return el;
  }

  // Turn the field's DOM back into Markdown: bold/italic runs, line breaks, literal * escaped.
  function domToInline(root) {
    const segs = [];
    const walk = (node, b, i) => {
      for (const n of node.childNodes) {
        if (n.nodeType === Node.TEXT_NODE) { segs.push({ t: n.nodeValue.replace(/\u00a0/g, ' '), b, i }); continue; }
        if (n.nodeType !== Node.ELEMENT_NODE) continue;
        if (n.tagName === 'BR') { segs.push({ t: '\n', b: false, i: false }); continue; }
        if (/^(DIV|P|LI)$/.test(n.tagName) && segs.length && !segs[segs.length - 1].t.endsWith('\n')) segs.push({ t: '\n', b: false, i: false });
        const fw = n.style.fontWeight, fs = n.style.fontStyle;
        const nb = /^(B|STRONG)$/.test(n.tagName) || (fw ? fw === 'bold' || +fw >= 600 : b);
        const ni = /^(I|EM)$/.test(n.tagName) || (fs ? fs === 'italic' : i);
        walk(n, nb, ni);
      }
    };
    walk(root, false, false);
    const wrap = (text, b, i) => {
      text = text.replace(/\*/g, '\\*');
      const m = text.match(/^(\s*)(.*?)(\s*)$/);
      const mark = b && i ? '***' : b ? '**' : i ? '*' : '';
      return m[2] && mark ? m[1] + mark + m[2] + mark + m[3] : text;
    };
    let out = '', cur = null;
    const flush = () => { if (cur) out += cur.t.split('\n').map(part => wrap(part, cur.b, cur.i)).join('\n'); cur = null; };
    for (const s of segs) {
      if (cur && cur.b === s.b && cur.i === s.i) cur.t += s.t;
      else { flush(); cur = { ...s }; }
    }
    flush();
    return out.replace(/\n+$/, '');
  }
  function selectEl(item, key, options) {
    return h('select', {
      class: 'field', 'data-key': key,
      onchange(e) { item[key] = e.target.value; touch(item); },
    }, options.map(([v, label]) => h('option', { value: v, selected: String(item[key]) === v }, label)));
  }

  // The case's text, above its steps: a label and the text itself, edited in place.
  function notes(...rows) {
    return h('div', { class: 'notes' }, rows.map(([label, el]) => h('div', { class: 'note-row' }, h('span', { class: 'note-lbl', 'aria-hidden': 'true' }, label), el)));
  }
  const oneLine = md => S.inlineToPlain(md).split('\n').map(l => l.replace(/^\s*[-*]\s+/, '').trim()).filter(Boolean).join(' · ');

  // The state and where the case is in ADO sit under the title. Everything else about the case
  // (suite, priority, tags…) is on the Details tab.
  function renderCase(c) {
    return h('div', { class: 'doc' },
      h('div', { class: 'doc-head' },
        h('button', { class: 'crumb', type: 'button', title: 'Change the suite', onclick: () => openDetail('suite') }, c.suite || 'No suite'),
        h('div', { class: 'acts' },
          h('button', {
            class: 'btn small run-btn', type: 'button', onclick: () => startRun(c),
            title: runOf(c.id) ? 'Carry on with the run you started' : 'Go through the steps one at a time and record how each one went',
          }, icon('play'), runOf(c.id) ? 'Resume run' : 'Run test'),
          focusBtn('test case'),
          iconBtn('copy', 'Duplicate this test case', () => duplicateCase(c)),
          iconBtn('trash', 'Delete this test case', () => deleteCase(c), 'danger'))),
      h('input', {
        class: 'title-input', value: c.title, placeholder: 'Test case title', 'data-key': 'title', 'aria-label': 'Title',
        oninput(e) { c.title = e.target.value; touch(c); },
      }),
      h('div', { class: 'facts' }, stateChip(c), lastRun(c), adoStatus(c)),
      notes(
        ['Description', textArea(c, 'description', 'Add what this case checks and why', 'Description')],
        ['Preconditions', textArea(c, 'preconditions', 'Add the accounts, data and settings the steps assume', 'Preconditions')]),
      renderSteps(c));
  }

  function stateChip(c) {
    return h('label', { class: 'state-chip', title: 'State' }, stateIcon(c.state),
      h('select', { 'data-key': 'state', 'aria-label': 'State', onchange(e) { c.state = e.target.value; touch(c); refreshHeader(c); } },
        S.STATES.map(s => h('option', { value: s, selected: s === c.state }, s))));
  }
  // Follows changes made on the Details tab, without redrawing what you may be using.
  function refreshHeader(c) {
    const crumb = $('#main .crumb'), chip = $('#main .state-chip'), count = $('#export-count');
    if (crumb) crumb.textContent = c.suite || 'No suite';
    if (chip) { chip.querySelector('svg').replaceWith(stateIcon(c.state)); chip.querySelector('select').value = c.state; }
    if (count) count.textContent = stepCountText(c);
  }

  // Where the case stands in ADO: not there yet, on its way through the browser, sent and waiting
  // for the ID ADO gives it (copy and paste), or linked.
  function adoStatus(c) {
    const send = sendOf(c);
    if (send) return sendStatus(c, send);
    const waiting = isWaiting(c); // also ends the wait once the case has an ID
    if (c.ado_id) {
      const url = adoUrl(c.ado_id);
      return url ? h('a', { class: 'tag ado', id: 'ado-status', href: url, target: '_blank', rel: 'noopener', title: `Open ADO #${c.ado_id} in ${browserName(state.settings.browser)}` }, `ADO #${c.ado_id}`)
        : h('span', { class: 'tag ado', id: 'ado-status', title: 'Add your ADO project address in Settings to open it from here' }, `ADO #${c.ado_id}`);
    }
    if (!waiting) return h('span', { class: 'tag', id: 'ado-status' }, 'Not in ADO yet');
    return h('span', { class: 'tag waiting', id: 'ado-status', role: 'status' },
      h('span', { class: 'wait-dot', 'aria-hidden': 'true' }),
      h('b', {}, 'Sent, waiting for its ADO ID'),
      h('span', { class: 'wait-how' }, `After saving in ADO, click Copy ID for Stepwise, then press ${PASTE} here, or `, h('button', { class: 'link', type: 'button', onclick: () => openDetail('ado_id') }, 'type it')),
      h('button', { class: 'icon-btn wait-x', type: 'button', title: 'Stop waiting for the ADO ID', 'aria-label': 'Stop waiting for the ADO ID', onclick: () => stopWaiting(c) }, icon('x')));
  }
  function refreshAdoStatus(c) {
    const el = $('#main #ado-status');
    if (el && currentItem() === c) el.replaceWith(adoStatus(c));
    if (currentItem() === c) renderTop();
  }

  // After Send to ADO, a case without an ADO ID waits for one (from the extension's receipt, or
  // typed in) for half an hour. Kept in memory only.
  const WAIT_MS = 30 * 60 * 1000;
  function isWaiting(c) {
    const w = state.waiting.get(c.id);
    if (!w) return false;
    if (String(c.ado_id || '').trim() || w.until <= Date.now()) { stopWaiting(c, true); return false; }
    return true;
  }
  function startWaiting(c) {
    stopWaiting(c, true);
    const timer = setTimeout(() => stopWaiting(c), WAIT_MS);
    state.waiting.set(c.id, { until: Date.now() + WAIT_MS, timer });
    refreshAdoStatus(c);
  }
  function stopWaiting(c, quiet) {
    const w = state.waiting.get(c.id);
    if (!w) return;
    clearTimeout(w.timer);
    state.waiting.delete(c.id);
    if (!quiet) refreshAdoStatus(c);
  }

  // A Send to ADO over the direct connection, from opening the page to the ID coming back.
  // phase: 'opening' (waiting for the page to take its ticket), 'filling' → 'filled' (a new Test
  // Case), 'manual' (the page waits for Fill from Stepwise), 'review' (an update), or 'silent' (the
  // page never asked). Like the copy-and-paste wait, ✕ forgets it and it forgets itself after 30
  // minutes. Kept in memory only.
  const ANSWER_MS = 12000;
  function sendOf(c) {
    const s = state.sends.get(c.id);
    if (!s) return null;
    if (s.until <= Date.now()) { endSend(c, true); return null; }
    return s;
  }
  function startSend(c, ticket, browser) {
    endSend(c, true);
    stopWaiting(c, true);
    const s = { ticket, browser, phase: 'opening', update: !!String(c.ado_id || '').trim(), until: Date.now() + WAIT_MS };
    s.timer = setTimeout(() => endSend(c), WAIT_MS);
    s.answerTimer = setTimeout(() => { if (s.phase === 'opening') setPhase(c, 'silent'); }, ANSWER_MS);
    state.sends.set(c.id, s);
    refreshAdoStatus(c);
  }
  function setPhase(c, phase, patch) {
    const s = state.sends.get(c.id);
    if (!s) return;
    Object.assign(s, patch, { phase });
    clearTimeout(s.answerTimer);
    clearTimeout(s.fillTimer);
    refreshAdoStatus(c);
  }
  function endSend(c, quiet) {
    const s = state.sends.get(c.id);
    if (!s) return;
    for (const t of [s.timer, s.answerTimer, s.fillTimer]) clearTimeout(t);
    state.sends.delete(c.id);
    if (!quiet) refreshAdoStatus(c);
  }
  // The page took its ticket (the extension has the case): it fills now, waits for a click, or
  // shows the update's review. Stepwise doesn't hear when filling ends, so "Filled" follows after
  // about as long as it takes.
  function pageTook(c, t, auto, browser) {
    const s = state.sends.get(c.id);
    if (!s || s.ticket !== t.id) return;
    const patch = browser ? { browser: shortName(browser) } : {};
    if (t.mode === 'update') return setPhase(c, 'review', patch);
    if (!auto) return setPhase(c, 'manual', patch);
    setPhase(c, 'filling', patch);
    const rows = S.flatten(P(), c, state.exportOpts).length;
    s.fillTimer = setTimeout(() => setPhase(c, 'filled'), Math.min(15000, 2000 + rows * 400));
  }
  function sendStatus(c, s) {
    const id = String(c.ado_id || '').trim();
    const b = s.browser;
    const text = {
      opening: s.update ? `Opening ADO #${id} in ${b}…` : `Opening in ${b}…`,
      filling: `Filling in ${b}…`,
      filled: `Sent to ${b} — check it and save there`,
      manual: `Open in ${b} — click Fill from Stepwise there`,
      review: `ADO #${id} is open in ${b} — update it there`,
      silent: `Opened in ${b}, but the extension didn’t answer.`,
    }[s.phase];
    const silent = s.phase === 'silent';
    const act = (label, run) => h('button', { class: 'link', type: 'button', onclick: run }, label);
    return h('span', { class: `tag waiting${silent ? ' silent' : ''}${s.phase === 'filled' || s.phase === 'review' ? ' ready' : ''}${s.phase === 'opening' || s.phase === 'filling' ? ' busy' : ''}`, id: 'ado-status', role: 'status' },
      h('span', { class: 'wait-dot', 'aria-hidden': 'true' }),
      h('b', {}, text),
      silent ? h('span', { class: 'wait-acts' },
        act('Try again', () => sendToAdo(c, 'extension', { again: true })),
        act('Copy it instead', () => { endSend(c); sendToAdo(c, 'clipboard', { open: false }); }),
        act('Check the connection', setupDialog)) : null,
      h('button', { class: 'icon-btn wait-x', type: 'button', title: 'Forget this send', 'aria-label': 'Forget this send', onclick: () => endSend(c) }, icon('x')));
  }

  // Opening a block from a case remembers where you were, for the block page's Back link.
  function openBlockFrom(blockId, c, stepId) {
    select({ kind: 'block', id: blockId }, { id: c.id, step: stepId || null, scroll: $('#main').scrollTop });
  }
  function backFromBlock() {
    const from = state.backTo;
    if (!from || !P().cases[from.id]) return false;
    select({ kind: 'case', id: from.id });
    $('#main').scrollTop = from.scroll || 0;
    if (from.step) focusStep(from.step);
    return true;
  }

  function renderBlock(b) {
    const users = S.blockUsage(P(), b.id);
    const from = state.backTo && P().cases[state.backTo.id];
    return h('div', { class: 'doc' },
      from ? h('button', {
        class: 'back-link', type: 'button', title: `Back to the test case (${MOD}[)`, onclick: backFromBlock,
      }, icon('chevleft'), h('span', {}, `Back to ${from.title || 'the test case'}`)) : null,
      h('div', { class: 'doc-head' },
        h('span', { class: 'crumb still' }, icon('block'), 'Step block'),
        h('div', { class: 'acts' },
          focusBtn('block'),
          h('button', {
            class: 'icon-btn danger', type: 'button', disabled: users.length > 0, 'aria-label': 'Delete this block',
            title: users.length ? 'Remove this block from every test case before deleting it' : 'Delete this block',
            onclick: () => deleteBlock(b),
          }, icon('trash')))),
      h('input', {
        class: 'title-input', value: b.title, placeholder: 'Block name', 'data-key': 'title', 'aria-label': 'Block name',
        oninput(e) { b.title = e.target.value; touch(b, ...S.blockUsage(P(), b.id)); },
      }),
      h('p', { class: 'help block-help' }, users.length ? `Edits here change ${users.length === 1 ? 'the test case that uses' : `all ${users.length} test cases that use`} this block.` : 'No test case uses this block yet.'),
      notes(['Description', textArea(b, 'description', 'Add when to use this block', 'Description')]),
      renderSteps(b));
  }

  function stepCountText(c) {
    const n = S.flatten(P(), c, state.exportOpts).length;
    return n === c.steps.length ? plural(n, 'step') : `${plural(c.steps.length, 'step')}, ${n} in ADO`;
  }

  // The step numbers each row becomes in ADO, where a block's steps are written out: step id ->
  // [first, last]. Null when every number is the same in both places.
  function adoNumbers(c) {
    const at = new Map();
    S.flatten(P(), c, state.exportOpts).forEach((r, i) => {
      const span = at.get(r.src);
      if (span) span[1] = i + 1; else at.set(r.src, [i + 1, i + 1]);
    });
    return c.steps.every((s, i) => at.get(s.id)?.[0] === i + 1 && at.get(s.id)[1] === i + 1) ? null : at;
  }
  function showAdoNumbers(c) {
    const at = adoNumbers(c);
    $('#main .steps')?.classList.toggle('renumbered', !!at);
    document.querySelectorAll('#main .step').forEach(row => {
      const [a, z] = at?.get(row.dataset.id) || [];
      row.querySelector(':scope > .ado-n').textContent = !a ? '' : a === z ? a : `${a}–${z}`;
      const subs = row.querySelectorAll('.sub .ado-n');
      subs.forEach((el, j) => { el.textContent = a && z - a + 1 === subs.length ? a + j : ''; });
    });
  }

  // A plain step that's missing its action, or has one but doesn't say what should happen.
  const lacks = (s, key) => s.type === 'action' && (key === 'action' ? !s.action.trim() : !!s.action.trim() && !s.expected.trim());

  // One line saying what a step does, for the repeat pickers.
  function stepSummary(item, i) {
    const s = item.steps[i];
    if (s.type === 'use') return `Block: ${P().blocks[s.block]?.title || s.block || '?'}`;
    if (s.type === 'repeat') return S.rangeLabel(item.steps, s.from, s.to);
    return S.inlineToPlain(firstLine(s.action)) || '(empty step)';
  }

  function renderSteps(item) {
    const isCase = item.kind === 'case';
    const issues = lintOf(item);
    const rows = item.steps.map((s, i) => renderStep(item, s, i, issues.filter(x => x.step === s.id)));
    const addBtns = h('div', { class: 'addbar' },
      h('button', { class: 'btn ghost add-step', type: 'button', title: `Add a step (${MOD}↵ in a step adds one below it)`, onclick: () => insertStep(item, item.steps.length, 'action') }, icon('plus'), 'Add step'),
      isCase && h('button', {
        class: 'btn ghost block', type: 'button', onclick: () => insertStep(item, item.steps.length, 'use'),
        title: 'Insert all the steps of a reusable block',
      }, icon('block'), 'Use block'),
      isCase && h('button', {
        class: 'btn ghost repeat', type: 'button', disabled: !item.steps.length, onclick: () => insertRepeat(item),
        title: 'Repeat earlier steps; the step numbers stay correct as you edit',
      }, icon('repeat'), 'Repeat steps'),
      h('button', {
        class: 'icon-btn addbar-end keys-btn', type: 'button', title: 'Keyboard shortcuts', 'aria-label': 'Keyboard shortcuts',
        popovertarget: 'keys', 'aria-haspopup': 'dialog', onclick: hasPopover ? null : () => setKeys(!keysOpen()),
      }, icon('keyboard')));

    return h('section', { class: 'steps', 'aria-label': 'Steps' },
      h('div', { class: 'steps-head' },
        h('h2', {}, 'Steps'),
        isCase ? h('span', { class: 'count', id: 'export-count' }, stepCountText(item)) : h('span', { class: 'count' }, plural(item.steps.length, 'step')),
        h('span', { class: 'todo-count', id: 'todo-count', role: 'status' })),
      h('div', { class: 'colhead' }, h('span', { class: 'sr-only' }, 'Step'), h('span', { class: 'ch-action' }, 'Action'), h('span', { class: 'ch-expected' }, 'Expected result'),
        h('span', { class: 'ch-ado', title: 'The step numbers these become in ADO, where the steps in a block are written out' }, 'In ADO')),
      rows.length ? rows : h('div', { class: 'empty-steps' }, 'No steps yet.'),
      addBtns,
      state.picked.size ? renderSelBar(item) : null);
  }

  // The keyboard shortcuts, behind the keyboard button at the end of the add bar.
  function renderKeys() {
    const row = (label, key) => h('div', { class: 'key-row' }, h('span', {}, label), h('kbd', {}, key));
    $('#keys').replaceChildren(
      h('div', { class: 'menu-head' }, 'Keyboard shortcuts'),
      row('New step', `${MOD}↵`), row('Bold', `${MOD}B`), row('Italic', `${MOD}I`), row('Move step', `${ALT}↑↓`),
      row('Next TODO', `${MOD}${isMac ? '⇧' : 'Shift+'}T`), row('Focus mode', `${MOD}\\`),
      row('Back from a block to its case', `${MOD}[`),
      h('p', { class: 'menu-note foot' }, 'Click a step number to select steps; Shift-click selects a range.'));
  }
  const keysOpen = () => (hasPopover ? $('#keys').matches(':popover-open') : $('#keys').classList.contains('open'));
  function placeKeys() {
    const btn = $('#main .keys-btn');
    if (btn) placeMenu($('#keys'), btn, { alignEnd: true });
  }
  function setKeys(open) {
    const menu = $('#keys');
    if (open === keysOpen()) return;
    if (hasPopover) return open ? menu.showPopover() : menu.hidePopover();
    menu.classList.toggle('open', open);
    if (open) placeKeys();
  }

  function renderStep(item, s, i, issues) {
    const picked = state.picked.has(s.id);
    const level = S.worstLevel(issues);
    const row = h('div', { class: `step ${s.type}${picked ? ' picked' : ''}${S.stepTodos(s).length ? ' todo' : ''}${lacks(s, 'action') ? ' no-action' : ''}${lacks(s, 'expected') ? ' no-expected' : ''}`, 'data-id': s.id });

    const gutter = h('div', { class: 'gutter' },
      h('span', { class: `dot ${level === 'ok' || level === 'info' ? '' : level}`, title: issues.map(x => x.msg).join('\n') || null }),
      h('button', {
        class: 'num', type: 'button', 'aria-pressed': picked ? 'true' : 'false',
        title: 'Select this step (Shift-click to select a range)',
        onclick: e => pickStep(item, s, e),
      }, i + 1),
      h('span', {
        class: 'grip', draggable: 'true', title: 'Drag to reorder',
        ondragstart(e) { state.drag = { item, id: s.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); row.classList.add('dragging'); },
        ondragend() { state.drag = null; row.classList.remove('dragging'); document.querySelectorAll('.drop-before,.drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after')); },
      }, icon('grip')));

    const tools = h('div', { class: 'tools' },
      iconBtn('plus', 'Insert a step below', () => insertStep(item, i + 1, 'action')),
      iconBtn('copy', 'Duplicate step', () => duplicateStep(item, i)),
      iconBtn('trash', 'Delete step', () => deleteSteps(item, [s.id]), 'danger'));

    let left, right, sub = null;
    const expandBtn = (open, what) => h('button', {
      class: 'expand', type: 'button', 'aria-expanded': open ? 'true' : 'false', 'data-key': `${s.id}:expand`,
      'aria-label': `${open ? 'Hide' : 'Show'} ${what}`, title: `${open ? 'Hide' : 'Show'} ${what}`,
      onclick() { toggleExpand(s.id); },
    }, icon('chevron'));
    if (s.type === 'use') {
      const b = P().blocks[s.block];
      const missing = !!s.block && !b;
      const open = state.expanded.has(s.id);
      const usage = id => S.blockUsage(P(), id).length;
      const trigger = picker({
        key: `${s.id}:block`, value: s.block || '', what: 'block',
        label: b ? b.title || 'Untitled block' : missing ? `Missing block: ${s.block}` : 'Choose a block…',
        ariaLabel: `Step ${i + 1} block: ${b ? b.title || 'Untitled block' : missing ? `missing (${s.block})` : 'none chosen'}`,
        options: () => [
          ...(missing ? [{ value: s.block, title: s.block, meta: 'Missing file', error: true }] : []),
          ...sortedBlocks().map(o => ({ value: o.id, title: o.title || 'Untitled block', meta: `${plural(o.steps.length, 'step')} · ${usage(o.id)}×` })),
        ],
        empty: 'No step blocks yet.', placeholder: 'Find a block…', listLabel: 'Step blocks',
        footer: { label: 'New step block…', run: newBlockDialog },
        onPick(v) { if (v === s.block) return; s.block = v; touch(item); rerenderMain(); },
      });
      left = h('div', { class: 'refcol span2' },
        h('div', { class: `ref${missing ? ' missing' : ''}` },
          b ? expandBtn(open, 'the block’s steps') : null,
          icon('block'),
          trigger,
          b && !open ? h('span', { class: 'ref-gist', title: b.steps.map(o => oneLine(o.action)).join('\n') }, b.steps.map(o => oneLine(o.action)).filter(Boolean).join(', ')) : null,
          b ? h('span', { class: 'ref-count' }, plural(b.steps.length, 'step')) : null,
          b ? h('button', { class: 'link ref-edit', type: 'button', title: 'Edit this block', onclick: () => openBlockFrom(b.id, item, s.id) }, 'Edit') : null));
      if (b && open) sub = h('div', { class: 'sub' }, b.steps.length
        ? b.steps.map((bs, j) => subRow(`${i + 1}.${j + 1}`, bs.action, bs.expected))
        : h('div', { class: 'subrow' }, h('span', {}), h('span', { class: 'none' }, 'This block has no steps yet.')));
    } else if (s.type === 'repeat') {
      const open = state.expanded.has(s.id);
      const stepPicker = (end, onPick) => {
        const val = s[end];
        const at = item.steps.findIndex(o => o.id === val);
        const valid = at >= 0 && at < i;
        return picker({
          key: `${s.id}:${end}`, value: valid ? val : '', what: 'step', numeric: true,
          label: valid ? String(at + 1) : '–',
          ariaLabel: `Step ${i + 1} repeat ${end === 'from' ? 'from' : 'through'}: ${valid ? `step ${at + 1}` : 'none chosen'}`,
          options: () => item.steps.slice(0, i).map((o, j) => ({ value: o.id, n: String(j + 1), title: stepSummary(item, j) })),
          empty: 'No earlier steps.', placeholder: 'Step number or text', listLabel: 'Earlier steps',
          onPick,
        });
      };
      left = h('div', { class: 'refcol' },
        h('div', { class: 'ref' },
          s.from && s.to ? expandBtn(open, 'the repeated steps') : null,
          icon('repeat'),
          h('span', { class: 'word' }, 'Repeat steps'),
          stepPicker('from', v => {
            s.from = v;
            const a = item.steps.findIndex(o => o.id === s.from), b = item.steps.findIndex(o => o.id === s.to);
            if (!s.to || b < a) s.to = s.from;
            touch(item); rerenderMain();
          }),
          h('span', { class: 'word' }, 'to'),
          stepPicker('to', v => { s.to = v; touch(item); rerenderMain(); })),
        h('input', {
          class: 'cell note', value: s.note, placeholder: 'Add a note, e.g. as a manager', 'data-key': `${s.id}:note`, 'aria-label': `Step ${i + 1} note`,
          oninput(e) { s.note = e.target.value; touch(item); },
        }));
      right = stepArea(item, s, i, 'expected', 'Expected result (leave blank for “same results”)');
      if (open) {
        const a = item.steps.findIndex(o => o.id === s.from), z = item.steps.findIndex(o => o.id === s.to);
        if (a >= 0 && z >= a && z < i) sub = h('div', { class: 'sub' }, expandRange(item, a, z));
      }
    } else {
      left = stepArea(item, s, i, 'action', 'Add an action');
      right = stepArea(item, s, i, 'expected', 'Add an expected result');
    }

    if (right) right.classList.add('expected');
    row.append(...[gutter, left, right, h('span', { class: 'ado-n' }), tools].filter(Boolean));
    if (sub) row.append(sub);

    row.addEventListener('dragover', e => {
      if (!state.drag || state.drag.item !== item) return;
      e.preventDefault();
      const r = row.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      row.classList.toggle('drop-after', after);
      row.classList.toggle('drop-before', !after);
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-before', 'drop-after'));
    row.addEventListener('drop', e => {
      if (!state.drag || state.drag.item !== item) return;
      e.preventDefault();
      const after = row.classList.contains('drop-after');
      row.classList.remove('drop-before', 'drop-after');
      moveStep(item, state.drag.id, i + (after ? 1 : 0));
    });
    return row;
  }

  // Formatted, read-only text (inlineToHtml escapes everything, then adds <strong>/<em>/<br>).
  function richText(md, tag = 'span', props = {}) {
    const el = h(tag, props);
    el.innerHTML = S.inlineToHtml(md);
    return el;
  }

  function subRow(n, action, expected) {
    return h('div', { class: 'subrow' },
      h('span', { class: 'n' }, n),
      action ? richText(action) : h('span', { class: 'none' }, 'No action'),
      expected ? richText(expected, 'span', { class: 'exp' }) : h('span', { class: 'none exp' }, 'No expected result'),
      h('span', { class: 'ado-n' }));
  }

  function expandRange(item, a, z) {
    const out = [];
    for (let j = a; j <= z; j++) {
      const s = item.steps[j];
      if (s.type === 'action') out.push(subRow(String(j + 1), s.action, s.expected));
      else if (s.type === 'use') {
        const b = P().blocks[s.block];
        if (!b) out.push(subRow(String(j + 1), `Missing block: ${s.block}`, ''));
        else b.steps.forEach((bs, k) => out.push(subRow(`${j + 1}.${k + 1}`, bs.action, bs.expected)));
      } else out.push(subRow(String(j + 1), `${S.rangeLabel(item.steps, s.from, s.to)} ${s.note || ''}`, s.expected));
    }
    return out;
  }

  function stepArea(item, s, i, key, placeholder) {
    return richField({
      value: s[key], placeholder, cls: 'cell', key: `${s.id}:${key}`,
      label: `Step ${i + 1} ${key === 'action' ? 'action' : 'expected result'}`,
      onChange(v) { s[key] = v; touch(item); },
      onKeydown(e) { stepKeys(e, item, s); },
    });
  }

  function renderSelBar(item) {
    const picked = item.steps.filter(s => state.picked.has(s.id));
    const isCase = item.kind === 'case';
    const allActions = picked.every(s => s.type === 'action');
    return h('div', { class: 'selbar', role: 'toolbar', 'aria-label': 'Selected steps' },
      h('span', {}, `${plural(picked.length, 'step')} selected`),
      isCase && h('button', {
        class: 'btn small', type: 'button', disabled: !allActions, onclick: () => makeBlock(item),
        title: allActions ? 'Move these steps into a reusable block' : 'Only plain steps can go into a block',
      }, icon('block'), 'Make reusable block'),
      isCase && h('button', { class: 'btn small', type: 'button', onclick: () => repeatPicked(item) }, icon('repeat'), 'Repeat at end'),
      h('button', { class: 'btn small', type: 'button', onclick: () => deleteSteps(item, picked.map(s => s.id)) }, icon('trash'), 'Delete'),
      iconBtn('x', 'Clear selection', () => { state.picked.clear(); rerenderMain(); }));
  }

  function toggleExpand(id) {
    state.expanded.has(id) ? state.expanded.delete(id) : state.expanded.add(id);
    rerenderMain();
  }

  // ---------- picker ----------
  // Chooses the block on a block row, and the first and last step on a repeat row. The trigger is
  // a button that reads like the row's text; it opens a filterable list in the shared #picker
  // popover. Focus stays in the filter box: the arrow keys move the active option
  // (aria-activedescendant), Enter picks it, Escape closes without changing anything.
  // #picker is popover="manual": it gets the top layer (so .main can't clip it) without the
  // automatic light dismiss, so closing works the same with or without the popover API.

  let pk = null; // the open picker: { trigger, cfg, options, shown, active, at }

  function picker(cfg) {
    const btn = h('button', {
      type: 'button', class: `pick${cfg.numeric ? ' num-pick' : ''}${cfg.value ? '' : ' unset'}`,
      'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-controls': 'picker',
      'data-key': cfg.key, 'aria-label': cfg.ariaLabel, title: cfg.numeric ? null : cfg.label,
      onclick() { pk && pk.trigger === btn ? closePicker(true) : openPicker(btn, cfg); },
      onkeydown(e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          openPicker(btn, cfg);
        } else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) {
          // Typing on the closed picker starts filtering with that character.
          e.preventDefault();
          openPicker(btn, cfg, e.key);
        }
      },
    }, h('span', { class: 'pick-label' }, cfg.label), icon('chevdown'));
    return btn;
  }

  function openPicker(trigger, cfg, query = '') {
    if (pk) closePicker(false);
    const menu = $('#picker');
    const input = h('input', {
      class: 'picker-q', type: 'text', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'picker-list',
      'aria-autocomplete': 'list', 'aria-label': cfg.what === 'block' ? 'Find a block' : 'Find a step',
      placeholder: cfg.placeholder, autocomplete: 'off', spellcheck: 'false', value: query,
    });
    const list = h('div', { class: 'picker-list', id: 'picker-list', role: 'listbox', 'aria-label': cfg.listLabel });
    const footer = cfg.footer ? h('button', {
      class: 'menu-item', type: 'button',
      onclick() { closePicker(true); cfg.footer.run(); },
      onkeydown(e) {
        if (e.key === 'Escape' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); closePicker(true); }
      },
    }, h('span', { class: 'mi-check' }, icon('plus')), h('span', { class: 'mi-name' }, cfg.footer.label)) : null;
    menu.replaceChildren(...[input, list, footer && h('div', { class: 'menu-sep' }), footer].filter(Boolean));
    menu.setAttribute('aria-label', cfg.listLabel);
    const options = cfg.options();
    pk = { trigger, cfg, input, list, options, shown: [], active: -1, at: performance.now() };
    trigger.setAttribute('aria-expanded', 'true');

    input.addEventListener('input', () => filterPicker(true));
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActive(pk.active + (e.key === 'ArrowDown' ? 1 : -1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (pk.active >= 0) choose(pk.shown[pk.active].value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closePicker(true);
      } else if (e.key === 'Tab' && (e.shiftKey || !footer)) {
        e.preventDefault();
        closePicker(true);
      }
    });

    if (hasPopover) menu.showPopover(); else menu.classList.add('open');
    filterPicker(false);
    placePicker();
    input.focus();
    input.setSelectionRange(query.length, query.length);
  }

  // Every word typed must appear in the option (the sidebar search's rule). A step number typed on
  // its own goes straight to that step.
  function filterPicker(typed) {
    const { cfg, input, list, options } = pk;
    const q = input.value.trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    pk.shown = options.filter(o => {
      const hay = `${o.n || ''} ${o.title}`.toLowerCase();
      return words.every(w => hay.includes(w));
    });
    const check = on => h('span', { class: 'mi-check', 'aria-hidden': 'true' }, on ? icon('check') : null);
    list.replaceChildren(...(pk.shown.length ? pk.shown.map((o, k) => {
      const selected = o.value === cfg.value;
      const el = h('div', {
        class: 'picker-opt', role: 'option', id: `picker-opt-${k}`, 'aria-selected': selected ? 'true' : 'false', title: o.title,
        onmousedown(e) { e.preventDefault(); }, // keep focus in the filter box
        onmousemove() { if (pk && pk.active !== k) setActive(k, false); },
        onclick() { choose(o.value); },
      }, check(selected), o.n ? h('span', { class: 'picker-n' }, o.n) : null, h('span', { class: 'picker-t' }, o.title),
        o.meta ? h('span', { class: `picker-m${o.error ? ' error' : ''}` }, o.meta) : null);
      return el;
    }) : [h('p', { class: 'menu-note' }, options.length ? `No ${cfg.what} matches “${input.value.trim()}”.` : cfg.empty)]));
    let start = typed ? 0 : pk.shown.findIndex(o => o.value === cfg.value);
    if (typed && /^\d+$/.test(q)) start = Math.max(0, pk.shown.findIndex(o => o.n === q));
    pk.active = -1;
    setActive(pk.shown.length ? Math.max(0, start) : -1);
  }

  function setActive(k, scroll = true) {
    if (!pk) return;
    if (pk.shown.length) k = Math.max(0, Math.min(k, pk.shown.length - 1));
    const opts = pk.list.querySelectorAll('.picker-opt');
    opts.forEach((el, j) => el.classList.toggle('active', j === k));
    pk.active = pk.shown.length ? k : -1;
    if (pk.active >= 0) {
      pk.input.setAttribute('aria-activedescendant', `picker-opt-${k}`);
      if (scroll) opts[k].scrollIntoView({ block: 'nearest' });
    } else pk.input.removeAttribute('aria-activedescendant');
  }

  // Under the block row's bar (wide enough for it), or under a step number's own button.
  function placePicker() {
    if (!pk) return;
    const menu = $('#picker');
    const anchor = (pk.cfg.what === 'block' && pk.trigger.closest('.ref')) || pk.trigger;
    if (!anchor.isConnected) return closePicker(false);
    // As wide as its longest option needs, at least as wide as the bar (or 280 px), at most 380 px.
    const most = Math.min(380, innerWidth - 16);
    menu.style.width = 'max-content';
    menu.style.minWidth = `${Math.min(Math.max(anchor.getBoundingClientRect().width, 280), most)}px`;
    menu.style.maxWidth = `${most}px`;
    pk.list.style.maxHeight = '';
    placeMenu(menu, anchor, {
      fit(space) {
        const chrome = menu.offsetHeight - pk.list.offsetHeight;
        pk.list.style.maxHeight = `${Math.max(96, Math.min(320, space - chrome))}px`;
      },
    });
  }

  function choose(value) {
    const { cfg } = pk;
    closePicker(true);
    cfg.onPick(value);
  }

  // Closes the picker; refocus puts focus back on its trigger.
  function closePicker(refocus) {
    if (!pk) return;
    const { trigger } = pk;
    pk = null;
    const menu = $('#picker');
    if (hasPopover) { if (menu.matches(':popover-open')) menu.hidePopover(); } else menu.classList.remove('open');
    menu.replaceChildren();
    trigger.setAttribute('aria-expanded', 'false');
    if (refocus && trigger.isConnected) trigger.focus();
  }

  // ---------- step operations ----------

  const takenIds = item => new Set(item.steps.map(s => s.id));
  const snapshot = item => JSON.parse(JSON.stringify(item.steps));

  function focusStep(id) {
    requestAnimationFrame(() => {
      const el = document.querySelector(`#main [data-key="${id}:action"], #main .step[data-id="${id}"] .pick`);
      if (el) { el.focus(); el.scrollIntoView({ block: 'nearest' }); }
    });
  }

  function insertStep(item, index, type, extra) {
    const s = S.newStep(type, takenIds(item), extra);
    item.steps.splice(index, 0, s);
    touch(item);
    rerenderMain();
    focusStep(s.id);
    // A new block row opens its picker straight away (after focusStep has scrolled it into view).
    if (type === 'use') requestAnimationFrame(() => {
      const btn = document.querySelector(`#main .step[data-id="${CSS.escape(s.id)}"] .pick`);
      if (btn) btn.click();
    });
    return s;
  }

  function insertRepeat(item) {
    // Default to repeating the last two plain steps, which is the common case.
    const n = item.steps.length;
    const from = item.steps[Math.max(0, n - 2)].id, to = item.steps[n - 1].id;
    const s = insertStep(item, n, 'repeat', { from, to });
    state.expanded.add(s.id);
    rerenderMain();
  }

  function duplicateStep(item, i) {
    const copy = { ...item.steps[i], id: S.stepId(takenIds(item)) };
    item.steps.splice(i + 1, 0, copy);
    touch(item);
    rerenderMain();
    focusStep(copy.id);
  }

  function deleteSteps(item, ids) {
    const before = snapshot(item);
    const idx = id => item.steps.findIndex(s => s.id === id);
    // Shrink repeat ranges so they keep pointing at the steps that remain.
    for (const r of item.steps) {
      if (r.type !== 'repeat' || ids.includes(r.id)) continue;
      let a = idx(r.from), b = idx(r.to);
      if (a < 0 || b < 0) continue;
      while (a <= b && ids.includes(item.steps[a].id)) a++;
      while (b >= a && ids.includes(item.steps[b].id)) b--;
      if (a <= b) { r.from = item.steps[a].id; r.to = item.steps[b].id; }
    }
    item.steps = item.steps.filter(s => !ids.includes(s.id));
    ids.forEach(id => state.picked.delete(id));
    touch(item);
    rerenderMain();
    toast(`Deleted ${plural(ids.length, 'step')}`, { label: 'Undo', run() { item.steps = before; touch(item); rerenderMain(); } });
  }

  function moveStep(item, id, toIndex) {
    const i = item.steps.findIndex(s => s.id === id);
    if (i < 0) return;
    const [s] = item.steps.splice(i, 1);
    item.steps.splice(toIndex > i ? toIndex - 1 : toIndex, 0, s);
    touch(item);
    rerenderMain();
  }

  function stepKeys(e, item, s) {
    const i = item.steps.indexOf(s);
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      insertStep(item, i + 1, 'action');
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const to = e.key === 'ArrowUp' ? i - 1 : i + 2;
      if (to >= 0 && to <= item.steps.length) moveStep(item, s.id, to);
    }
  }

  function pickStep(item, s, e) {
    if (e.shiftKey && state.anchor) {
      const a = item.steps.findIndex(o => o.id === state.anchor), b = item.steps.indexOf(s);
      if (a >= 0) {
        state.picked.clear();
        item.steps.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(o => state.picked.add(o.id));
      }
    } else {
      state.picked.has(s.id) ? state.picked.delete(s.id) : state.picked.add(s.id);
      state.anchor = s.id;
    }
    rerenderMain();
  }

  async function makeBlock(c) {
    const picked = c.steps.filter(s => state.picked.has(s.id));
    const ids = picked.map(s => s.id);
    const r = await ask({
      title: 'Make a reusable block',
      body: `The ${plural(picked.length, 'selected step')} move into a new block, and this test case uses the block in their place. Other test cases can then use it too.`,
      input: { placeholder: 'Block name, e.g. Log in as an employee' },
      buttons: [{ label: 'Cancel' }, { label: 'Create block', value: 'ok', primary: true }],
    });
    if (!r || !r.text.trim()) return;
    const before = snapshot(c);
    const id = S.uniqueSlug(r.text, usedIds(P().blocks));
    const block = { kind: 'block', id, title: r.text.trim(), description: '', steps: picked.map(s => ({ id: s.id, type: 'action', action: s.action, expected: s.expected })) };
    P().blocks[id] = block;
    const first = c.steps.findIndex(s => state.picked.has(s.id));
    const use = S.newStep('use', takenIds(c), { block: id });
    for (const s of c.steps) if (s.type === 'repeat') {
      if (ids.includes(s.from)) s.from = use.id;
      if (ids.includes(s.to)) s.to = use.id;
    }
    c.steps = c.steps.filter(s => !state.picked.has(s.id));
    c.steps.splice(first, 0, use);
    state.picked.clear();
    touch(block, c);
    renderAll();
    toast(`Created block “${block.title}”`, {
      label: 'Undo',
      run() { c.steps = before; delete P().blocks[id]; state.deleted.add(`blocks/${id}.md`); touch(c); renderAll(); },
    });
  }

  function repeatPicked(c) {
    const idx = c.steps.map((s, i) => (state.picked.has(s.id) ? i : -1)).filter(i => i >= 0);
    const from = c.steps[idx[0]].id, to = c.steps[idx[idx.length - 1]].id;
    state.picked.clear();
    const s = insertStep(c, c.steps.length, 'repeat', { from, to });
    state.expanded.add(s.id);
    rerenderMain();
  }

  // ---------- case and block operations ----------

  async function newCaseDialog() {
    const cur = currentItem();
    const suite = cur && cur.kind === 'case' ? cur.suite : '';
    const suiteInput = h('input', { class: 'field', value: suite, placeholder: 'Suite (optional)', list: 'suite-list-dlg' });
    const r = await ask({
      title: 'New test case',
      input: { placeholder: 'Title, e.g. Report over $500 requires approval' },
      extra: [suiteInput, h('datalist', { id: 'suite-list-dlg' }, [...new Set(Object.values(P().cases).map(o => o.suite).filter(Boolean))].map(s => h('option', { value: s })))],
      buttons: [{ label: 'Cancel' }, { label: 'Create', value: 'ok', primary: true }],
    });
    if (!r || !r.text.trim()) return;
    const id = S.uniqueSlug(r.text, usedIds(P().cases));
    const c = S.parseCase(id, '');
    c.title = r.text.trim();
    c.suite = suiteInput.value.trim();
    c.steps = [S.newStep('action', new Set())];
    P().cases[id] = c;
    touch(c);
    select({ kind: 'case', id });
    focusStep(c.steps[0].id);
  }

  async function newBlockDialog() {
    const r = await ask({
      title: 'New step block',
      body: 'A block is a set of steps you can drop into any test case, like ADO Shared Steps. Tip: you can also select steps in a test case and choose “Make reusable block”.',
      input: { placeholder: 'Block name, e.g. Log in as an employee' },
      buttons: [{ label: 'Cancel' }, { label: 'Create', value: 'ok', primary: true }],
    });
    if (!r || !r.text.trim()) return;
    const id = S.uniqueSlug(r.text, usedIds(P().blocks));
    const b = { kind: 'block', id, title: r.text.trim(), description: '', steps: [S.newStep('action', new Set())] };
    P().blocks[id] = b;
    touch(b);
    select({ kind: 'block', id });
    focusStep(b.steps[0].id);
  }

  // ADO's rich text, through an inert document, into the Markdown Stepwise keeps. Stepwise sends
  // preconditions at the end of the description under "**Preconditions:**"; they're split back out.
  function adoToMarkdown(d) {
    const md = html => (html ? domToInline(new DOMParser().parseFromString(html, 'text/html').body).trim() : '');
    let description = md(d.description), preconditions = '';
    const pre = description.match(/(?:^|\n)[ \t]*\*\*Preconditions:\*\*[ \t]*(?:\n|$)/);
    if (pre) {
      preconditions = description.slice(pre.index + pre[0].length).trim();
      description = description.slice(0, pre.index).trim();
    }
    return { ...d, description, preconditions, steps: d.steps.map(s => ({ action: md(s.action), expected: md(s.expected) })) };
  }

  // A Test Case the browser extension copied from ADO becomes a case here, with its ADO ID so later
  // exports update it. One already here (same ADO ID) is updated from it, after you've seen what
  // changes. A case with the same title and no ADO ID is probably where it came from (sent with the
  // extension, then saved in ADO), so linking it is offered first.
  // `show: false` (sent from the browser without Stepwise asking for it) adds the case without
  // opening it, so what you're working on here stays in front of you.
  const normTitle = t => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const titleSource = title => Object.values(P().cases).find(o => !String(o.ado_id || '').trim() && normTitle(o.title) === normTitle(title));
  async function importAdoCase(d, { show = true } = {}) {
    const existing = Object.values(P().cases).find(o => String(o.ado_id) === d.ado_id);
    if (existing) return updateFromAdo(existing, adoToMarkdown(d));
    const source = titleSource(d.title);
    if (source) {
      const r = await ask({
        title: 'Link to the case it came from?',
        body: `“${source.title}” is already here without an ADO ID. Linking gives it ID ${d.ado_id}, so later exports update that work item. Its steps here aren’t changed.`,
        buttons: [{ label: 'Cancel' }, { label: 'Add as a new case', value: 'new' }, { label: `Link to ADO ${d.ado_id}`, value: 'link', primary: true }],
      });
      if (!r) return;
      if (r === 'link') {
        source.ado_id = d.ado_id;
        touch(source);
        select({ kind: 'case', id: source.id });
        return toast(`Linked “${source.title}” to ADO ${d.ado_id}.`);
      }
    }
    const { description, preconditions, steps } = adoToMarkdown(d);
    const id = S.uniqueSlug(d.title || `ado ${d.ado_id}`, usedIds(P().cases));
    const c = S.parseCase(id, '');
    const cur = currentItem();
    Object.assign(c, {
      title: d.title, ado_id: d.ado_id, area: d.area, priority: d.priority, state: d.state, assigned: d.assigned,
      tags: d.tags, description, preconditions, suite: cur && cur.kind === 'case' ? cur.suite : '',
    });
    const taken = new Set();
    c.steps = steps.map(s => {
      const step = S.newStep('action', taken, { action: s.action, expected: s.expected });
      taken.add(step.id);
      return step;
    });
    if (!c.steps.length) c.steps = [S.newStep('action', taken)];
    P().cases[id] = c;
    touch(c);
    const n = d.steps.length;
    if (show) {
      select({ kind: 'case', id });
      return toast(`Added ADO ${d.ado_id} with ${plural(n, 'step')}.`);
    }
    renderSide();
    toast(`Added ADO #${d.ado_id} with ${plural(n, 'step')}.`, { label: 'Show', run: () => select({ kind: 'case', id }) }, 9000);
  }

  // A Test Case the extension sent over the direct connection: what happens to it, said at once
  // (the reply can't wait for you), then done. `fetched`: Stepwise asked for it (Get from ADO), so
  // Stepwise comes to the front with it; otherwise only a question or a review brings it forward.
  function takeAdoCase(d, { fetched } = {}) {
    const existing = Object.values(P().cases).find(o => String(o.ado_id || '').trim() === d.ado_id);
    if (existing && S.compareAdoCase(P(), existing, adoToMarkdown(d), state.exportOpts).same) {
      if (fetched) { select({ kind: 'case', id: existing.id }); front(); }
      toast(`Already matches ADO #${d.ado_id}.`, currentItem() === existing ? null : { label: 'Show', run: () => select({ kind: 'case', id: existing.id }) });
      return 'same';
    }
    const result = existing ? 'review' : titleSource(d.title) ? 'asked' : 'added';
    if (result === 'added') {
      importAdoCase(d, { show: !!fetched });
      if (fetched) front();
      return result;
    }
    front();
    whenNoDialog().then(() => importAdoCase(d));
    return result;
  }

  // A case pasted from ADO that's already here: compare it with what Stepwise sends and offer to
  // take ADO's changes. Rows from a block or a repeat can't be written back, so they're listed.
  async function updateFromAdo(c, ado) {
    if (currentItem() !== c) select({ kind: 'case', id: c.id });
    const id = ado.ado_id;
    const diff = S.compareAdoCase(P(), c, ado, state.exportOpts);
    if (diff.same) return toast(`Already matches ADO #${id}.`);
    const summary = S.summarizeAdoChanges(diff);
    const skipped = diff.steps.filter(d => !d.apply);
    const n = d => `Step ${d.index + 1}`;
    const what = d => (d.change === 'removed' ? 'removed in ADO' : 'changed in ADO');
    const skippedRow = d => h('li', {},
      d.why === 'block' ? [`${n(d)} ${what(d)} inside the block “${d.blockTitle}” — not applied. `,
        P().blocks[d.block] ? h('button', { class: 'link', type: 'button', onclick() { $('#dialog').close(); openBlockFrom(d.block, c, d.src); } }, 'Open block') : null]
        : d.why === 'repeat' ? `${n(d)} ${what(d)}, part of a repeat — not applied.`
          : d.why === 'referenced' ? `${n(d)} removed in ADO, but a “Repeat steps” here starts or ends at it — not applied.`
            : `${n(d)} ${what(d)}, but here it’s a broken reference — not applied.`);
    // Show changes: the case file before and after, the same view as for outside changes.
    const after = S.applyAdoChanges(P(), JSON.parse(JSON.stringify(c)), diff);
    const changes = h('div', { class: 'ado-changes', hidden: true }, renderDiff(S.diffLines(serialize(c), serialize(after))));
    const r = await ask({
      title: diff.applicable ? `Update “${c.title || 'Untitled test case'}” from ADO #${id}?` : `Nothing to update from ADO #${id}`,
      body: h('div', {},
        summary.length ? h('p', { class: 'ado-summary' }, summary.join(' · ')) : h('p', {}, `“${c.title || 'Untitled test case'}” differs from ADO #${id} only where Stepwise can’t write ADO’s changes back:`),
        skipped.length ? h('ul', { class: 'ado-skipped' }, skipped.map(skippedRow)) : null,
        diff.applicable ? changes : null),
      buttons: diff.applicable
        ? [{ label: 'Cancel' }, {
          label: 'Show changes',
          run(e) {
            changes.hidden = !changes.hidden;
            e.currentTarget.textContent = changes.hidden ? 'Show changes' : 'Hide changes';
          },
        }, { label: 'Update', value: 'ok', primary: true }]
        : [{ label: 'Close', value: null, primary: true }],
    });
    if (r !== 'ok') return;
    const before = JSON.parse(JSON.stringify(c));
    S.applyAdoChanges(P(), c, diff);
    touch(c);
    renderAll();
    toast(`Updated from ADO #${id}.`, {
      label: 'Undo',
      run() {
        for (const k of Object.keys(c)) delete c[k];
        Object.assign(c, before);
        touch(c);
        renderAll();
        toast('Undone.');
      },
    }, 10000);
  }

  // A case sent from here was saved in ADO: link the case it names. Said at once, as a result for
  // the extension: 'linked', 'already', 'asked' (a question is showing here) or 'not-found'.
  // `direct`: the ID came over the direct connection while you're likely still in the browser, so
  // what's open here stays open and Stepwise only comes forward for a question.
  function linkSaved(r, { direct } = {}) {
    const id = r.ado_id;
    const c = P().cases[r.file];
    const holder = Object.values(P().cases).find(o => o !== c && String(o.ado_id || '').trim() === id);
    const name = o => o.title || o.id;
    const showIt = o => (currentItem() === o ? null : { label: 'Show', run: () => select({ kind: 'case', id: o.id }) });
    const link = o => {
      o.ado_id = id;
      touch(o);
      stopWaiting(o, true);
      endSend(o, true);
      if (!direct) {
        select({ kind: 'case', id: o.id });
        return toast(`Linked “${name(o)}” to ADO #${id}.`);
      }
      if (currentItem() === o) {
        const input = $('#panel [data-key="ado_id"]');
        if (input) input.value = id;
      }
      refreshAdoStatus(o);
      renderSide();
      toast(currentItem() === o ? `Linked to ADO #${id}.` : `Linked “${name(o)}” to ADO #${id}.`, showIt(o));
    };
    const later = run => { if (direct) front(); whenNoDialog().then(run); return 'asked'; };
    if (c && String(c.ado_id || '').trim() === id) {
      const updated = direct && state.sends.get(c.id)?.update;
      endSend(c, true);
      refreshAdoStatus(c);
      if (!direct && currentItem() !== c) select({ kind: 'case', id: c.id });
      toast(updated ? `ADO #${id} updated.` : `Already linked to ADO #${id}.`, direct ? showIt(c) : null);
      return 'already';
    }
    if (holder) {
      toast(`ADO #${id} is already linked to “${name(holder)}”.`, { label: 'Open it', run: () => select({ kind: 'case', id: holder.id }) }, 9000);
      if (direct) front();
      return 'asked';
    }
    if (c && String(c.ado_id || '').trim()) {
      const was = String(c.ado_id).trim();
      return later(async () => {
        const a = await ask({
          title: `“${name(c)}” is linked to ADO #${was}. Link it to #${id} instead?`,
          body: `The extension says this case was just saved in ADO as #${id}. Linking it to #${id} means Send to ADO updates that work item from now on.`,
          buttons: [{ label: `Keep #${was}`, value: null }, { label: `Link to #${id}`, value: 'link', primary: true }],
        });
        if (a === 'link') link(c);
      });
    }
    if (c) { link(c); return 'linked'; }
    // The case it names is gone or was renamed: try its title, as for a pasted ADO case.
    const source = r.title && titleSource(r.title);
    if (!source) {
      if (direct) {
        toast(`The case saved as ADO #${id} isn’t in Stepwise any more.`, { label: 'Get it from ADO', run: () => getFromAdo(id) }, 12000);
      } else {
        toast(`Couldn’t find “${r.title || r.file}” here, so ADO #${id} wasn’t linked to anything. Type the ID into its case’s details.`, null, 8000);
      }
      return 'not-found';
    }
    return later(async () => {
      const a = await ask({
        title: 'Link to the case it came from?',
        body: `“${source.title}” is here without an ADO ID. Linking gives it ID ${id}, so Send to ADO updates that work item from now on. Its steps here aren’t changed.`,
        buttons: [{ label: 'Cancel' }, { label: `Link to ADO ${id}`, value: 'link', primary: true }],
      });
      if (a === 'link') link(source);
    });
  }
  // The receipt the extension put on the clipboard (copy and paste).
  const onReceipt = r => linkSaved(r);

  // Get a case from ADO by its ID or link: Stepwise opens the work item with a ticket, and the
  // extension there reads it and sends it back (answerBridge, 'ado-case'). With copy and paste,
  // the paste box instead.
  async function getFromAdoDialog() {
    if (!state.conn) await loadConnection();
    if (!directActive()) return pasteFromAdoDialog();
    const error = h('p', { class: 'field-error', role: 'alert' });
    let id = null;
    const r = await ask({
      title: 'Get a case from ADO',
      body: `Type a Test Case’s ID, or paste a link to it. Stepwise opens it in ${sendBrowser()}, and the extension sends it here. Nothing in ADO is changed.`,
      input: { placeholder: 'e.g. 1001, or a link to the work item' },
      extra: [error],
      buttons: [{ label: 'Cancel' }, { label: 'Get', value: 'ok', primary: true }],
      validate(v) {
        id = S.workItemId(v);
        error.textContent = id ? '' : v.trim() ? 'That isn’t a work item ID or a link to one.' : 'Type the ID, or paste the link.';
        return !!id;
      },
    });
    if (r) getFromAdo(id);
  }

  // Also Get changes from ADO #N, for a linked case: what comes back goes through the same review.
  async function getFromAdo(id) {
    if (!state.conn) await loadConnection();
    if (!directActive()) return pasteFromAdoDialog();
    let base = safeBaseUrl(P().settings.adoBaseUrl);
    if (!base) base = await askAdoBase();
    if (!base) return toast('Add your ADO project address first, so Stepwise knows where to open it.', { label: 'Browser connection…', run: setupDialog }, 8000);
    const ticket = state.tickets.make({ mode: 'get', ado_id: id, folder: folderKey() });
    const note = await openWeb(`${adoUrl(id)}#stepwise=${ticket}`, true);
    if (note == null) { state.tickets.drop(ticket); return; }
    const b = note ? 'your browser' : sendBrowser();
    toast(`${note ? note + ' ' : ''}Opening ADO #${id} in ${b}…`, null, 6000);
    const t = state.tickets.get(ticket);
    t.timer = setTimeout(() => {
      if (!t.used) toast(`Opened ADO #${id} in ${b}, but the extension didn’t answer.`, { label: 'Check the connection', run: setupDialog }, 12000);
    }, ANSWER_MS);
  }

  // For when ⌘V with nothing focused doesn't reach the window: a box to paste into.
  async function pasteFromAdoDialog() {
    const box = h('textarea', { class: 'field', rows: 3, 'data-ado-paste': '', placeholder: `Press ${isMac ? '⌘V' : 'Ctrl+V'} here` });
    const note = h('p', { class: 'help', role: 'status' });
    box.addEventListener('paste', e => {
      // An ADO test case is taken by the window's paste handler before this runs.
      e.preventDefault();
      note.textContent = 'That isn’t a test case copied with the Stepwise extension. In ADO, click Copy for Stepwise first.';
    });
    box.addEventListener('keydown', e => { if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) e.preventDefault(); });
    setTimeout(() => box.focus(), 0);
    await ask({
      title: 'Paste a test case from ADO',
      body: 'In ADO, open a saved Test Case and click Copy for Stepwise (needs the Stepwise browser extension). Then paste it here. You can also paste it anywhere in this window.',
      extra: [box, note],
      buttons: [{ label: 'Cancel' }],
    });
  }

  function duplicateCase(c) {
    const id = S.uniqueSlug(c.title + ' copy', usedIds(P().cases));
    const copy = JSON.parse(JSON.stringify(c));
    Object.assign(copy, { id, title: `${c.title} (copy)`, ado_id: '', related: [], state: 'Design' });
    P().cases[id] = copy;
    touch(copy);
    select({ kind: 'case', id });
    toast('Duplicated. Rename it and change what’s different.');
  }

  async function deleteCase(c) {
    const r = await ask({
      title: `Delete “${c.title || 'Untitled test case'}”?`,
      body: `${state.mode === 'folder' ? `This deletes cases/${c.id}.md from the folder. It doesn't touch anything in Azure DevOps.` : 'This removes it from the demo project.'}${runOf(c.id) ? ' The run you haven’t finished goes too.' : ''}${state.mode === 'folder' && runsOf(c.id).length ? ' Its finished runs stay in runs/.' : ''}`,
      buttons: [{ label: 'Cancel' }, { label: 'Delete', value: 'ok', primary: true }],
    });
    if (!r) return;
    for (const o of Object.values(P().cases)) if (o.related.includes(c.id)) { o.related = o.related.filter(x => x !== c.id); touch(o); }
    delete P().cases[c.id];
    dropRun(c.id);
    state.deleted.add(pathOf(c));
    touch('settings');
    selectFirst();
    renderAll();
  }

  async function deleteBlock(b) {
    const r = await ask({
      title: `Delete block “${b.title}”?`,
      body: 'No test cases use it, so nothing else changes.',
      buttons: [{ label: 'Cancel' }, { label: 'Delete', value: 'ok', primary: true }],
    });
    if (!r) return;
    delete P().blocks[b.id];
    state.deleted.add(pathOf(b));
    touch('settings');
    selectFirst();
    renderAll();
  }

  function setRelated(a, b, on) {
    const link = (x, y) => { if (on && !x.related.includes(y.id)) x.related.push(y.id); if (!on) x.related = x.related.filter(r => r !== y.id); };
    link(a, b);
    link(b, a);
    touch(a, b);
  }

  // ---------- test runs ----------
  // Going through a case step by step and recording how each one went. A run keeps its own copy of
  // the steps from when it started. Until you save it, it's kept here on this computer (so you can
  // stop and carry on later); saving writes it to runs/ in the folder. The demo's runs stay in the app.

  const runKey = () => (state.mode === 'folder' ? state.root : 'demo');
  const runOf = id => (id && state.running[runKey()]?.[id]) || null;
  const openRun = () => (state.sel?.kind === 'run' ? runOf(state.sel.id) : null);
  const runsOf = id => state.runs.filter(r => r.case === id);
  const saveRunning = () => LS.set('sw.running', state.running);
  function dropRun(id) {
    if (!runOf(id)) return;
    delete state.running[runKey()][id];
    saveRunning();
  }
  // The case a page is about, for the sidebar.
  function caseOf(sel) {
    if (sel.kind === 'case' || sel.kind === 'run') return sel.id;
    return sel.kind === 'result' ? state.runs.find(r => r.path === sel.path)?.case : null;
  }

  // Reads the folder's finished runs. True if they changed since last time.
  let runFiles = '{}';
  async function loadRuns() {
    const key = runKey();
    let files = {};
    try {
      files = (state.mode === 'folder' ? await invoke('load_runs') : LS.get('sw.demoRuns', null)) || {};
    } catch (e) {
      console.error(e);
    }
    if (key !== runKey()) return false; // you switched folders meanwhile
    const text = JSON.stringify(files);
    const changed = text !== runFiles;
    runFiles = text;
    const at = r => new Date(r.started).getTime() || 0;
    if (changed) state.runs = Object.entries(files).map(([path, body]) => S.parseRun(path, body)).sort((a, b) => at(b) - at(a) || b.path.localeCompare(a.path));
    return changed;
  }
  // Runs saved elsewhere (a teammate's, through git or a shared drive) show up when you come back to the window.
  async function refreshRuns() {
    if (state.mode !== 'folder' || !(await loadRuns())) return;
    const kind = state.sel?.kind, item = currentItem();
    if (kind === 'result' && !canOpen(state.sel)) selectFirst();
    if (kind === 'result' || kind === 'coverage') return renderAll();
    if (item?.kind === 'case') $('#last-run')?.replaceWith(lastRun(item));
    if (!$('#panel').contains(document.activeElement)) renderPanel();
  }

  const runDate = r => {
    const d = new Date(r.started);
    return isNaN(d) ? 'Date unknown' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  };
  const runAgo = r => (isNaN(new Date(r.started)) ? '' : ago(new Date(r.started).getTime()));
  const openResult = r => select({ kind: 'result', path: r.path });
  const countsText = steps => {
    const n = S.runCounts(steps);
    return [n.passed && `${n.passed} passed`, n.failed && `${n.failed} failed`, n.skipped && `${n.skipped} skipped`, n.left && `${n.left} not run`].filter(Boolean).join(', ');
  };

  // Under a case's title: the run in progress, or how the last one went.
  function lastRun(c) {
    const now = runOf(c.id), last = runsOf(c.id)[0];
    if (now) return h('span', { class: 'tag', id: 'last-run' }, `Run in progress, ${now.steps.filter(s => s.result).length} of ${now.steps.length} steps done`);
    if (!last) return h('span', { id: 'last-run', hidden: true });
    return h('button', { class: 'tag run-tag', id: 'last-run', type: 'button', title: `Open this run from ${runDate(last)}`, onclick: () => openResult(last) },
      resultIcon(last.result, true), last.result ? `Last run ${last.result} ${runAgo(last)}`.trim() : `Last run ${runAgo(last)}`.trim());
  }
  // On the coverage page: how the case's last run went.
  function runMark(c) {
    const last = runsOf(c.id)[0];
    return h('span', { class: 'cov-run', title: last ? `Last run ${runDate(last)}` : null }, last ? [resultIcon(last.result, true), `${RESULT_NAMES[last.result] || 'Run'} ${runAgo(last)}`.trim()] : 'Not run yet');
  }
  // On the Details tab.
  function renderRuns(c) {
    const list = runsOf(c.id);
    const all = state.allRuns === c.id;
    return h('div', { class: 'psec' },
      h('h3', {}, 'Test runs'),
      list.length ? (all ? list : list.slice(0, 4)).map(r => h('div', { class: 'lrow run-row' },
        resultIcon(r.result),
        h('button', { class: 'link t', type: 'button', onclick: () => openResult(r) }, runDate(r)),
        r.environment ? h('span', { class: 'count run-env', title: r.environment }, r.environment) : null))
        : h('p', { class: 'help' }, 'Not run yet. Choose “Run test” at the top of the case to go through its steps and record how they went.'),
      list.length > 4 && !all ? h('button', { class: 'link', type: 'button', onclick() { state.allRuns = c.id; renderPanel(); } }, `Show all ${list.length} runs`) : null);
  }

  async function startRun(c) {
    if (state.copyMode) await setCopyMode(false);
    if (!runOf(c.id) && !newRun(c)) return;
    select({ kind: 'run', id: c.id });
    showStep('auto');
  }
  function newRun(c) {
    const steps = S.runSteps(P(), c);
    if (!steps.length) { toast('Add some steps first, then run them.'); return null; }
    const run = {
      case: c.id, title: c.title, ado_id: String(c.ado_id || '').trim(), preconditions: c.preconditions,
      started: S.localTime(new Date()), at: 0, finishing: false, result: '', environment: '', notes: '', steps,
    };
    (state.running[runKey()] ||= {})[c.id] = run;
    saveRunning();
    return run;
  }
  // Whether the case has been edited since the run copied its steps.
  function runOutdated(run) {
    const c = P().cases[run.case];
    if (!c) return false;
    const text = (pre, steps) => JSON.stringify([pre, steps.map(s => [s.action, s.expected, s.group?.label || ''])]);
    return text(run.preconditions, run.steps) !== text(c.preconditions, S.runSteps(P(), c));
  }

  // Puts the current step in view and the focus on `focus` (a data-key).
  function showStep(behavior = 'smooth', focus = 'run-pass') {
    const el = $('#main .run-step.now');
    if (!el) return;
    document.querySelector(`#main [data-key="${focus}"]`)?.focus({ preventScroll: true });
    // The first step stays under the preconditions, which are what you need to read first.
    if (openRun()?.at === 0 && behavior === 'auto') return;
    el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : behavior });
  }
  function goToStep(run, i, focus) {
    if (i < 0 || i >= run.steps.length) return;
    run.at = i;
    run.finishing = false;
    run.noting = false;
    saveRunning();
    rerenderMain();
    showStep('smooth', focus);
  }
  // On to the next step without a result, or to the end once they all have one.
  function nextStep(run) {
    let i = run.steps.findIndex((s, k) => k > run.at && !s.result);
    if (i < 0) i = run.steps.findIndex(s => !s.result);
    if (i < 0) return finishRun(run);
    goToStep(run, i);
  }
  function setResult(run, result) {
    const s = run.steps[run.at];
    s.result = result;
    run.result = ''; // what you chose for the whole run was about the old results
    if (result !== 'failed') { nextStep(run); return; }
    // A failure stays put, to say what happened.
    saveRunning();
    rerenderMain();
    showStep('smooth', 'run-note');
  }
  function finishRun(run) {
    run.finishing = true;
    saveRunning();
    renderMain();
    $('#main').scrollTop = 0;
    ($('#main .outcome input:checked') || $('#main .outcome input'))?.focus();
  }
  async function discardRun(run) {
    if (run.steps.some(s => s.result || s.note)) {
      const r = await ask({
        title: 'Discard this run?',
        body: 'The results and notes you’ve recorded are deleted. The test case itself doesn’t change.',
        buttons: [{ label: 'Keep it' }, { label: 'Discard run', value: 'ok', primary: true }],
      });
      if (!r) return;
    }
    dropRun(run.case);
    leaveRun(run);
  }
  async function restartRun(run) {
    if (run.steps.some(s => s.result || s.note)) {
      const r = await ask({
        title: 'Start this run again?',
        body: 'You’ll get the case’s steps as they are now. The results and notes you’ve recorded so far are deleted.',
        buttons: [{ label: 'Keep going' }, { label: 'Start again', value: 'ok', primary: true }],
      });
      if (!r) return;
    }
    if (newRun(P().cases[run.case])) { renderMain(); $('#main').scrollTop = 0; showStep('auto'); }
  }
  function leaveRun(run) {
    if (P().cases[run.case]) return select({ kind: 'case', id: run.case });
    selectFirst();
    renderAll();
  }

  let savingRun = false;
  async function saveRun(run) {
    const result = run.result || S.runOutcome(run.steps);
    if (!result || savingRun) return;
    savingRun = true;
    const done = { ...run, result, finished: S.localTime(new Date()) };
    const name = S.runName(done), text = S.writeRun(done);
    try {
      let path;
      if (state.mode === 'folder') path = await invoke('save_run', { name, text });
      else {
        const files = LS.get('sw.demoRuns', null) || {};
        for (let n = 1; !path || files[path]; n++) path = `runs/${name}${n > 1 ? `-${n}` : ''}.md`;
        LS.set('sw.demoRuns', { ...files, [path]: text });
      }
      dropRun(run.case);
      await loadRuns();
      openResult({ path });
      toast(state.mode === 'folder' ? `Run saved in ${path}` : 'Run saved');
    } catch (e) {
      toast(`Couldn’t save the run: ${e}. It’s still here, so you can try again.`, null, 8000);
    } finally {
      savingRun = false;
    }
  }
  async function deleteResult(run) {
    const r = await ask({
      title: 'Delete this run?',
      body: state.mode === 'folder' ? `This deletes ${run.path} from the folder. The test case doesn’t change.` : 'The test case doesn’t change.',
      buttons: [{ label: 'Cancel' }, { label: 'Delete', value: 'ok', primary: true }],
    });
    if (!r) return;
    try {
      if (state.mode === 'folder') await invoke('remove_run', { path: run.path });
      else {
        const files = LS.get('sw.demoRuns', null) || {};
        delete files[run.path];
        LS.set('sw.demoRuns', files);
      }
    } catch (e) {
      return toast(`Couldn’t delete the run: ${e}`);
    }
    await loadRuns();
    leaveRun(run);
  }

  // Keep on top, for running with Stepwise beside the app you're testing. Only while a run is open.
  state.runOnTop = LS.get('sw.runOnTop', false);
  let pinning = false;
  async function syncRunOnTop() {
    const want = !!openRun() && state.runOnTop;
    if (state.copyMode || pinning || !!state.onTop === want) return;
    pinning = true;
    await applyOnTop(want);
    pinning = false;
    if (want && !state.onTop) state.runOnTop = false; // not possible here (it said why)
    syncPin();
  }
  function syncPin() { $('#main .run-pin')?.setAttribute('aria-pressed', String(!!state.runOnTop)); }

  // A run's steps, the same table as the editor: what you do, what you should see, and how it went.
  // `run` is the run in progress; without it the rows only show results.
  function runTable(steps, run) {
    return h('section', { class: 'run-table', 'aria-label': 'Steps' },
      h('div', { class: 'colhead' }, h('span', { class: 'sr-only' }, 'Step'), h('span', { class: 'ch-action' }, 'Action'), h('span', { class: 'ch-expected' }, 'Expected result')),
      h('ol', { class: 'run-list' }, steps.map((s, i) => runRow(s, i, run))));
  }
  function runRow(s, i, run) {
    const now = !!run && run.at === i;
    const g = s.group;
    return h('li', {
      class: `run-step ${s.result || 'none'}${g ? ` in-${g.kind === 'repeat' ? 'repeat' : 'block'}` : ''}${now ? ' now' : ''}${run ? ' live' : ''}`, 'aria-current': now ? 'step' : null,
      onclick: run && !now ? () => { if (getSelection().isCollapsed) goToStep(run, i); } : null,
    },
      g && g.n === 1 ? h('div', { class: `run-group ${g.kind}` }, icon(g.kind), h('span', {}, g.kind === 'repeat' ? `Repeat ${g.label}` : g.label)) : null,
      h('div', { class: 'run-cells' },
        run ? h('button', { class: 'num', type: 'button', 'aria-label': `Go to step ${i + 1}`, onclick(e) { e.stopPropagation(); goToStep(run, i); } }, i + 1) : h('span', { class: 'num' }, i + 1),
        s.action ? richText(s.action, 'div', { class: 'run-do', id: now ? 'run-now' : null }) : h('div', { class: 'run-do none' }, 'No action'),
        s.expected ? richText(s.expected, 'div', { class: 'run-see' }) : h('div', { class: 'run-see none' }, 'No expected result'),
        h('span', { class: 'run-res' }, s.result || !run ? resultIcon(s.result) : null)),
      now ? runNote(run, s) : s.note ? h('p', { class: 'run-said' }, s.note) : null);
  }
  function runNote(run, s) {
    if (!s.result && !s.note && !run.noting) {
      return h('div', { class: 'run-note' }, h('button', { class: 'link', type: 'button', title: 'N', onclick: () => openNote(run) }, 'Add a note'));
    }
    return h('div', { class: 'run-note' },
      h('textarea', {
        class: 'field', rows: '2', value: s.note, 'data-key': 'run-note', 'aria-label': 'Note about this step',
        placeholder: s.result === 'failed' ? 'What happened instead?' : 'Note',
        oninput(e) { s.note = e.target.value; saveRunning(); },
        onkeydown(e) {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (s.result && !e.repeat) nextStep(run); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); $('#main [data-key="run-pass"]')?.focus(); }
        },
      }),
      s.result ? h('button', { class: 'btn primary', type: 'button', 'data-key': 'run-next', onclick: () => nextStep(run) }, 'Next step', h('kbd', {}, `${MOD}↵`)) : null);
  }
  function openNote(run) {
    run.noting = true;
    rerenderMain();
    showStep('smooth', 'run-note');
  }

  const runBar = steps => h('div', { class: 'run-progress', role: 'img', 'aria-label': countsText(steps) }, steps.map(s => h('i', { class: s.result || 'none' })));

  function renderRun(run) {
    const edited = runOutdated(run);
    return h('div', { class: 'doc run' },
      h('div', { class: 'run-top' }, h('div', { class: 'doc-head' },
        h('span', { class: 'crumb still run' }, icon('play'), 'Test run'),
        h('div', { class: 'acts' },
          h('button', { class: 'icon-btn run-pin', type: 'button', title: 'Keep Stepwise on top of other windows during a run', 'aria-label': 'Keep Stepwise on top of other windows during a run', 'aria-pressed': String(!!state.runOnTop), onclick() { state.runOnTop = !state.runOnTop; LS.set('sw.runOnTop', state.runOnTop); syncPin(); syncRunOnTop(); } }, icon('pin')),
          iconBtn('trash', 'Discard this run', () => discardRun(run), 'danger'),
          h('button', { class: 'btn small', type: 'button', title: 'Go back to the test case. The run waits there for you', onclick: () => leaveRun(run) }, 'Pause'),
          h('button', { class: 'btn small', type: 'button', title: 'Stop here and record how the run went', onclick: () => finishRun(run) }, 'Finish'))),
        runBar(run.steps)),
      h('h1', { class: 'page-title' }, run.title || 'Untitled test case'),
      edited ? h('p', { class: 'run-edited' }, 'The test case has changed since you started. This run still has the steps from before. ',
        h('button', { class: 'link', type: 'button', onclick: () => restartRun(run) }, 'Start again with the new steps')) : null,
      run.preconditions.trim() ? h('div', { class: 'run-before' }, h('h2', {}, 'Before you start'), richText(run.preconditions, 'div')) : null,
      runTable(run.steps, run));
  }

  // Pinned to the bottom of the window, so the buttons stay under the pointer from step to step.
  function renderRunBar(run) {
    const s = run.steps[run.at];
    const act = (result, label, key, cls = '') => h('button', {
      class: `btn run-act ${result} ${cls}`, type: 'button', 'data-key': `run-${{ passed: 'pass', failed: 'fail', skipped: 'skip' }[result]}`,
      'aria-pressed': String(s.result === result), 'aria-describedby': 'run-now', title: { passed: 'The expected result is what you saw', failed: 'Something else happened', skipped: 'You couldn’t or didn’t need to do this step' }[result],
      onclick: () => setResult(run, result),
    }, label, h('kbd', {}, key));
    return h('div', {
      class: 'runbar', role: 'group', 'aria-label': 'How did this step go?',
      onkeydown(e) { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); }, // holding Enter must not pass every step
    },
      h('button', { class: 'icon-btn', type: 'button', title: 'Previous step (↑)', 'aria-label': 'Previous step', 'aria-disabled': run.at === 0 ? 'true' : null, onclick: () => goToStep(run, run.at - 1) }, icon('chevleft')),
      h('span', { class: 'run-at' }, h('span', { class: 'run-word' }, 'Step '), `${run.at + 1} of ${run.steps.length}`),
      h('button', { class: 'icon-btn', type: 'button', title: 'Next step (↓)', 'aria-label': 'Next step', 'aria-disabled': run.at === run.steps.length - 1 ? 'true' : null, onclick: () => goToStep(run, run.at + 1) }, icon('chevron')),
      h('div', { class: 'spacer' }),
      act('failed', 'Fail', 'F'), act('skipped', 'Skip', 'S'), act('passed', 'Pass', 'P', s.result && s.result !== 'passed' ? '' : 'primary'));
  }
  // P, F, S, N and the arrows, while you're not typing.
  function runKeys(e) {
    const run = openRun();
    if (!run || run.finishing || $('#dialog').open || e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target !== document.body && !$('#main').contains(e.target)) return;
    if (e.target.closest?.('input, textarea, select')) return;
    const act = {
      p: () => setResult(run, 'passed'), f: () => setResult(run, 'failed'), s: () => setResult(run, 'skipped'), n: () => openNote(run),
      arrowdown: () => goToStep(run, run.at + 1), arrowup: () => goToStep(run, run.at - 1),
    }[e.key.toLowerCase()];
    if (act) { e.preventDefault(); act(); }
  }

  // The end of a run: how it went as a whole, where it ran, and a last look at what didn't pass.
  function renderFinish(run) {
    const n = S.runCounts(run.steps);
    const suggested = S.runOutcome(run.steps);
    const chosen = run.result || suggested;
    const why = n.failed ? `${plural(n.failed, 'step')} failed, so this run failed, unless you say otherwise.`
      : suggested ? 'Every step passed.'
        : `${[n.skipped && `${plural(n.skipped, 'step')} skipped`, n.left && `${plural(n.left, 'step')} not run`].filter(Boolean).join(' and ')}, so it’s up to you.`;
    const save = h('button', { class: 'btn primary', type: 'button', 'data-key': 'run-save', 'aria-disabled': chosen ? null : 'true', onclick: () => (run.result || S.runOutcome(run.steps) ? saveRun(run) : toast('Choose how the run went first.')) }, 'Save run');
    const outcome = (key, label, sub) => h('label', { class: `outcome ${key}` },
      h('input', { type: 'radio', name: 'outcome', value: key, checked: chosen === key, onchange() { run.result = key; saveRunning(); save.removeAttribute('aria-disabled'); } }),
      resultIcon(key, true), h('span', {}, h('b', {}, label), h('span', { class: 'outcome-sub' }, sub)));
    const seen = [...new Set(state.runs.map(r => r.environment).filter(Boolean))].slice(0, 12);
    const look = run.steps.map((s, i) => [s, i]).filter(([s]) => s.result === 'failed' || s.result === 'skipped' || s.note);
    return h('div', { class: 'doc run finish' },
      h('div', { class: 'doc-head' },
        h('button', { class: 'back-link', type: 'button', onclick: () => goToStep(run, run.at) }, icon('chevleft'), h('span', {}, 'Back to the steps')),
        h('div', { class: 'acts' }, iconBtn('trash', 'Discard this run', () => discardRun(run), 'danger'))),
      h('h1', { class: 'page-title' }, run.title || 'Untitled test case'),
      runBar(run.steps),
      h('p', { class: 'run-counts' }, `${countsText(run.steps)}.`),
      h('fieldset', { class: 'outcomes' },
        h('legend', {}, 'How did it go?'),
        h('p', { class: 'help' }, why[0].toUpperCase() + why.slice(1)),
        h('div', { class: 'outcome-row' },
          outcome('passed', 'Passed', 'It works as described'), outcome('failed', 'Failed', 'Something went wrong'), outcome('blocked', 'Blocked', 'You couldn’t finish testing'))),
      look.length ? h('div', { class: 'run-look' }, h('h2', {}, 'Steps to look at'),
        h('ul', {}, look.map(([s, i]) => h('li', {}, h('button', { type: 'button', onclick: () => goToStep(run, i, 'run-note') },
          resultIcon(s.result), h('span', { class: 'look-n' }, i + 1),
          h('span', { class: 'look-t' }, richText(firstLine(s.action) || 'No action'), h('span', { class: 'look-note' }, s.note || (s.result === 'failed' ? 'Add what happened' : ''))),
          icon('chevron')))))) : null,
      h('div', { class: 'run-fields' },
        h('label', {}, h('span', { class: 'lbl' }, 'Where you ran it (optional)'),
          h('input', { class: 'field', list: 'env-list', value: run.environment, placeholder: 'e.g. Build 214, Edge on Windows 11', 'data-key': 'run-env', oninput(e) { run.environment = e.target.value; saveRunning(); } }),
          h('datalist', { id: 'env-list' }, seen.map(v => h('option', { value: v })))),
        h('label', {}, h('span', { class: 'lbl' }, 'Notes (optional)'),
          h('textarea', { class: 'field', rows: '3', value: run.notes, placeholder: 'Anything worth knowing about the run as a whole', 'data-key': 'run-notes', oninput(e) { run.notes = e.target.value; saveRunning(); } }))),
      h('div', { class: 'run-done' }, save,
        h('span', { class: 'help' }, state.mode === 'folder' ? 'Saves a Markdown file in runs/. Nothing is sent to ADO.' : 'Kept with the sample project. Nothing is sent to ADO.')));
  }

  // A finished run.
  function renderResult(run) {
    const c = P().cases[run.case];
    const facts = [['When', runDate(run)], ['Where', run.environment], ['Steps', countsText(run.steps)], ['Notes', run.notes]].filter(([, v]) => v);
    return h('div', { class: 'doc run' },
      h('div', { class: 'doc-head' },
        c ? h('button', { class: 'back-link', type: 'button', onclick: () => select({ kind: 'case', id: c.id }) }, icon('chevleft'), h('span', {}, 'Back to the test case')) : h('span', { class: 'crumb still' }, 'Its test case has been deleted'),
        h('div', { class: 'acts' },
          h('button', { class: 'btn small', type: 'button', title: 'Copy the results as text, for a bug or a message', onclick: () => copySummary(run) }, icon('copy'), 'Copy summary'),
          c ? h('button', { class: 'btn small run-btn', type: 'button', onclick: () => startRun(c) }, icon('play'), runOf(c.id) ? 'Resume run' : 'Run again') : null,
          iconBtn('trash', 'Delete this run', () => deleteResult(run), 'danger'))),
      h('h1', { class: 'page-title' }, run.title || 'Untitled test case'),
      h('p', { class: `run-verdict ${run.result}` }, resultIcon(run.result, true), RESULT_NAMES[run.result] || 'No result'),
      runBar(run.steps),
      h('dl', { class: 'run-facts' }, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
      runTable(run.steps));
  }
  async function copySummary(run) {
    const { text, html } = S.runSummary(run, runDate(run));
    if (await copyText(text, html)) toast('Summary copied. Paste it into a bug or a message.');
  }

  // ---------- coverage ----------

  function renderCoverage() {
    const cov = S.coverage(P());
    const reqs = Object.keys(cov).sort((a, b) => (+a - +b) || a.localeCompare(b));
    const unlinked = sortedCases().filter(c => !c.tests.length);
    const caseRow = c => h('li', {}, h('button', { class: 'cov-case', type: 'button', onclick: () => select({ kind: 'case', id: c.id }) },
      stateIcon(c.state), h('span', { class: 't' }, c.title || 'Untitled test case'), problemMark(c), runMark(c)));
    const linked = sortedCases().length - unlinked.length;
    return h('div', { class: 'doc' },
      h('h1', { class: 'page-title' }, 'Requirements coverage'),
      h('p', { class: 'page-lead' }, reqs.length
        ? `${plural(reqs.length, 'requirement')} covered by ${plural(linked, 'test case')}. A requirement is ready once all of its test cases are.`
        : 'No test case is linked to a requirement yet. Add requirements on the Details tab of a test case, and they’ll be listed here.'),
      reqs.length
        ? h('table', { class: 'cov' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Requirement'), h('th', {}, 'Test cases'), h('th', {}, 'Ready'))),
            h('tbody', {}, reqs.map(r => {
              const url = adoUrl(r);
              const ready = cov[r].filter(c => c.state === 'Ready').length;
              return h('tr', {},
                h('td', { class: 'req' }, url ? h('a', { href: url, target: '_blank', rel: 'noopener', class: 'link' }, `#${r}`) : `#${r}`),
                h('td', {}, h('ul', { class: 'cov-cases' }, cov[r].map(caseRow))),
                h('td', { class: `cov-ready${ready === cov[r].length ? ' all' : ''}` }, `${ready} of ${cov[r].length}`));
            })))
        : null,
      unlinked.length ? [
        h('h2', { class: 'page-sub' }, 'Not linked to a requirement'),
        h('ul', { class: 'cov-cases' }, unlinked.map(caseRow)),
      ] : null);
  }

  // ---------- panel ----------

  function panelTabs(item) {
    if (!item) return [];
    return item.kind === 'case' ? [['details', 'Details', 'menu'], ['checks', 'Checks', 'checks'], ['export', 'Preview', 'eye']] : [['details', 'Used by', 'link'], ['checks', 'Checks', 'checks']];
  }
  function panelTab(item) {
    const tabs = panelTabs(item);
    return tabs.some(t => t[0] === state.tab) ? state.tab : 'details';
  }

  // The button at the end of the tab row: hide the docked panel, or keep or close the slid-out one.
  function panelEdgeButton() {
    if (!layoutClass('panel-float')) return iconBtn('collapse', `Hide this panel (${MOD}\\ hides both side panels)`, () => setLayout({ panelHidden: true }), 'tabs-end');
    if (WIDE_PANEL.matches) return iconBtn('pin', 'Keep this panel open beside the editor', () => { setDrawer('panel', false); setLayout({ panelHidden: false }); }, 'tabs-end');
    return iconBtn('x', 'Close this panel', () => setDrawer('panel', false), 'tabs-end');
  }

  function renderPanel() {
    const panel = $('#panel');
    const item = currentItem();
    // A run has the whole window: nothing in the panel is about it.
    const noPanel = !!openRun() || state.sel?.kind === 'result';
    $('.app').classList.toggle('no-panel', noPanel);
    if (noPanel) { $('.app').classList.remove('panel-open'); return panel.replaceChildren(); }
    renderRail();
    if (!item) return panel.replaceChildren(h('div', { class: 'tabs' }, h('span', { class: 'tabs-title' }, 'Checks'), panelEdgeButton()), renderProjectChecks());
    const tabs = panelTabs(item);
    const tab = panelTab(item);
    const scroll = panel.scrollTop;
    const active = document.activeElement && panel.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    panel.replaceChildren(
      h('div', { class: 'tabs' },
        h('div', { class: 'tablist', role: 'tablist', 'aria-label': 'Details' }),
        panelEdgeButton()),
      h('div', { class: 'pbody', role: 'tabpanel', id: 'panel-body', 'aria-labelledby': `tab-${tab}` },
        tab === 'details' ? (item.kind === 'case' ? renderDetails(item) : renderUsedBy(item))
          : tab === 'checks' ? renderChecks(item)
            : renderExport(item)));
    renderTabs();
    panel.scrollTop = scroll;
    if (active) panel.querySelector(`[data-key="${CSS.escape(active)}"]`)?.focus();
  }

  // The tabs on their own, so the Checks count can follow what you type on the Details tab.
  function renderTabs() {
    const item = currentItem(), list = $('#panel .tablist');
    if (!item || !list) return;
    const tab = panelTab(item);
    const issues = lintOf(item).filter(i => i.level !== 'info');
    list.replaceChildren(...panelTabs(item).map(([k, label]) => h('button', {
      class: 'tab', type: 'button', role: 'tab', id: `tab-${k}`, 'aria-selected': k === tab ? 'true' : 'false', 'aria-controls': 'panel-body',
      onclick() { state.tab = k; LS.set('sw.tab', k); renderPanel(); $(`#tab-${k}`)?.focus(); },
    }, label, k === 'checks' && issues.length ? h('span', { class: `n ${S.worstLevel(issues)}` }, issues.length) : null)));
  }

  // Stands in for the hidden panel: one button per tab, with the Checks count.
  function renderRail() {
    const rail = $('#rail');
    if (!rail) return;
    const item = currentItem();
    const open = layoutClass('panel-open');
    const tabs = item ? panelTabs(item) : [['checks', 'Checks', 'checks']];
    const issues = item ? lintOf(item).filter(i => i.level !== 'info') : [];
    rail.replaceChildren(...tabs.map(([k, label, ic]) => h('button', {
      class: 'rail-btn', type: 'button', title: label, 'data-tab': k, 'aria-label': k === 'checks' && issues.length ? `${label}: ${plural(issues.length, 'problem')}` : label,
      'aria-controls': 'panel', 'aria-expanded': String(open && (item ? panelTab(item) : 'checks') === k),
      onclick: () => openPanelAt(k),
    }, icon(ic), k === 'checks' && issues.length ? h('span', { class: `n ${S.worstLevel(issues)}`, 'aria-hidden': 'true' }, issues.length) : null)));
  }

  // Everything about a case besides its text and steps: its fields, then what it's linked to.
  function renderDetails(c) {
    const suites = [...new Set(Object.values(P().cases).map(o => o.suite).filter(Boolean))].sort();
    return [
      h('div', { class: 'props' },
        field('State', selectEl(c, 'state', S.STATES.map(s => [s, s]))),
        field('Priority', selectEl(c, 'priority', [['1', '1 (highest)'], ['2', '2'], ['3', '3'], ['4', '4 (lowest)']])),
        field('Suite', input(c, 'suite', { list: 'suite-list', placeholder: 'e.g. Expenses / Approvals' })),
        h('datalist', { id: 'suite-list' }, suites.map(s => h('option', { value: s }))),
        field('Area path', input(c, 'area', { placeholder: 'Project\\Area' })),
        field('Assigned to', input(c, 'assigned', { placeholder: 'Name or email' })),
        field('Tags', h('input', {
          class: 'field', value: c.tags.join(', '), placeholder: 'Separate with commas', 'data-key': 'tags',
          oninput(e) { c.tags = e.target.value.split(/[,;]/).map(t => t.trim()).filter(Boolean); touch(c); },
        })),
        field('ADO ID', h('input', {
          class: 'field', value: c.ado_id || '', inputmode: 'numeric', placeholder: 'Added once it’s in ADO', 'data-key': 'ado_id',
          oninput(e) { c.ado_id = e.target.value.trim().replace(/^#/, ''); touch(c); refreshAdoStatus(c); },
        })),
        h('div', { class: 'prop' }, h('span', { class: 'lbl' }, 'File'), h('span', { class: 'path', title: 'File name in your folder' }, `cases/${c.id}.md`))),
      renderRuns(c),
      renderLinks(c),
    ];
  }

  function renderLinks(c) {
    const reqInput = h('input', { class: 'field', placeholder: 'Work item ID, e.g. 1201', inputmode: 'numeric', 'data-key': 'add-req' });
    const addReq = () => {
      const v = reqInput.value.trim().replace(/^#/, '');
      if (!v) return;
      if (!c.tests.includes(v)) c.tests.push(v);
      touch(c);
      renderPanel();
    };
    reqInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addReq(); } });

    const related = S.relatedOf(P(), c);
    const others = sortedCases().filter(o => o.id !== c.id && !related.includes(o.id));
    const sameReq = sortedCases().filter(o => o.id !== c.id && !related.includes(o.id) && o.tests.some(t => c.tests.includes(t)));
    const blocksUsed = [...new Set(c.steps.filter(s => s.type === 'use' && P().blocks[s.block]).map(s => s.block))];

    return [
      h('div', { class: 'psec' },
        h('h3', {}, 'Covers requirements'),
        c.tests.length ? null : h('p', { class: 'help' }, 'Add the ADO user stories or requirements this case tests.'),
        c.tests.length ? h('div', { class: 'chips' }, c.tests.map(t => {
          const url = adoUrl(t);
          return h('span', { class: 'chip' }, url ? h('a', { href: url, target: '_blank', rel: 'noopener' }, `#${t}`) : `#${t}`,
            iconBtn('x', `Remove #${t}`, () => { c.tests = c.tests.filter(x => x !== t); touch(c); renderPanel(); }));
        })) : null,
        h('div', { class: 'addrow' }, reqInput, h('button', { class: 'btn small', type: 'button', onclick: addReq }, 'Add')),
        !P().settings.adoBaseUrl && c.tests.length ? h('p', { class: 'help', style: 'margin-top:8px' },
          h('button', { class: 'link', type: 'button', onclick: settingsDialog }, 'Add your ADO project URL'), ' to make these clickable.') : null),

      h('div', { class: 'psec' },
        h('h3', { title: 'Shown on both cases. Kept in Stepwise: ADO’s imports don’t carry these links.' }, 'Related test cases'),
        related.map(id => {
          const o = P().cases[id];
          const oneWay = o && !c.related.includes(id);
          return h('div', { class: 'lrow' },
            o ? stateIcon(o.state) : h('span', { class: 'mark error' }, icon('alert')),
            o ? h('button', { class: 'link t', type: 'button', onclick: () => select({ kind: 'case', id }) }, o.title || 'Untitled')
              : h('span', { class: 't' }, `${id} (missing)`),
            oneWay ? h('button', { class: 'btn small', type: 'button', title: 'Only the other case links here', onclick() { setRelated(c, o, true); renderPanel(); } }, 'Link back') : null,
            iconBtn('x', 'Remove link', () => {
              if (o) setRelated(c, o, false); else { c.related = c.related.filter(x => x !== id); touch(c); }
              renderPanel();
            }));
        }),
        others.length ? h('select', {
          class: 'field', 'aria-label': 'Link a related test case',
          onchange(e) { const o = P().cases[e.target.value]; if (o) { setRelated(c, o, true); renderPanel(); } },
        }, h('option', { value: '' }, 'Link a related test case…'), others.map(o => h('option', { value: o.id }, clip(o.title || o.id, 60)))) : null),

      sameReq.length ? h('div', { class: 'psec' },
        h('h3', {}, 'Cover the same requirement'),
        sameReq.map(o => h('div', { class: 'lrow' },
          stateIcon(o.state),
          h('button', { class: 'link t', type: 'button', onclick: () => select({ kind: 'case', id: o.id }) }, o.title || 'Untitled'),
          h('button', { class: 'btn small', type: 'button', onclick() { setRelated(c, o, true); renderPanel(); } }, 'Relate')))) : null,

      blocksUsed.length ? h('div', { class: 'psec' },
        h('h3', {}, 'Blocks used'),
        blocksUsed.map(id => h('div', { class: 'lrow' }, icon('block'),
          h('button', { class: 'link t', type: 'button', onclick: () => openBlockFrom(id, c) }, P().blocks[id].title),
          h('span', { class: 'count' }, `used in ${S.blockUsage(P(), id).length}`)))) : null,
    ];
  }

  function renderUsedBy(b) {
    const users = S.blockUsage(P(), b.id);
    return h('div', { class: 'psec' },
      h('h3', {}, `Used by ${plural(users.length, 'test case')}`),
      h('p', { class: 'help' }, 'Changing this block changes all of these.'),
      users.map(c => h('div', { class: 'lrow' },
        stateIcon(c.state),
        h('button', { class: 'link t', type: 'button', onclick: () => select({ kind: 'case', id: c.id }) }, c.title || 'Untitled'))),
      !users.length ? h('p', { class: 'help' }, 'Not used yet. In a test case, choose “Use block” to add it.') : null,
      h('div', { class: 'props used-file' }, h('div', { class: 'prop' }, h('span', { class: 'lbl' }, 'File'), h('span', { class: 'path', title: 'File name in your folder' }, `blocks/${b.id}.md`))));
  }

  function renderChecks(item) {
    const issues = lintOf(item);
    const order = { error: 0, warn: 1, info: 2 };
    issues.sort((a, b) => order[a.level] - order[b.level]);
    const real = issues.filter(i => i.level !== 'info');
    return [
      h('div', { class: 'psec' },
        h('h3', {}, 'This ' + (item.kind === 'case' ? 'test case' : 'block')),
        !real.length ? h('p', { class: 'allgood' }, icon('check'), 'No problems found') : null,
        h('ul', { class: 'issues' }, issues.map(i => h('li', {},
          h('button', {
            class: `issue ${i.level === 'info' ? 'info' : ''}`, type: 'button',
            onclick: () => i.step && jumpToStep(i.step),
          }, i.level === 'info' ? h('span', { class: 'dot' }) : h('span', { class: `mark ${i.level}` }, icon('alert')), h('span', {}, i.msg)))))),
      renderProjectChecks(item),
    ];
  }

  function renderProjectChecks(except) {
    const rows = [...sortedCases(), ...sortedBlocks()].filter(i => i !== except).map(i => ({ item: i, issues: lintOf(i).filter(x => x.level !== 'info') })).filter(r => r.issues.length);
    return h('div', { class: 'psec', style: except ? null : 'padding:16px' },
      h('h3', {}, 'Rest of the project'),
      rows.length ? rows.map(({ item, issues }) => h('div', { class: 'lrow' },
        h('span', { class: `mark ${S.worstLevel(issues)}` }, icon('alert')),
        h('button', { class: 'link t', type: 'button', onclick: () => select({ kind: item.kind, id: item.id }) }, item.title || 'Untitled'),
        h('span', { class: 'count' }, issues.length)))
        : h('p', { class: 'allgood' }, icon('check'), 'Nothing else to fix'),
      h('p', { class: 'help checks-note' }, 'These checks catch structural problems. For a review of the content itself, ask your AI assistant.'),
      except && except.kind === 'case' ? h('button', {
        class: 'btn small', type: 'button', onclick: () => reviewCase(except),
      }, icon('sparkle'), 'Review this case with AI') : null);
  }

  function jumpToStep(id) {
    const row = document.querySelector(`#main .step[data-id="${CSS.escape(id)}"]`);
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.classList.remove('flash');
    void row.offsetWidth;
    row.classList.add('flash');
    row.querySelector('.rich, .pick')?.focus({ preventScroll: true });
  }

  function seg(key, options, onchange) {
    return h('div', { class: 'seg', role: 'radiogroup' }, options.map(([v, label]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': state.exportOpts[key] === v ? 'true' : 'false',
      onclick() { state.exportOpts[key] = v; LS.set('sw.export', state.exportOpts); onchange(); },
    }, label)));
  }
  function optSelect(key, options, onchange) {
    return h('select', {
      class: 'field', 'data-key': `opt-${key}`,
      onchange(e) { state.exportOpts[key] = e.target.value; LS.set('sw.export', state.exportOpts); onchange(); },
    }, options.map(([v, label]) => h('option', { value: v, selected: state.exportOpts[key] === v }, label)));
  }

  // The cells you fill in on an ADO Test Case work item, in order.
  function copySequence(c, rows) {
    const seq = [{ key: 'title', label: 'title', text: c.title }];
    rows.forEach((r, i) => {
      seq.push({ key: `a${i}`, label: `step ${i + 1} action`, text: r.action, src: r.src });
      seq.push({ key: `e${i}`, label: `step ${i + 1} expected result`, text: r.expected, src: r.src });
    });
    const desc = [c.description, c.preconditions && `**Preconditions:**\n${c.preconditions}`].filter(Boolean).join('\n\n');
    if (desc) seq.push({ key: 'desc', label: 'description', text: desc });
    return seq;
  }

  // Where copy mode is in a case: the cells, and the next one to copy.
  function copyState(c) {
    const rows = S.flatten(P(), c, state.exportOpts);
    const seq = copySequence(c, rows);
    const pos = Math.min(state.copyPos[c.id] || 0, seq.length);
    return { rows, seq, pos, next: seq[pos] };
  }
  const cap = t => t[0].toUpperCase() + t.slice(1);
  // A cell with a TODO is only copied on a second press, so one never lands in ADO unnoticed.
  const todoOkKey = (c, pos, next) => `${c.id}\n${pos}\n${next.text}`;
  const todoBlocks = (c, pos, next) => !!next && S.hasTodo(next.text) && state.todoOk !== todoOkKey(c, pos, next);

  function setCopyPos(c, p, flash) {
    state.copyPos[c.id] = p;
    state.copyFlash = flash || null;
    renderPanel();
    renderCopyStrip(true);
  }

  // Once every cell is in ADO, the new work item's ID goes into the case, so later exports update it.
  function adoIdInput(c) {
    return h('label', { class: 'ado-after' }, 'ADO ID of the new test case',
      h('input', {
        class: 'mini', value: c.ado_id, inputmode: 'numeric', placeholder: 'e.g. 4021', 'data-key': 'ado-after',
        onchange(e) { c.ado_id = e.target.value.trim().replace(/^#/, ''); touch(c); rerenderMain(); renderSide(); },
      }));
  }

  // ---------- copy mode ----------
  // For filling in ADO with Stepwise beside it: a strip under the steps shows the next cell and
  // marks the row it comes from. Two opt-in helpers: Keep on top (Stepwise stays above the browser)
  // and a global shortcut that copies the next cell while you stay in ADO. Both stop when you leave
  // copy mode, and Stepwise remembers whether you want them next time.

  const copyPrefs = Object.assign({ onTop: false, shortcut: null }, LS.get('sw.copy', {}));
  const saveCopyPrefs = () => LS.set('sw.copy', copyPrefs);
  state.copyMode = false;
  state.onTop = false;
  state.shortcutOn = null; // the shortcut that's registered now

  let support = null;
  const shortcutSupport = async () => support || (support = await invoke('copy_shortcut_support')
    .catch(() => ({ supported: false, reason: 'Global shortcuts aren’t available in this version of Stepwise.', shortcuts: [] })));

  // "Control+Alt+Super+KeyC" as ⌃⌥⌘C on a Mac, Ctrl+Alt+Shift+C elsewhere.
  function shortcutLabel(acc) {
    const parts = acc.split('+');
    const key = parts.pop().replace(/^(Key|Digit)/, '');
    const mac = { Control: '⌃', Alt: '⌥', Shift: '⇧', Super: '⌘' }, pc = { Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Super: 'Win' };
    return isMac ? parts.map(m => mac[m]).join('') + key : [...parts.map(m => pc[m]), key].join('+');
  }

  async function setCopyMode(on) {
    const c = currentItem();
    if (on && (!c || c.kind !== 'case')) return toast('Open a test case first.');
    if (on === state.copyMode) return;
    state.copyMode = on;
    if (on) setDrawer('panel', false); // so the strip and the steps are in view
    renderTop();
    renderCopyStrip(true);
    renderPanel();
    if (on) {
      await shortcutSupport(); // so the strip can say up front if there's no shortcut here
      if (copyPrefs.onTop) await applyOnTop(true);
      if (copyPrefs.shortcut) await applyShortcut(copyPrefs.shortcut);
    } else {
      if (state.onTop) await applyOnTop(false);
      if (state.shortcutOn) await applyShortcut(null);
    }
    renderCopyStrip();
  }

  async function applyOnTop(on) {
    try {
      await invoke('set_on_top', { on });
      state.onTop = on;
    } catch (e) {
      toast(`Couldn’t keep Stepwise on top: ${e}`);
    }
  }

  async function applyShortcut(acc) {
    try {
      await invoke('set_copy_shortcut', { shortcut: acc });
      state.shortcutOn = acc;
      return true;
    } catch (e) {
      state.shortcutOn = null;
      toast(String(e), { label: 'Change', run: shortcutDialog }, 10000);
      return false;
    }
  }

  async function toggleOnTop() {
    copyPrefs.onTop = !copyPrefs.onTop;
    saveCopyPrefs();
    await applyOnTop(copyPrefs.onTop);
    renderCopyStrip();
  }

  async function shortcutDialog() {
    const sup = await shortcutSupport();
    if (!sup.supported) {
      await ask({
        title: 'Copy without leaving ADO',
        body: `${sup.reason} Use Copy in the strip instead, and turn on Keep on top so Stepwise stays above ADO.`,
        buttons: [{ label: 'OK', value: 'ok', primary: true }],
      });
      return;
    }
    const sel = h('select', { class: 'field', 'aria-label': 'Shortcut' },
      h('option', { value: '' }, 'Off'), sup.shortcuts.map(a => h('option', { value: a }, shortcutLabel(a))));
    sel.value = copyPrefs.shortcut || sup.shortcuts[0];
    const r = await ask({
      title: 'Copy without leaving ADO',
      body: h('div', {},
        h('p', {}, 'With a global shortcut you can stay in ADO: press it to copy the next cell, paste, and press it again. Stepwise listens for this one shortcut only, and only while copy mode is on.'),
        isMac ? null : h('p', { class: 'help' }, 'Some keyboard layouts type accented letters with Ctrl+Alt. If the shortcut gets in the way of typing, pick another one.')),
      extra: [h('span', { class: 'lbl' }, 'Shortcut'), sel],
      buttons: [{ label: 'Cancel' }, { label: 'Save', value: 'ok', primary: true }],
    });
    if (!r) return;
    copyPrefs.shortcut = sel.value || null;
    if (state.copyMode && !(await applyShortcut(copyPrefs.shortcut))) copyPrefs.shortcut = null;
    saveCopyPrefs();
    renderCopyStrip();
    if (state.copyMode && copyPrefs.shortcut) toast(`Press ${shortcutLabel(copyPrefs.shortcut)} in ADO to copy the next cell.`, null, 5000);
  }

  // The global shortcut was pressed (probably in ADO).
  async function onCopyShortcut() {
    const c = currentItem();
    if (!state.copyMode || !c || c.kind !== 'case') return;
    // A cell with a TODO isn't copied: bring Stepwise forward so you see why.
    if ((await copyNext(c)) === 'todo') invoke('bring_to_front').catch(() => {});
  }

  function renderCopyStrip(scroll) {
    const main = $('#main');
    main.querySelector('.copystrip')?.remove();
    main.querySelectorAll('.copysrc').forEach(el => el.classList.remove('copysrc'));
    const c = currentItem();
    const on = state.copyMode && state.sel?.kind === 'case' && !!c;
    main.classList.toggle('copying', on);
    if (!on) return;
    const { seq, pos, next } = copyState(c);
    const held = next && todoBlocks(c, pos, next);
    const btn = (ic, label, onclick, props = {}) => h('button', { class: 'icon-btn', type: 'button', title: label, 'aria-label': label, onclick, ...props }, icon(ic));
    const shortcutTitle = support && !support.supported ? 'A copy shortcut isn’t available on this system. Why?'
      : state.shortcutOn ? `Copy shortcut: ${shortcutLabel(state.shortcutOn)}. Change or turn it off` : 'Turn on a shortcut that copies the next cell from ADO';
    main.append(h('div', { class: 'copystrip', role: 'region', 'aria-label': 'Copy into ADO' },
      h('span', { class: 'cs-count', title: `${pos} of ${seq.length} cells copied` }, `${Math.min(pos + 1, seq.length)} / ${seq.length}`),
      next
        ? h('div', { class: `cs-what${S.hasTodo(next.text) ? ' warn' : ''}` },
          h('b', {}, `${cap(next.label)}:`), ' ', next.text ? oneLine(next.text) : h('i', {}, 'empty, so it’s skipped'))
        : h('div', { class: 'cs-what done' }, h('b', {}, `All ${seq.length} cells copied.`), ' ', adoIdInput(c)),
      h('span', { class: 'sr-only', role: 'status' }, state.copyFlash || ''),
      btn('chevleft', 'Back one cell', () => setCopyPos(c, pos - 1), { disabled: pos === 0 }),
      next
        ? h('button', {
          class: `btn primary cs-copy${held ? ' todo' : ''}`, type: 'button', 'data-key': 'strip-copy',
          title: held ? `${cap(next.label)} still has a TODO. Press again to copy it anyway` : `Copy ${next.label}`,
          onclick: () => copyNext(c),
        }, icon('copy'), held ? 'Has a TODO' : !next.text ? 'Skip' : S.hasTodo(next.text) ? 'Copy anyway' : 'Copy',
          state.shortcutOn ? h('kbd', {}, shortcutLabel(state.shortcutOn)) : null)
        : h('button', { class: 'btn', type: 'button', onclick: () => setCopyPos(c, 0) }, 'Start over'),
      btn('chevron', 'Skip this cell', () => setCopyPos(c, pos + 1), { disabled: !next }),
      h('span', { class: 'cs-sep' }),
      btn('pin', 'Keep Stepwise on top of other windows', toggleOnTop, { 'aria-pressed': String(copyPrefs.onTop) }),
      btn('keyboard', shortcutTitle, shortcutDialog, { 'aria-pressed': String(!!state.shortcutOn) }),
      btn('x', 'Leave copy mode', () => setCopyMode(false))));
    // Mark the row the next cell comes from.
    const src = !next ? null
      : next.key === 'title' ? main.querySelector('.title-input')
        : next.key === 'desc' ? main.querySelector('.notes')
          : next.src && main.querySelector(`.step[data-id="${CSS.escape(next.src)}"]`);
    if (src) {
      src.classList.add('copysrc');
      if (scroll) src.scrollIntoView({ block: 'nearest' });
    }
  }

  // Copies the next cell and moves on. Empty cells are skipped. Returns 'todo' when it held back a
  // cell with a TODO instead.
  async function copyNext(c) {
    const { pos, next } = copyState(c);
    if (!next) return null;
    if (!next.text) return setCopyPos(c, pos + 1, `Skipped ${next.label}: it’s empty.`);
    if (todoBlocks(c, pos, next)) {
      state.todoOk = todoOkKey(c, pos, next);
      setCopyPos(c, pos, `${cap(next.label)} still has a TODO. Fix it first, or copy again to copy it anyway.`);
      return 'todo';
    }
    if (await copyRich(next.text)) setCopyPos(c, pos + 1, `Copied ${next.label}.`);
    return 'copied';
  }

  // The Preview tab: what every route to ADO sends (Send to ADO, copy mode, the grid and CSV), and
  // the options that decide it. Clicking a cell copies just that cell.
  function renderExport(c) {
    const { rows, seq, pos } = copyState(c);
    const refresh = () => { renderPanel(); updateLiveLabels(); renderCopyStrip(); };
    const indexOf = key => seq.findIndex(s => s.key === key);
    const copyCell = (key, text, label) => {
      const i = indexOf(key);
      return h('button', {
        class: `copycell${state.copyMode && i === pos ? ' next' : ''}${S.hasTodo(text) ? ' todo' : ''}`, type: 'button', title: `Copy ${label}`,
        async onclick() {
          // Copying a cell by hand also moves copy mode on to the cell after it.
          if (await copyRich(text)) setCopyPos(c, i + 1, `Copied ${label}.`);
        },
      }, richText(text));
    };
    const hasBlocks = c.steps.some(s => s.type === 'use');
    const hasRepeats = c.steps.some(s => s.type === 'repeat');

    return [
      h('div', { class: 'psec' },
        h('h3', {}, 'What ADO receives'),
        h('p', { class: 'help' }, 'Every way of sending uses this, with ADO’s step numbers. Click a cell to copy it.'),
        hasBlocks || hasRepeats ? h('div', { class: 'props' },
          hasBlocks ? field('Blocks', optSelect('blocks', [['inline', 'Written out every time'], ['once', 'Written out once, then “Repeat steps”'], ['name', 'One step naming the block']], refresh)) : null,
          hasRepeats ? field('Repeats', optSelect('repeats', [['text', 'Say “Repeat steps 3–6”'], ['inline', 'Written out again']], refresh)) : null) : null,
        h('table', { class: 'preview' },
          h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Step action'), h('th', {}, 'Expected result'))),
          h('tbody', {},
            h('tr', {}, h('td', { class: 'n' }, 'T'), h('td', { colspan: 2 }, copyCell('title', c.title, 'title'))),
            rows.map((r, i) => h('tr', { class: `k-${r.kind}`, title: r.block ? `From block: ${r.block}` : null },
              h('td', { class: 'n' }, i + 1, r.kind === 'block' || r.kind === 'repeat' ? icon(r.kind) : null),
              h('td', {}, copyCell(`a${i}`, r.action, `step ${i + 1} action`)),
              h('td', {}, copyCell(`e${i}`, r.expected, `step ${i + 1} expected result`)))),
            indexOf('desc') >= 0 ? h('tr', {}, h('td', { class: 'n' }, 'D'), h('td', { colspan: 2 }, copyCell('desc', seq[indexOf('desc')].text, 'description'))) : null)),
        hasBlocks || hasRepeats ? h('div', { class: 'legend' }, hasBlocks && h('span', { class: 'b' }, icon('block'), 'From a block'), hasRepeats && h('span', { class: 'r' }, icon('repeat'), 'Repeated')) : null,
        state.copyFlash && !state.copyMode ? h('p', { class: 'cn-done', role: 'status' }, state.copyFlash) : null),
      h('details', { class: 'bulk' },
        h('summary', {}, 'With Test Plans access'),
        h('p', { class: 'help' }, 'Send a whole case, or many, at once through Test Plans.'),
        h('div', { class: 'opt' }, h('span', { class: 'lbl' }, 'Title when pasting'), seg('titleRow', [['own', 'On its own row'], ['first', 'On the step 1 row']], refresh)),
        h('div', { class: 'export-actions' },
          h('button', {
            class: 'btn', type: 'button',
            async onclick() { if (await copyText(S.toGridTSV(c, rows, state.exportOpts))) toast('Copied. Paste into the ADO grid view.'); },
          }, icon('copy'), 'Copy for ADO grid'),
          h('button', {
            class: 'btn', type: 'button',
            onclick() { saveExport(`${c.id}.csv`, S.toCSV(P(), [c], state.exportOpts)); },
          }, icon('download'), 'CSV')),
        h('ol', { class: 'how' },
          h('li', {}, h('b', {}, 'Grid: '), 'in Test Plans, open the suite, switch to Grid view, click the first empty Title cell and paste. Save.'),
          h('li', {}, h('b', {}, 'CSV: '), 'in Test Plans, open the suite, choose Import test cases from CSV, and pick the file. Rows with an ADO ID update that case. Export CSV in the Send to ADO menu does many cases at once.'),
          h('li', {}, 'Afterwards, put the new ADO ID into the case here so later CSVs update it instead of making a copy.'))),
    ];
  }

  // ---------- Send to ADO ----------
  // With the browser extension, connected: Stepwise opens the page (the linked work item, or a new
  // Test Case with its fields filled in from the address) with a one-time ticket on the address;
  // the extension there takes the ticket, gets the case and fills it in, and the ADO ID comes back
  // by itself after Save. With copy and paste (not connected, or chosen): Stepwise copies
  // the case and ⌘V on the page fills it in. Cell by cell: copy mode. Stepwise can't see the
  // browser, so it asks once which.

  async function sendToAdo(c, how, { open = true, again = false } = {}) {
    if (!c || c.kind !== 'case') return toast('Open a test case first.');
    if (!how) {
      how = state.settings.send_with;
      if (!how) {
        how = await chooseSendWith();
        if (!how) return;
        // The first time with the extension, make sure it's connected and working, then send.
        if (how === 'extension' && !state.settings.extension_seen) await setupDialog();
      }
    }
    if (how === 'cells') return setCopyMode(true);
    if (!state.conn) await loadConnection();
    const direct = how === 'extension' && open && directActive();
    // Sent already and not saved yet: the page is open in the browser, so say so first.
    const sent = direct && !again && sendOf(c);
    if (sent && sent.phase !== 'silent') {
      const name = `“${c.title || 'Untitled test case'}”`;
      const where = {
        opening: `${name} is already opening in ${sent.browser}.`,
        review: `ADO #${String(c.ado_id || '').trim()} is already open in a tab in ${sent.browser} — update it there.`,
        manual: `${name} is already open in a tab in ${sent.browser} — click Fill from Stepwise there.`,
      }[sent.phase] || `${name} is already filled in a tab in ${sent.browser} — save it there.`;
      const r = await ask({
        title: where,
        body: 'Sending again opens another tab with a fresh copy of the case.',
        buttons: [{ label: 'Cancel' }, { label: 'Send again anyway', value: 'again', primary: true }],
      });
      if (!r) return;
    }

    const rows = S.flatten(P(), c, state.exportOpts);
    const seq = copySequence(c, rows);
    // Like copy mode, a TODO never goes to ADO unnoticed: say so before copying.
    const todos = seq.filter(s => S.hasTodo(s.text));
    if (todos.length) {
      const r = await ask({
        title: `${plural(todos.length, 'cell')} still ${todos.length === 1 ? 'says' : 'say'} TODO`,
        body: `${cap(todos.slice(0, 3).map(s => s.label).join(', '))}${todos.length > 3 ? ', …' : ''}. Send anyway?`,
        buttons: [{ label: 'Cancel' }, { label: 'Send anyway', value: 'ok', primary: true }],
      });
      if (!r) return;
    }
    let base = safeBaseUrl(P().settings.adoBaseUrl);
    if (open && !base && (direct || !state.askedAdoBase)) {
      state.askedAdoBase = true;
      base = await askAdoBase();
    }
    const id = String(c.ado_id || '').trim();
    if (direct) {
      if (!base) return toast('Add your ADO project address first, so Stepwise knows where to open the Test Case.', { label: 'Browser connection…', run: setupDialog }, 8000);
      const ticket = state.tickets.make({ mode: id ? 'update' : 'new', file: c.id, ado_id: id, folder: folderKey() });
      const note = await openWeb(`${id ? adoUrl(id) : newTestCaseUrl(base, c)}#stepwise=${ticket}`, true);
      if (note == null) { state.tickets.drop(ticket); return; }
      startSend(c, ticket, note ? 'your browser' : sendBrowser());
      if (note) toast(note, null, 6000);
      return;
    }
    // Copy and paste.
    const { html, text } = S.toExtensionClip(c.title, rows, seq.find(s => s.key === 'desc')?.text || '', { file: c.id, ado_id: id });
    if (!(await copyText(text, html))) return;
    endSend(c, true);
    if (!id) startWaiting(c);
    const help = { label: 'Nothing happened?', run: setupDialog };
    const where = id ? `test case #${id}` : 'the new Test Case';
    if (!open) return toast(`Copied. Press ${PASTE} on ${id ? `test case #${id}` : 'a new Test Case'} in ADO.`, help, 9000);
    if (!base) return toast(`Copied. Open ${id ? `test case #${id}` : 'a new Test Case'} in ADO and press ${PASTE}.`, help, 9000);
    const note = await openWeb(id ? adoUrl(id) : newTestCaseUrl(base, c), true);
    if (note == null) return;
    toast(`${note ? note + ' ' : ''}Copied. Press ${PASTE} on ${where}.`, help, 9000);
  }

  // A new Test Case with the fields ADO takes from the address filled in (tags, priority, area,
  // assigned to and state; the title too while the address stays short enough for every browser).
  function newTestCaseUrl(base, c, withTitle = true) {
    const q = [];
    const add = (field, value) => {
      value = String(value ?? '').trim();
      if (value) q.push(`${encodeURIComponent(`[${field}]`)}=${encodeURIComponent(value)}`);
    };
    if (withTitle) add('System.Title', c.title);
    add('System.Tags', (c.tags || []).join('; '));
    add('Microsoft.VSTS.Common.Priority', c.priority);
    add('System.AreaPath', c.area);
    add('System.AssignedTo', c.assigned);
    add('System.State', c.state);
    const url = `${base}/_workitems/create/Test%20Case${q.length ? `?${q.join('&')}` : ''}`;
    // The extension fills the title anyway, so it's the first thing to go.
    return withTitle && url.length > 1800 ? newTestCaseUrl(base, c, false) : url;
  }

  // The project's ADO address, the same field as in Settings (saved in stepwise.json). Returns the
  // cleaned address, or null if it was left out or isn't a web address.
  function setAdoBase(text) {
    const value = String(text || '').trim();
    if (value && !safeBaseUrl(value)) return null;
    if (value !== (P().settings.adoBaseUrl || '')) {
      P().settings.adoBaseUrl = value;
      touch('settings');
      renderPanel();
      if (state.sel?.kind === 'case') rerenderMain();
    }
    return safeBaseUrl(value);
  }
  const ADO_PLACEHOLDER = 'https://dev.azure.com/your-org/your-project';
  const BAD_ADDRESS = 'Use a web address starting with https://';

  async function askAdoBase() {
    const error = h('p', { class: 'field-error', role: 'alert' });
    const r = await ask({
      title: 'Your ADO project address',
      body: 'Stepwise opens the new Test Case there. It’s the same address as in Settings, saved in stepwise.json.',
      input: { placeholder: ADO_PLACEHOLDER },
      extra: [error],
      buttons: [{ label: 'Skip' }, { label: 'Save', value: 'ok', primary: true }],
      validate(v) {
        error.textContent = !v.trim() ? 'Paste the address of your ADO project, or choose Skip.' : safeBaseUrl(v) ? '' : BAD_ADDRESS;
        return !error.textContent;
      },
    });
    return r ? setAdoBase(r.text) : null;
  }

  async function chooseSendWith() {
    let chosen = null;
    const choice = (value, label, sub) => h('button', {
      class: 'claude-action', type: 'button', onclick() { chosen = value; $('#dialog').close(); },
    }, h('span', { class: 'ca-label' }, label), h('span', { class: 'ca-sub wrap' }, sub));
    await ask({
      title: 'How do you want to send cases to ADO?',
      body: h('div', {},
        h('div', { class: 'claude-actions' },
          choice('extension', 'With the browser extension', 'Fills in the Test Case for you. Chrome, Edge and similar browsers.'),
          choice('cells', 'Cell by cell', 'No extension needed. You paste each cell yourself.')),
        h('p', { class: 'help' }, 'You can change this in Settings. The other way is always in the menu next to Send to ADO.')),
      buttons: [{ label: 'Cancel' }],
    });
    if (chosen) {
      saveSettings({ send_with: chosen });
      renderTop();
    }
    return chosen;
  }

  // A select of the browsers ADO can open in. Safari and Firefox can't run the extension.
  function browserSelect(browsers) {
    const el = h('select', { class: 'field', 'aria-label': 'Open ADO in' },
      h('option', { value: '' }, 'Default browser'),
      browsers.map(b => h('option', { value: b.id }, `${b.name} — ${b.extension ? 'works with the extension' : 'cell by cell only'}`)));
    const cur = state.settings.browser || '';
    if (cur && !browsers.some(b => b.id === cur)) el.append(h('option', { value: cur }, `${browserName(cur)} — not found`));
    el.value = cur;
    return el;
  }

  // Connect Stepwise to your browser: the project's ADO address, Connect for Chrome and Edge, which
  // browser ADO opens in, a check that the extension answers, and where to get the extension. With
  // copy and paste (chosen, or no connection) the check is the clipboard round trip instead, and
  // its answer pasted here lands through setupView.checked (see the paste handler).
  let setupView = null;
  const extensionStatus = () => {
    const r = state.extCheck;
    if (r) return `Connected ✓ — ${r.browser || 'your browser'}${r.version ? `, extension ${r.version}` : ''}`;
    return state.settings.extension_seen ? 'Connected' : 'Not checked yet';
  };
  const CHECK_MS = 15000;
  async function setupDialog() {
    const [browsers] = await Promise.all([loadBrowsers(), loadConnection()]);
    const extFolder = await invoke('extension_folder').catch(() => null);
    const viaClipboard = () => state.settings.send_with === 'clipboard' || !directAvailable();
    const status = h('p', { class: 'setup-status', role: 'status' });
    const showStatus = () => {
      const sum = viaClipboard() ? { ok: !!state.extCheck || state.settings.extension_seen, text: directAvailable() ? `Copy and paste · ${extensionStatus()}` : extensionStatus() } : connSummary();
      status.classList.toggle('ok', sum.ok);
      status.replaceChildren(h('span', { class: 'wait-dot', 'aria-hidden': 'true' }), sum.text);
    };
    const addr = h('input', { class: 'field', value: P().settings.adoBaseUrl || '', placeholder: ADO_PLACEHOLDER, 'aria-label': 'ADO project address' });
    const addrError = h('p', { class: 'field-error', role: 'alert' });
    const commitAddr = () => {
      const ok = setAdoBase(addr.value);
      addrError.textContent = addr.value.trim() && !ok ? BAD_ADDRESS : '';
      return ok;
    };
    addr.addEventListener('change', commitAddr);
    addr.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commitAddr(); } });
    const browser = browserSelect(browsers);
    browser.addEventListener('change', () => { saveSettings({ browser: browser.value || null }); renderTop(); });

    // Your browsers: Chrome and Edge, each with where its connection stands; one Connect for both.
    const conn = h('div', { class: 'conn' });
    const connError = h('p', { class: 'field-error', role: 'alert' });
    const result = h('div', { class: 'setup-check', 'aria-live': 'polite' });
    const checkError = h('p', { class: 'field-error', role: 'alert' });
    const checkHelp = h('p', {});
    let checking = null; // { ticket, timer } while the direct check waits for its answer

    const useClipboard = async () => {
      await saveSettings({ send_with: 'clipboard' });
      LS.set('sw.clipboardSeen', true);
      result.replaceChildren(h('p', { class: 'setup-done' }, icon('check'), `Send to ADO now copies the case. Press ${PASTE} on the ADO page and the extension fills it in.`));
      refresh();
      renderTop();
    };
    const useDirect = async () => {
      await saveSettings({ send_with: 'extension' });
      result.replaceChildren();
      refresh();
      renderTop();
    };
    async function connect(cmd) {
      connError.textContent = '';
      checkError.textContent = '';
      try {
        const list = await invoke(cmd);
        if (Array.isArray(list)) state.conn = list;
      } catch (e) {
        connError.textContent = `${cmd === 'connect_browsers' ? 'Couldn’t connect' : 'Couldn’t disconnect'}: ${e}`;
      }
      connectionChanged();
    }

    function renderConn() {
      if (!directAvailable()) {
        conn.replaceChildren(
          h('p', {}, 'Stepwise can’t connect to browsers in this version.'),
          state.settings.send_with === 'clipboard' ? h('p', { class: 'help' }, 'Send to ADO uses copy and paste with the extension.')
            : h('button', { class: 'btn small', type: 'button', onclick: useClipboard }, 'Use copy and paste with the extension'));
        return;
      }
      const rows = DIRECT_IDS.map(id => state.conn.find(b => b.id === id)).filter(Boolean);
      const needs = rows.some(b => b.installed && (!b.connected || b.stale));
      const any = rows.some(b => b.connected);
      conn.replaceChildren(...[
        h('ul', { class: 'conn-list' }, rows.map(b => {
          const st = connState(b);
          return h('li', { class: 'conn-row' }, h('span', { class: 'conn-name' }, b.name || BROWSER_NAMES[b.id]), h('span', { class: `conn-state ${st.key}` }, st.text));
        })),
        rows.some(b => b.installed) ? h('div', { class: 'conn-acts' },
          needs ? h('button', { class: 'btn small', type: 'button', onclick: () => connect('connect_browsers') }, 'Connect') : null,
          any ? h('button', { class: 'link', type: 'button', onclick: () => connect('disconnect_browsers') }, 'Disconnect') : null)
          : h('p', { class: 'help' }, 'Stepwise didn’t find Chrome or Edge on this computer. Other browsers work with copy and paste, or cell by cell.'),
        connError,
        h('p', { class: 'help' }, 'Lets the Stepwise extension in these browsers reach Stepwise on this computer. Nothing is installed in the browser and no admin password is needed. Other browsers work with copy and paste.'),
        state.settings.send_with === 'clipboard' ? h('p', { class: 'help' }, 'Send to ADO uses copy and paste with the extension now. ',
          h('button', { class: 'link', type: 'button', onclick: useDirect }, 'Use the direct connection')) : null,
      ].filter(Boolean));
    }

    function refresh() {
      showStatus();
      renderConn();
      checkHelp.textContent = viaClipboard()
        ? 'Stepwise copies a test message and opens your ADO project. Nothing in ADO is changed.'
        : 'Stepwise opens your ADO project, and the extension there answers here. Nothing in ADO is changed.';
    }

    const base = () => {
      checkError.textContent = '';
      const ok = commitAddr();
      if (!ok) {
        checkError.textContent = 'Add your ADO project address first, so Stepwise knows which page to open.';
        addr.focus();
      }
      return ok;
    };

    async function checkDirect() {
      const url = base();
      if (!url) return;
      if (!connectedBrowsers().length) { checkError.textContent = 'Click Connect first, so the extension can reach Stepwise.'; return; }
      if (checking) { clearTimeout(checking.timer); state.tickets.drop(checking.ticket); }
      const ticket = state.tickets.make({ mode: 'check', folder: folderKey() });
      const note = await openWeb(`${url}#stepwise=${ticket}`, true);
      if (note == null) { state.tickets.drop(ticket); return; }
      const b = note ? 'your default browser' : sendBrowser();
      checking = { ticket, timer: setTimeout(() => silent(b), CHECK_MS) };
      result.replaceChildren(...[
        note ? h('p', { class: 'help' }, note) : null,
        h('p', { class: 'setup-wait' }, h('span', { class: 'wait-dot', 'aria-hidden': 'true' }), `Opened your ADO project in ${b}. Waiting for the extension…`),
      ].filter(Boolean));
    }

    // No answer in 15 seconds: the likely reasons, most likely first.
    function silent(b) {
      checking = null;
      LS.set('sw.clipboardSeen', true);
      const name = b === 'your browser' || b === 'your default browser' ? 'that browser' : b;
      result.replaceChildren(
        h('p', { class: 'setup-next' }, 'The extension didn’t answer. Most likely:'),
        h('ol', { class: 'setup-causes' },
          h('li', {}, `The extension isn’t installed in ${name}. Install it (below), then check again.`),
          h('li', {}, 'ADO opened in another browser, or another profile of it. Choose the browser under Open ADO in.'),
          h('li', {}, 'Your organisation doesn’t allow extensions to talk to apps on this computer.',
            h('div', {}, h('button', { class: 'btn small', type: 'button', onclick: useClipboard }, 'Use copy and paste with the extension instead')))));
    }

    // Copy and paste: the extension's answer comes back on the clipboard.
    async function checkClipboard() {
      const url = base();
      if (!url) return;
      const { html, text } = S.toExtensionCheck();
      if (!(await copyText(text, html))) return;
      const note = await openWeb(url, true);
      if (note == null) return;
      const box = h('textarea', { class: 'field', rows: 2, 'data-ado-paste': 'check', placeholder: `Press ${PASTE} here`, 'aria-label': 'Paste the extension’s answer here' });
      const boxNote = h('p', { class: 'help', role: 'status' });
      box.addEventListener('paste', e => {
        // The extension's answer is taken by the window's paste handler before this runs.
        e.preventDefault();
        boxNote.textContent = `That isn’t the extension’s answer. Press ${PASTE} on the ADO page first: if the extension is working, it says so there and puts its answer on the clipboard.`;
      });
      box.addEventListener('keydown', e => { if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) e.preventDefault(); });
      result.replaceChildren(...[
        note ? h('p', { class: 'help' }, note) : null,
        h('p', { class: 'setup-next' }, `Press ${PASTE} on the ADO page, then come back and press ${PASTE} here.`),
        box, boxNote,
        h('p', { class: 'help' }, 'Nothing in ADO? Check that it opened in a browser that has the extension. Its Stepwise icon in the toolbar says whether it’s running there, and can reload the tab.'),
      ].filter(Boolean));
      box.focus();
    }

    const step = (n, title, ...body) => h('li', { class: 'setup-step' }, h('span', { class: 'setup-n', 'aria-hidden': 'true' }, n), h('div', {}, h('h3', {}, title), body));
    setupView = {
      refresh,
      // The direct check's ticket was taken: the extension in that browser reached Stepwise.
      passed(name) {
        if (checking) clearTimeout(checking.timer);
        checking = null;
        refresh();
        result.replaceChildren(h('p', { class: 'setup-done' }, icon('check'),
          `Connected ✓${name ? ` ${name}` : ''} — you’re ready. Send to ADO will fill the Test Case for you.`));
        $('#dialog .btn.primary')?.focus();
      },
      // The clipboard check's answer was pasted.
      checked() {
        showStatus();
        result.replaceChildren(h('p', { class: 'setup-done' }, icon('check'), 'It works. You’re ready to send cases to ADO.'));
        $('#dialog .btn.primary')?.focus();
      },
    };
    refresh();
    try {
      await ask({
        title: 'Connect Stepwise to your browser',
        body: h('div', { 'data-setup': '' },
          status,
          h('ol', { class: 'setup-steps' },
            step(1, 'Your ADO project address', addr, addrError, h('p', { class: 'help' }, 'The same address as in Settings. Saved in stepwise.json.')),
            step(2, 'Your browsers', conn),
            step(3, 'Open ADO in', browser, h('p', { class: 'help' }, 'Choose a browser that has the extension. Every ADO link in Stepwise opens there.')),
            step(4, 'Check the connection', checkHelp,
              h('button', { class: 'btn', type: 'button', onclick: () => (viaClipboard() ? checkClipboard() : checkDirect()) }, 'Check the connection'),
              checkError, result),
            step(5, 'Get the extension',
              h('p', {}, 'In Chrome or Edge, open the extensions page, turn on Developer mode, choose Load unpacked and pick the ', h('code', {}, 'extension'), ' folder.'),
              extFolder ? h('button', { class: 'btn small', type: 'button', onclick: () => invoke('reveal_extension_folder').catch(e => toast(`Couldn’t show the folder: ${e}`)) }, icon('folder'), isMac ? 'Show the folder in Finder' : 'Show the folder') : null,
              h('p', { class: 'help' }, 'It switches itself on in ADO tabs that are already open. Arc, Brave and Vivaldi can run it with copy and paste.')))),
        buttons: [{ label: 'Done', value: 'ok', primary: true }],
      });
    } finally {
      setupView = null;
      if (checking) clearTimeout(checking.timer);
    }
    commitAddr();
  }

  // The check's ticket was taken. With the box closed (the answer came late), a toast says so.
  function checkPassed(browser) {
    if (browser) {
      state.hellos[browser] = { version: state.hellos[browser]?.version || '', at: Date.now() };
      LS.set('sw.hellos', state.hellos);
    }
    if (setupView) setupView.passed(browser);
    else toast(`Connected ✓${browser ? ` ${browser}` : ''} — you’re ready. Send to ADO will fill the Test Case for you.`, null, 8000);
    renderTop();
    front();
  }

  // ---------- dialogs ----------

  function ask({ title, body, input, extra, buttons, validate, cls = '' }) {
    return new Promise(resolve => {
      const d = $('#dialog');
      let inp = null;
      let done = false;
      const finish = value => {
        if (done) return;
        done = true;
        d.close();
        resolve(value == null ? null : (inp ? { value, text: inp.value } : value));
      };
      if (input) inp = h('input', { class: 'field', value: input.value || '', placeholder: input.placeholder || '' });
      const primary = buttons.find(b => b.primary);
      const form = h('form', {
        class: `dlg ${cls}`, onsubmit(e) { e.preventDefault(); if (primary && (!validate || validate(inp ? inp.value : ''))) finish(primary.value); },
      },
        h('h2', {}, title),
        body ? (typeof body === 'string' ? h('p', {}, body) : body) : null,
        inp, extra || null,
        h('div', { class: 'dlg-actions' }, buttons.map(b => h('button', {
          class: `btn ${b.primary ? 'primary' : b.cls || ''}`, type: b.primary ? 'submit' : 'button',
          onclick: b.primary ? null : b.run || (() => finish(b.value ?? null)),
        }, b.label))));
      d.replaceChildren(form);
      d.oncancel = e => { e.preventDefault(); finish(null); };
      // A close event left over from the previous dialog can arrive after this one opens; only react if it's really closed.
      d.onclose = () => { if (!d.open) finish(null); };
      d.showModal();
      (inp || form.querySelector('.btn.primary'))?.focus();
    });
  }

  function scopeSelect() {
    const cases = sortedCases();
    const suites = [...new Set(cases.map(c => c.suite).filter(Boolean))];
    const cur = currentItem();
    const opts = [['all', `All test cases (${cases.length})`]];
    if (cur && cur.kind === 'case') opts.unshift(['current', `This test case: ${clip(cur.title, 40)}`]);
    for (const s of suites) opts.push([`suite:${s}`, `Suite: ${s} (${cases.filter(c => c.suite === s).length})`]);
    const ready = cases.filter(c => c.state === 'Ready').length;
    if (ready) opts.push(['ready', `Ready to import (${ready})`]);
    const el = h('select', { class: 'field' }, opts.map(([v, l]) => h('option', { value: v }, l)));
    el.value = 'all';
    el.pick = () => {
      const v = el.value;
      if (v === 'current') return [cur];
      if (v === 'ready') return cases.filter(c => c.state === 'Ready');
      if (v.startsWith('suite:')) return cases.filter(c => c.suite === v.slice(6));
      return cases;
    };
    return el;
  }

  async function exportDialog() {
    const scope = scopeSelect();
    const o = state.exportOpts;
    const r = await ask({
      title: 'Export CSV for ADO',
      body: h('p', {}, `For Test Plans → Import test cases from CSV. Blocks are ${{ inline: 'written out every time', once: 'written out once, then repeated by step number', name: 'named in one step' }[o.blocks]} and repeats ${o.repeats === 'text' ? 'say “Repeat steps …”' : 'are written out'} (change this on a case’s Preview tab). The file also opens in Excel.`),
      extra: [h('span', { class: 'lbl' }, 'Which test cases'), scope],
      buttons: [{ label: 'Cancel' }, { label: 'Save CSV…', value: 'ok', primary: true }],
    });
    if (!r) return;
    const cases = scope.pick();
    const name = state.mode === 'folder' ? S.slugify(baseName(state.root)) : 'stepwise';
    saveExport(`${name}-${new Date().toISOString().slice(0, 10)}.csv`, S.toCSV(P(), cases, o), plural(cases.length, 'test case'));
  }

  // ---------- Work with AI ----------
  // Stepwise doesn't run an assistant itself. It opens the folder in the one you use (Claude's
  // desktop app, Claude Code in a terminal, or Codex), signed in to your own account, through the
  // link each one registers, with a short prompt typed in but not sent. Whatever the assistant
  // changes shows up under Outside changes, to keep or undo.

  const ASSISTANTS = {
    claude: {
      name: 'Claude', label: 'Claude (desktop app)', after: 'Confirm the folder when Claude asks.',
      missing: 'The Claude desktop app isn’t installed.', get: 'Get Claude', url: 'https://claude.ai/download',
    },
    'claude-code': {
      name: 'Claude Code', label: 'Claude Code (terminal)', after: 'It opens in a new terminal window.',
      missing: 'Claude Code’s links aren’t set up. Install Claude Code, run claude in a terminal and send it any message once, then try again.',
      get: 'How to install', url: 'https://code.claude.com/docs/en/setup',
    },
    codex: {
      name: 'Codex', label: 'Codex', after: '',
      missing: 'The Codex app isn’t installed. It’s available for macOS and Windows.', get: 'Get Codex', url: 'https://developers.openai.com/codex/app',
    },
  };
  const assistant = () => ASSISTANTS[state.settings.assistant] ? state.settings.assistant : 'claude';
  const assistantName = () => ASSISTANTS[assistant()].name;

  // With `live`, a change is saved straight away (and `live` called); otherwise the caller saves it.
  function assistantSelect(live) {
    const el = h('select', { class: 'field', 'aria-label': 'AI assistant' },
      Object.entries(ASSISTANTS).map(([v, a]) => h('option', { value: v }, a.label)));
    el.value = assistant();
    if (live) el.addEventListener('change', () => { setAssistant(el.value); live(); });
    return el;
  }

  // Kept in Stepwise's own settings (the app's config folder), not in the test case folder.
  function setAssistant(value) {
    if (!ASSISTANTS[value] || value === state.settings.assistant) return;
    saveSettings({ assistant: value });
  }

  function needFolder() {
    return ask({
      title: 'Open a folder first',
      body: 'Your AI assistant works directly on the test case files, so open (or set up) a folder for them first. The sample project lives inside Stepwise, so there are no files to work on.',
      buttons: [{ label: 'Cancel' }, { label: 'Open folder…', value: 'open', primary: true }],
    }).then(r => { if (r) openFolder(); });
  }

  // The prompts point at a workflow in AGENTS.md. If the folder doesn't have it yet, offer to add it.
  async function ensureWorkflows() {
    if (W.hasWorkflows(await readText('AGENTS.md').catch(() => null))) return true;
    const r = await ask({
      title: 'Add the AI instructions first?',
      body: 'This prompt asks the assistant to follow a workflow in AGENTS.md, which this folder doesn’t have yet. Stepwise can add AGENTS.md and the other instruction files (an AGENTS.md you edited keeps its text).',
      buttons: [{ label: 'Cancel' }, { label: 'Open without them', value: 'skip' }, { label: 'Add files', value: 'add', primary: true }],
    });
    if (r === 'add') await addAiFiles();
    return !!r;
  }

  // Opens the folder in the chosen assistant, with the prompt typed in for you to check and send.
  async function handOff(prompt = '') {
    if (state.mode !== 'folder') return needFolder();
    await flush(); // so the assistant reads what you see
    if (prompt && !(await ensureWorkflows())) return;
    const a = ASSISTANTS[assistant()];
    try {
      await invoke('open_assistant', { assistant: assistant(), prompt });
      toast(`Opened in ${a.name}. ${prompt ? 'Check the prompt, then send it. ' : ''}${a.after}`.trim(), null, 6000);
    } catch (e) {
      if (e === 'not-installed') toast(a.missing, { label: a.get, run: () => openWeb(a.url) }, 12000);
      else toast(`Couldn’t open ${a.name}: ${e}`);
    }
  }

  // The prompt travels in a link that another app turns into a command. Only name a case whose
  // file name is plain letters, digits, dots, dashes and underscores, so nothing in it can mean
  // anything to that app or a shell.
  const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

  function reviewCase(c) {
    if (!SAFE_ID.test(c.id)) return toast('To review this case from here, rename its file to use only letters, digits and dashes.', null, 6000);
    handOff(W.prompts.reviewCase(pathOf(c)));
  }

  async function aiDialog() {
    if (state.mode !== 'folder') return needFolder();
    const cur = currentItem();
    const count = Object.keys(P().cases).length;
    const run = fn => () => { $('#dialog').close(); fn(); };
    const action = (label, sub, fn, primary) => h('button', { class: `claude-action${primary ? ' primary' : ''}`, type: 'button', onclick: run(fn) },
      h('span', { class: 'ca-label' }, label), h('span', { class: 'ca-sub' }, sub));
    const openLabel = h('span', { class: 'ca-label' }, `Open in ${assistantName()}`);
    const open = h('button', { class: 'claude-action primary', type: 'button', onclick: run(() => handOff()) },
      openLabel, h('span', { class: 'ca-sub' }, `Start a session in “${folderLabel(state.current)}”`));
    const select = assistantSelect(() => { openLabel.textContent = `Open in ${assistantName()}`; });
    await ask({
      title: 'Work with AI',
      body: h('div', {},
        h('p', {}, 'Opens this folder in your AI assistant, with your own account. Prompts are typed in for you to check before sending. Anything it changes shows up under Outside changes, to keep or undo.'),
        h('label', { class: 'lbl' }, 'Assistant'), select,
        h('div', { class: 'claude-actions', style: 'margin-top:14px' },
          open,
          cur && cur.kind === 'case' ? action('Review this case', cur.title || 'Untitled', () => reviewCase(cur)) : null,
          count ? action('Review all cases', plural(count, 'test case'), () => handOff(W.prompts.reviewAll())) : null,
          action('Draft cases from a user story', 'Paste the story into the prompt', () => handOff(W.prompts.draft())),
          count > 1 ? action('Find steps worth reusing', 'Repeated steps that could become blocks', () => handOff(W.prompts.findBlocks())) : null,
          action('New cases from transcript', 'Paste what you said while testing on a device', transcriptDialog))),
      buttons: [{ label: 'Close' }],
    });
  }

  // You narrate while testing, record it, and paste (or drop) the transcript here. Stepwise saves it
  // in the folder under transcripts/ and points the assistant at that file: a link can't carry a
  // long transcript, and the file keeps a record of the session.
  async function transcriptDialog() {
    if (state.mode !== 'folder') return needFolder();
    const title = h('input', { class: 'field', placeholder: 'What you tested, e.g. Expense approval on iPhone' });
    const text = h('textarea', { class: 'field transcript', rows: 10, placeholder: 'Paste the transcript here, or drop a text file (.txt, .md, .vtt, .srt) on this box.' });
    const error = h('p', { class: 'field-error' });
    text.addEventListener('dragover', e => { e.preventDefault(); text.classList.add('drop'); });
    text.addEventListener('dragleave', () => text.classList.remove('drop'));
    text.addEventListener('drop', async e => {
      e.preventDefault();
      text.classList.remove('drop');
      const file = e.dataTransfer.files[0];
      if (!file) return;
      if (file.size > 5e6) { error.textContent = 'That file is too big for a transcript (over 5 MB).'; return; }
      text.value = await file.text();
      if (!title.value.trim()) title.value = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      error.textContent = '';
    });
    // Transcripts are saved in the folder, which may be a repository shared with the client: say so,
    // and offer (never assume) to keep them out of git.
    const privacy = await invoke('transcript_privacy').catch(() => ({ inGit: false, ignored: false }));
    const ignore = privacy.inGit && !privacy.ignored ? h('input', { type: 'checkbox' }) : null;
    const r = await ask({
      title: 'New cases from transcript',
      body: h('div', {},
        h('p', {}, `Stepwise saves the transcript in this folder under transcripts/, then opens ${assistantName()} with a prompt to turn it into test cases. Nothing is sent until you send it there.`),
        h('p', { class: 'help' }, privacy.inGit
          ? (privacy.ignored
            ? 'This folder is in a git repository whose .gitignore already leaves transcripts/ out, so they won’t be committed.'
            : 'This folder is in a git repository, so a transcript could be committed and shared with everyone who has the repository, including a client.')
          : 'Anyone who can open this folder (a shared drive, a synced folder) can read the transcripts.'),
        ignore ? h('label', { class: 'check' }, ignore, 'Keep transcripts out of git (adds transcripts/ to this folder’s .gitignore)') : null,
        h('p', { class: 'help' }, 'The assistant reuses your blocks, uses repeat steps where you repeat yourself, leaves a TODO wherever you didn’t say what should happen, and lists its open questions.')),
      extra: [h('span', { class: 'lbl' }, 'Title'), title, h('span', { class: 'lbl', style: 'margin-top:10px' }, 'Transcript'), text, error],
      buttons: [{ label: 'Cancel' }, { label: `Save and open ${assistantName()}`, value: 'ok', primary: true }],
      validate() {
        error.textContent = text.value.trim() ? '' : 'Paste or drop a transcript first.';
        return !error.textContent;
      },
    });
    if (!r) return;
    if (ignore && ignore.checked) {
      try { await invoke('ignore_transcripts'); } catch (e) { toast(`Couldn’t update .gitignore: ${e}`); }
    }
    const now = new Date();
    let path;
    try {
      path = await invoke('save_transcript', { name: W.transcriptName(title.value, now), text: W.transcriptFile(title.value, text.value, now) });
    } catch (e) {
      return toast(`Couldn’t save the transcript: ${e}`);
    }
    await handOff(W.prompts.transcript(path));
  }

  async function settingsDialog() {
    const browsers = await loadBrowsers();
    const url = h('input', { class: 'field', value: P().settings.adoBaseUrl || '', placeholder: ADO_PLACEHOLDER, 'aria-label': 'ADO project URL' });
    const buttons = [{ label: 'Cancel' }, { label: 'Save', value: 'ok', primary: true }];
    if (state.mode === 'demo') buttons.unshift({ label: 'Reset demo data', value: 'reset', cls: 'ghost apart' });
    const addFiles = state.mode === 'folder' ? h('p', { class: 'help' },
      h('button', {
        class: 'link', type: 'button',
        async onclick() {
          $('#dialog').close();
          const n = await addAiFiles();
          toast(n ? `Added or updated ${plural(n, 'file')} for AI assistants` : 'The AI instruction files are up to date');
        },
      }, 'Add or update the AI instruction files'), ' (AGENTS.md, CLAUDE.md and the Claude commands). Edits you made to AGENTS.md are kept.') : null;
    const ai = assistantSelect();
    const browser = browserSelect(browsers);
    await loadConnection();
    // "With copy and paste" only shows once it's been needed or chosen.
    const offerClipboard = state.settings.send_with === 'clipboard' || LS.get('sw.clipboardSeen', false);
    const sendWith = h('select', { class: 'field', 'aria-label': 'Send to ADO uses' },
      state.settings.send_with ? null : h('option', { value: '' }, 'Ask the first time'),
      h('option', { value: 'extension' }, 'Browser extension'),
      offerClipboard ? h('option', { value: 'clipboard' }, 'Browser extension, with copy and paste') : null,
      h('option', { value: 'cells' }, 'Cell by cell (no extension)'));
    sendWith.value = state.settings.send_with || '';
    const autoFill = h('input', { type: 'checkbox', checked: state.settings.auto_fill !== false });
    const conn = connSummary();
    let toSetup = false;
    const r = await ask({
      title: 'Settings',
      cls: 'settings',
      extra: [h('h3', {}, 'Azure DevOps'),
        h('label', { class: 'set' }, h('span', { class: 'lbl' }, 'ADO project URL'), url),
        h('p', { class: 'help' }, 'Makes work item IDs clickable, and is where Send to ADO opens. Saved in the folder’s stepwise.json, so teammates share it.'),
        h('div', { class: 'two-up' },
          h('label', {}, h('span', { class: 'lbl' }, 'Open ADO in'), browser),
          h('label', {}, h('span', { class: 'lbl' }, 'Send to ADO uses'), sendWith)),
        h('label', { class: 'check' }, autoFill,
          h('span', {}, 'Fill the new Test Case as soon as it opens', h('span', { class: 'check-sub' }, 'Off: the page waits for a click on Fill from Stepwise. Updates always wait for your click.'))),
        h('p', { class: 'set-line' }, h('span', { class: `dot ${conn.ok ? 'on' : ''}` }), conn.text,
          h('button', { class: 'link', type: 'button', onclick() { toSetup = true; $('#dialog').close(); } }, 'Browser connection…')),
        h('h3', {}, 'AI assistant'),
        h('label', { class: 'set' }, h('span', { class: 'lbl' }, 'Work with AI opens'), ai),
        addFiles],
      buttons,
    });
    if (toSetup) return setupDialog();
    if (r === 'reset') {
      state.project = loadFiles(window.StepwiseSample);
      LS.set('sw.demo', null);
      LS.set('sw.demoRuns', null);
      delete state.running.demo;
      saveRunning();
      await loadRuns();
      selectFirst();
      renderAll();
      return;
    }
    if (!r) return;
    saveSettings({
      assistant: ASSISTANTS[ai.value] ? ai.value : state.settings.assistant,
      browser: browser.value || null,
      send_with: sendWith.value || null,
      auto_fill: autoFill.checked,
    });
    const value = url.value.trim();
    if (value && !safeBaseUrl(value)) {
      toast('Use a web address starting with https://');
      return;
    }
    P().settings.adoBaseUrl = value;
    touch('settings');
    renderAll();
  }

  // ---------- output ----------

  // Puts both formatted (HTML) and plain text on the clipboard, so bold survives a paste into ADO.
  // The Rust side writes it, which works the same in every system webview.
  function copyRich(md) {
    return copyText(S.inlineToPlain(md), S.inlineToHtml(md));
  }

  async function copyText(text, html) {
    try {
      await invoke('copy_text', { text, html: html ?? null });
      return true;
    } catch (e) {
      console.error(e);
      toast("Couldn't copy to the clipboard");
      return false;
    }
  }

  // Asks where to save the file (the Rust side shows the save dialog and writes it).
  async function saveExport(name, text, what) {
    try {
      const path = await invoke('export_file', { name, text });
      if (path) toast(what ? `Saved ${what} to ${baseName(path)}` : `Saved ${baseName(path)}`);
    } catch (e) {
      toast(`Couldn't save the file: ${e}`);
    }
  }

  function toast(msg, action, ms) {
    const t = $('#toast');
    t.replaceChildren(...[h('span', {}, msg), action && h('button', { type: 'button', onclick() { action.run(); t.classList.remove('show'); } }, action.label)].filter(Boolean));
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), ms || (action ? 7000 : 2600));
  }

  // ---------- boot ----------

  $('#search').addEventListener('input', e => { state.search = e.target.value; renderSide(); });
  $('#scrim').addEventListener('click', () => { setDrawer('side', false); setDrawer('panel', false); });
  // The floating row tools step aside while you type, and come back when the mouse moves.
  $('#main').addEventListener('keydown', e => { if (e.target.closest?.('.cell')) $('#main').classList.add('typing'); });
  $('#main').addEventListener('mousemove', () => $('#main').classList.remove('typing'));
  $('#switcher').addEventListener('beforetoggle', e => { if (e.newState === 'open') renderSwitcher(); });
  $('#switcher').addEventListener('toggle', e => {
    if (e.newState !== 'open') return;
    placeSwitcher();
    $('#switcher .menu-item[aria-current="true"], #switcher .menu-item')?.focus();
  });
  setupPops();
  window.addEventListener('resize', () => {
    if (menuOpen()) placeSwitcher();
    for (const id of Object.keys(POPS)) if (popOpen(id)) placePop(id);
    if (keysOpen()) placeKeys();
    closePicker(false);
  });
  renderKeys();
  // Hidden until it's placed, so it never shows for a frame in the corner.
  $('#keys').addEventListener('beforetoggle', e => { if (e.newState === 'open') $('#keys').style.visibility = 'hidden'; });
  $('#keys').addEventListener('toggle', e => {
    if (e.newState !== 'open') return;
    placeKeys();
    $('#keys').style.visibility = '';
  });
  // The picker closes when you click elsewhere or scroll the editor. Just after it opens, the
  // editor may still be scrolling the new row into view: then it follows the row instead.
  document.addEventListener('pointerdown', e => {
    if (pk && !e.target.closest('#picker') && !pk.trigger.contains(e.target)) closePicker(false);
  }, true);
  $('#main').addEventListener('scroll', () => {
    if (!pk) return;
    if (performance.now() - pk.at < 300) placePicker(); else closePicker(false);
  });
  // Escape closes the shortcuts first, without also clearing the step selection.
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && keysOpen()) { e.preventDefault(); e.stopPropagation(); setKeys(false); }
  }, true);
  for (const mq of [WIDE_SIDE, WIDE_PANEL, ROOM_FOR_RAIL]) mq.addEventListener('change', () => { applyLayout(); renderTop(); renderPanel(); });
  applyLayout();
  // Without the popover API, close the folder menu and the shortcuts on a click elsewhere or Escape.
  if (!hasPopover) {
    document.addEventListener('pointerdown', e => {
      if (menuOpen() && !e.target.closest('#switcher, .proj')) setMenu(false);
      if (keysOpen() && !e.target.closest('#keys, #main .keys-btn')) setKeys(false);
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen()) setMenu(false); });
  }
  document.addEventListener('keydown', runKeys);
  window.addEventListener('focus', refreshRuns);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  // Web links (ADO work items, docs) open in a browser rather than inside the app: ADO's in the
  // browser chosen for it.
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || !/^https?:/i.test(a.href)) return;
    e.preventDefault();
    openWeb(a.href);
  });
  // A paste anywhere of something from the browser extension: a Test Case copied from ADO (added,
  // or updated if it's already here), a receipt with the ADO ID a sent case was saved as, or the
  // answer to Check the extension. Any other paste carries on as usual.
  document.addEventListener('paste', e => {
    const html = e.clipboardData?.getData('text/html');
    const receipt = S.decodeReceipt(html);
    const d = receipt ? null : S.decodeAdoClip(html);
    if (!receipt && !d) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    markExtensionSeen();
    const dlg = $('#dialog');
    if (receipt?.kind === 'check-ok') {
      state.extCheck = { browser: receipt.browser, version: receipt.version };
      if (dlg.open && setupView) return setupView.checked();
      if (dlg.open && !dlg.querySelector('[data-ado-paste]')) return toast('The Stepwise extension is working.');
      if (dlg.open) dlg.close();
      return toast(`The Stepwise extension is working${receipt.browser ? ` in ${receipt.browser}` : ''}.`);
    }
    if (dlg.open) {
      if (!dlg.querySelector('[data-ado-paste], [data-setup]')) return toast(`Close the dialog, then paste the ${receipt ? 'receipt' : 'ADO test case'} again.`);
      dlg.close();
    }
    if (receipt) onReceipt(receipt); else importAdoCase(d);
  }, true);
  // Files dropped anywhere but a drop box would make the window navigate to them.
  for (const type of ['dragover', 'drop']) {
    document.addEventListener(type, e => { if (e.dataTransfer?.types?.includes('Files') && !e.defaultPrevented) e.preventDefault(); });
  }
  listen('workspace-changed', onExternalChanges);
  listen('bridge-request', onBridgeRequest);
  listen('copy-next', onCopyShortcut);
  listen('watch-error', ({ root, error }) => {
    if (root === state.root && !state.watchWarned) toast(watchProblem(error), null, 12000);
  });
  // Closing the window waits for the last edits to be saved, and for you to settle any conflict.
  listen('close-requested', async () => {
    invoke('hold_close');
    if (await settle('quit')) invoke('quit');
  });
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); flush(); }
    if ((e.metaKey || e.ctrlKey) && e.key === '[' && !$('#dialog').open && currentItem()?.kind === 'block' && backFromBlock()) e.preventDefault();
    if ((e.metaKey || e.ctrlKey) && e.key === 'o' && !$('#dialog').open) { e.preventDefault(); setMenu(!menuOpen()); }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && (e.key === '\\' || e.code === 'Backslash') && !$('#dialog').open) { e.preventDefault(); toggleWriting(); }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.code === 'KeyT' && !$('#dialog').open) { e.preventDefault(); nextTodo(); }
    if (e.key === 'Escape' && !$('#dialog').open) {
      if ($('.app').matches('.side-open, .panel-open')) { setDrawer('side', false); setDrawer('panel', false); }
      else if (state.picked.size) { state.picked.clear(); rerenderMain(); }
    }
  });

  async function boot() {
    const demo = LS.get('sw.demo', null);
    state.project = loadFiles(demo || window.StepwiseSample);
    const saved = LS.get('sw.sel', null);
    state.sel = saved;
    await loadRuns();
    if (!canOpen(saved)) selectFirst();
    renderAll();
    state.folders = await invoke('load_folders').catch(() => []);
    const stored = await invoke('load_settings').catch(() => null);
    if (stored && typeof stored === 'object') {
      Object.assign(state.settings, {
        assistant: stored.assistant || null, browser: stored.browser || null,
        send_with: ['extension', 'clipboard', 'cells'].includes(stored.send_with) ? stored.send_with : null,
        extension_seen: !!stored.extension_seen,
        auto_fill: stored.auto_fill !== false,
      });
    }
    await loadConnection();
    renderTop();
    // Reopen the folder you were last working in.
    const first = state.folders[0];
    if (first && LS.get('sw.mode', 'folder') !== 'demo') await openFolder(first.path, { entry: first, quiet: true });
    else linkHeld();
  }
  boot();
})();
