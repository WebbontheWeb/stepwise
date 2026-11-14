// Stepwise for Azure DevOps.
//
// One rule on ADO's pages: paste brings a case in, a click takes one out.
// - ⌘V of a case sent from Stepwise fills a new Test Case, or (after a review) updates one that
//   already has steps, by typing into ADO's own form the way you would.
// - The Stepwise button in the work item's toolbar always says what you can do next; on a saved
//   Test Case it copies the case for Stepwise, and after you save a case filled from Stepwise it
//   copies the new ID back.
// It never calls ADO's API, never makes network calls, and never presses Save.
//
// Everything crosses on the clipboard as HTML with a hidden data attribute (see payload.js), next
// to a readable version, so a paste anywhere else just shows text.

(() => {
  // The background worker adds this to ADO tabs that were open before installing; don't run twice.
  if (window.__stepwiseExtension) return;
  window.__stepwiseExtension = true;

  const RT = globalThis.chrome?.runtime;
  const VERSION = RT?.getManifest?.().version || 'dev';
  const BROWSER = (navigator.userAgentData?.brands || []).map(b => b.brand).find(b => /Edge|Chrome|Brave|Opera|Vivaldi|Arc/.test(b) && !/Chromium/.test(b))
    || (/Edg\//.test(navigator.userAgent) ? 'Microsoft Edge' : 'Chrome');
  const MOD = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+';

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function waitFor(fn, timeout = 3000) {
    const end = Date.now() + timeout;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(50);
    }
  }
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  // ---------- clipboard contents ----------

  // payload.js (loaded first) checks the payload's shape; clean() rebuilds its HTML.
  const readPayload = dt => StepwisePayload.decodePayload(dt && dt.getData('text/html'), clean);

  // Keeps only text and the formatting Stepwise writes, with no attributes. Parsing happens in an
  // inert document, so nothing in the input runs; anything else is unwrapped to its text.
  const KEEP = new Set(['STRONG', 'B', 'EM', 'I', 'BR', 'P', 'DIV']);
  function clean(html) {
    const src = new DOMParser().parseFromString(html, 'text/html').body;
    const out = document.implementation.createHTMLDocument('');
    const copy = (from, to) => {
      for (const n of from.childNodes) {
        if (n.nodeType === Node.TEXT_NODE) to.append(out.createTextNode(n.textContent));
        else if (n.nodeType !== Node.ELEMENT_NODE || ['SCRIPT', 'STYLE', 'TEMPLATE'].includes(n.tagName)) continue;
        else if (KEEP.has(n.tagName)) copy(n, to.appendChild(out.createElement(n.tagName.toLowerCase())));
        else copy(n, to);
      }
    };
    copy(src, out.body);
    return out.body.innerHTML;
  }

  // What a cell says, ignoring how ADO wraps it: text with **bold** / *italic* markers and line
  // breaks. Two cells that read the same compare equal however their HTML differs.
  function canon(html) {
    const body = new DOMParser().parseFromString(html || '', 'text/html').body;
    let out = '';
    const walk = (node, b, i) => {
      for (const n of node.childNodes) {
        if (n.nodeType === Node.TEXT_NODE) { out += (b ? '\u0001' : '') + (i ? '\u0002' : '') + n.textContent.replace(/ /g, ' ') + (i ? '\u0002' : '') + (b ? '\u0001' : ''); continue; }
        if (n.nodeType !== Node.ELEMENT_NODE) continue;
        if (n.tagName === 'BR') { out += '\n'; continue; }
        if (/^(P|DIV|LI)$/.test(n.tagName) && out && !out.endsWith('\n')) out += '\n';
        walk(n, b || /^(B|STRONG)$/.test(n.tagName), i || /^(I|EM)$/.test(n.tagName));
      }
    };
    walk(body, false, false);
    return out.replace(/\u0001\u0001|\u0002\u0002/g, '').split('\n').map(l => l.trim()).join('\n').replace(/\n+/g, '\n').trim();
  }

  // Writes HTML and text to the clipboard. Works from a click (or a paste): the browser only lets
  // a page write the clipboard in answer to something you did.
  function copyToClipboard(html, text) {
    const onCopy = e => {
      e.clipboardData.setData('text/html', html);
      e.clipboardData.setData('text/plain', text);
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    document.addEventListener('copy', onCopy, true);
    try {
      return document.execCommand('copy');
    } finally {
      document.removeEventListener('copy', onCopy, true);
    }
  }
  async function writeClipboard(html, text) {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }),
      })]);
      return true;
    } catch {
      return copyToClipboard(html, text);
    }
  }

  // ---------- typing into ADO's form ----------

  // The steps grid saves a cell from its blur handler, and only for the cell its focus handler saw.
  // A page without window focus gets no focus or blur events from focus()/blur(), so send them.
  function focusOn(el) {
    el.focus();
    if (!document.hasFocus()) el.dispatchEvent(new FocusEvent('focus'));
  }
  function leave(el) {
    el.blur();
    if (!document.hasFocus()) el.dispatchEvent(new FocusEvent('blur'));
  }
  // Inserts the way a paste would, so ADO's own handlers see the change. Empty HTML empties it.
  function typeInto(el, html, plain) {
    focusOn(el);
    document.execCommand('selectAll');
    if (html) document.execCommand('insertHTML', false, html);
    else if (plain) document.execCommand('insertText', false, plain);
    else document.execCommand('delete');
  }
  function press(el) {
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, button: 0 }));
    }
  }

  const titleInput = () => document.querySelector('input[aria-label="Title field"]');
  const stepsRoot = () => document.querySelector('.test-steps-control');
  const stepRows = () => [...document.querySelectorAll('.test-steps-list .grid-canvas .grid-row')];
  const cellEditor = (row, col) => row && row.querySelectorAll('.grid-cell')[col]?.querySelector('[contenteditable]');
  const addRow = () => stepRows().find(r => r.querySelector('.test-steps-lastrow'));
  const realRows = () => stepRows().filter(r => !r.querySelector('.test-steps-lastrow'));
  const stepCount = () => realRows().length;
  // The steps grid is only on the page while the Steps tab is showing, so the tab title counts too.
  const isTestCase = () => !!(titleInput() && (stepsRoot() || /^(New )?Test Case\b/.test(document.title)));
  const isReadOnly = () => { const t = titleInput(); return !!(t && (t.readOnly || t.disabled)) || (isTestCase() && !addRow()); };
  // Shared steps show as one row standing for another work item; Stepwise can't rewrite those.
  const hasSharedSteps = () => realRows().some(r => r.querySelector('.bowtie-step-shared, .shared-step-title, .shared-step-link, a[href*="_workitems/edit"]'));

  // The open work item's ID: from the URL (…/_workitems/edit/123, or ?workitem=123 on a board),
  // else from the tab title ("Test Case 123 …"). None for a new, unsaved work item.
  function workItemId() {
    const m = location.pathname.match(/\/_workitems\/edit\/(\d+)/) || location.search.match(/[?&]workitem=(\d+)/) ||
      document.title.match(/^Test Case (\d+)\b/);
    return m ? m[1] : null;
  }
  // ADO marks a work item with unsaved changes with "*" in the tab title ("Test Case 1002* …").
  const isDirty = () => /^(New Test Case \d*|Test Case \d+)\*/.test(document.title);

  // The grid redraws rows as it saves them, so rows are always looked up again by index.
  async function editCell(index, col) {
    const ed = cellEditor(realRows()[index], col);
    if (!ed) return null;
    if (ed.getAttribute('contenteditable') !== 'true') press(ed);
    return waitFor(() => {
      const e = cellEditor(realRows()[index], col);
      return e && e.getAttribute('contenteditable') === 'true' ? e : null;
    });
  }

  async function setCell(index, col, html, what) {
    const ed = await editCell(index, col);
    if (!ed) throw new Error(`couldn't edit ${what}`);
    typeInto(ed, html);
    await sleep(30);
    leave(ed);
    // Check what the grid kept, not just what was typed.
    const want = canon(html);
    const kept = await waitFor(() => {
      const e = cellEditor(realRows()[index], col);
      return e && canon(e.innerHTML) === want;
    }, 1500);
    if (!kept) throw new Error(`${what} didn't stick`);
  }

  async function appendStep(step, n) {
    const before = realRows().length;
    const row = addRow();
    if (!row) throw new Error(`couldn't add step ${n}`);
    press(cellEditor(row, 1));
    // Starting a step turns the "add a step" row into a step and adds a new one below.
    if (!(await waitFor(() => realRows().length > before))) throw new Error(`couldn't start step ${n}`);
    await setCell(before, 1, step.action, `step ${n}'s action`);
    if (step.expected) await setCell(before, 2, step.expected, `step ${n}'s expected result`);
  }

  // Selects a step by its number and uses the grid's own Delete step command.
  async function deleteStep(index) {
    const before = realRows().length;
    const num = realRows()[index]?.querySelector('.grid-cell');
    const del = stepsRoot()?.querySelector('li[command="delete-step"] .menu-item-icon');
    if (!num || !del) throw new Error(`couldn't delete step ${index + 1}`);
    press(num);
    await sleep(150);
    del.click();
    if (!(await waitFor(() => realRows().length < before, 2000))) throw new Error(`couldn't delete step ${index + 1}`);
  }

  function tab(name) {
    return [...document.querySelectorAll('[role="tab"]')].find(t => t.innerText.trim() === name);
  }
  // The Description editor only exists while the Summary tab is open.
  async function withSummary(fn) {
    const summary = tab('Summary');
    if (summary) { summary.click(); await sleep(200); }
    try {
      const ed = await waitFor(() => document.querySelector('[contenteditable][aria-label="Description"]'), 2500);
      return await fn(ed);
    } finally {
      tab('Steps')?.click();
      await sleep(100);
    }
  }
  const readDescription = () => withSummary(ed => (ed ? clean(ed.innerHTML) : '').replace(/^(<div><br><\/div>|<p><br><\/p>|<br>)$/, ''));
  const writeDescription = html => withSummary(async ed => {
    if (!ed) throw new Error("couldn't find the Description field");
    press(ed);
    await sleep(100);
    typeInto(ed, html);
    leave(ed);
  });

  function readSteps() {
    return realRows().map(r => {
      const [, a, e] = r.querySelectorAll('.grid-cell');
      const html = c => (c ? clean((c.querySelector('[contenteditable]') || c).innerHTML) : '');
      return { action: html(a), expected: html(e) };
    });
  }

  // ---------- writing a case into the form ----------

  // `run` tracks the current fill or update so Stop (or you clicking into the form) can halt it
  // between cells, and Carry on can pick it up.
  let run = null;
  const stopped = () => run && run.stop;

  // How the form's steps differ from the case's: cells to rewrite, steps to add or remove.
  function stepPlan(current, target) {
    const changes = [];
    for (let i = 0; i < Math.min(current.length, target.length); i++) {
      if (canon(current[i].action) !== canon(target[i].action)) changes.push({ i, col: 1, html: target[i].action, what: `step ${i + 1}'s action` });
      if (canon(current[i].expected) !== canon(target[i].expected)) changes.push({ i, col: 2, html: target[i].expected, what: `step ${i + 1}'s expected result` });
    }
    return { changes, add: target.slice(current.length), remove: Math.max(0, current.length - target.length) };
  }

  async function writeCase(data, { title = true, description = true } = {}) {
    const total = data.steps.length;
    const progress = k => setState({ kind: 'filling', done: k, total });
    if (title && titleInput().value.trim() !== data.title.trim()) {
      typeInto(titleInput(), null, data.title);
      leave(titleInput());
    }
    const plan = stepPlan(readSteps(), data.steps);
    const changed = new Set(plan.changes.map(c => c.i));
    let k = total - changed.size - plan.add.length;
    progress(k);
    let last = -1;
    for (const c of plan.changes) {
      if (stopped()) return false;
      await setCell(c.i, c.col, c.html, c.what);
      if (c.i !== last) { last = c.i; progress(++k); }
    }
    for (let j = 0; j < plan.remove; j++) {
      if (stopped()) return false;
      await deleteStep(realRows().length - 1);
    }
    for (const [j, step] of plan.add.entries()) {
      if (stopped()) return false;
      await appendStep(step, total - plan.add.length + j + 1);
      progress(++k);
    }
    if (stepCount() !== total) throw new Error(`expected ${total} steps but the form has ${stepCount()}`);
    if (description && data.description != null && canon(await readDescription()) !== canon(data.description)) {
      if (stopped()) return false;
      await writeDescription(data.description);
    }
    return true;
  }

  // A one-line summary of what an update would change.
  async function describeUpdate(data) {
    const plan = stepPlan(readSteps(), data.steps);
    const changed = new Set(plan.changes.map(c => c.i)).size;
    const parts = [];
    parts.push(titleInput().value.trim() === data.title.trim() ? 'Title: no change' : 'Title changes');
    const s = [changed && `${changed} changed`, plan.add.length && `${plan.add.length} added`, plan.remove && `${plan.remove} removed`].filter(Boolean);
    parts.push(s.length ? `Steps: ${s.join(', ')}` : 'Steps: no change');
    const descSame = canon(await readDescription()) === canon(data.description || '');
    parts.push(descSame ? 'Description: no change' : 'Description changes');
    return { text: parts.join(' · '), same: !s.length && descSame && titleInput().value.trim() === data.title.trim() };
  }

  const age = iso => {
    const ms = Date.now() - Date.parse(iso || '');
    if (!(ms > 10 * 60 * 1000)) return '';
    const m = Math.round(ms / 60000);
    return m < 90 ? `, copied ${m} minutes ago` : `, copied ${Math.round(m / 60)} hours ago`;
  };
  const named = data => `“${data.title}”${age(data.copied_at)}`;

  async function go(data, mode) {
    const fromId = workItemId();
    run = { data, mode, stop: false, fromId };
    const total = data.steps.length;
    try {
      setState({ kind: 'filling', done: 0, total });
      const finished = await writeCase(data);
      if (!finished) {
        setState({ kind: 'stopped', at: stepCount(), total, reason: 'You stopped it.' });
        openPanel();
        return;
      }
      run = null;
      const todo = data.todos ? ` ${plural(data.todos, 'cell')} still say TODO.` : '';
      setState({
        kind: 'filled', data, mode, todo, fromId, sawDirty: isDirty(),
        message: mode === 'fill'
          ? `Filled: title, ${plural(total, 'step')}${data.description ? ', description' : ''}. Check it and Save.${todo}`
          : `Updated from Stepwise. Check it and Save.${todo}`,
      });
    } catch (err) {
      setState({ kind: 'stopped', at: Math.min(stepCount(), total), total, reason: `${err.message[0].toUpperCase()}${err.message.slice(1)}.` });
      openPanel();
    }
  }

  // ---------- paste: a case comes in ----------

  let busy = false;
  document.addEventListener('paste', async e => {
    const data = readPayload(e.clipboardData);
    // Stepwise's "Check the extension" opens the project's home page, not a Test Case.
    if (data && data.kind === 'check') {
      e.preventDefault();
      e.stopImmediatePropagation();
      return checkOk();
    }
    if (!isTestCase()) return;
    if (!data) {
      // An ordinary paste goes ahead. On an empty new Test Case it's probably a missed copy.
      if (!workItemId() && stepCount() === 0 && !titleInput().value.trim() && state.kind === 'idle') {
        setState({ kind: 'idle', hint: `That wasn’t a case from Stepwise. In Stepwise, click Send to ADO, then press ${MOD}V here.` });
        openPanel();
      }
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (busy || state.kind === 'filling') return;
    busy = true;
    try {
      await handle(data);
    } finally {
      busy = false;
    }
  }, true);

  async function checkOk() {
    const { html, text } = StepwisePayload.encodeCheckOk({ browser: BROWSER, version: VERSION });
    const ok = await writeClipboard(html, text);
    notice('The Stepwise extension is working.',
      ok ? `Switch back to Stepwise and press ${MOD}V there to finish.` : `Click Copy for Stepwise, then switch back to Stepwise and press ${MOD}V there.`,
      ok ? null : { label: 'Copy for Stepwise', run: () => copyToClipboard(html, text) });
  }

  async function handle(data) {
    if (isReadOnly()) return refuse('You can’t edit this test case.');
    if (hasSharedSteps()) return refuse('This test case has shared steps, which Stepwise can’t update yet.');
    const pageId = workItemId();
    if (data.ado_id && pageId && data.ado_id !== pageId) {
      return refuse(`${named(data)} is linked to #${data.ado_id}, and this is #${pageId}.`, { label: `Open #${data.ado_id}`, run: () => { location.href = location.href.replace(/\/_workitems\/edit\/\d+/, `/_workitems/edit/${data.ado_id}`); } });
    }
    if (stepCount() === 0 && !pageId) return go(data, 'fill');
    // The form already has steps: review first.
    const summary = await describeUpdate(data);
    if (summary.same) {
      setState({ kind: 'message', tone: 'good', title: `#${pageId || 'This test case'} already matches Stepwise.`, text: named(data), auto: true });
      return openPanel();
    }
    const linked = data.ado_id && data.ado_id === pageId;
    setState({
      kind: 'review', data,
      title: linked ? `Update #${pageId} from Stepwise?`
        : pageId ? `Replace #${pageId} “${titleInput().value.trim()}” with ${named(data)}?` : `Replace this Test Case’s steps with ${named(data)}?`,
      text: `${linked ? `${named(data)}. ` : ''}${summary.text}.${pageId && !linked ? ` This case isn’t linked to #${pageId} yet. After you save, click Copy ID for Stepwise to link it.` : ''} Tags, area, priority and assigned to aren’t changed.`,
      confirm: linked ? 'Update' : pageId ? 'Replace and link' : 'Replace',
      mode: linked ? 'update' : 'replace',
    });
    openPanel();
  }

  function refuse(text, action) {
    setState({ kind: 'message', tone: 'bad', title: 'Stepwise didn’t change this test case.', text, action });
    openPanel();
  }

  // ---------- after Save: the ID goes back ----------

  // Once a form filled from Stepwise is saved, its ID can go back to Stepwise. The click on the
  // button is what lets the page write the clipboard.
  function receiptFor(s) {
    return StepwisePayload.encodeReceipt({ file: s.data.file, ado_id: s.id, title: s.data.title });
  }
  // Saved means: ADO showed unsaved changes after the fill, and now shows none, on the same work
  // item — the one it started on, or (for a new one) the item it became, still holding this case.
  // Anything else (discarded, another work item opened) forgets the fill.
  const sameItem = (s, id) => (s.fromId ? id === s.fromId
    : !!id && titleInput()?.value.trim() === s.data.title.trim() && stepCount() === s.data.steps.length);
  setInterval(() => {
    if (state.kind !== 'filled') return;
    if (isDirty()) { state.sawDirty = true; return; }
    if (!state.sawDirty) return;
    const id = workItemId();
    if (!sameItem(state, id)) { setState({ kind: 'idle' }); return; }
    if (state.data.file && state.mode !== 'update') setState({ kind: 'saved', id, data: state.data });
    else setState({ kind: 'message', tone: 'good', title: `Saved #${id}.`, text: 'It matches Stepwise now.', auto: true });
  }, 700);

  // ---------- ADO → Stepwise ----------

  function fieldValue(name) {
    const label = [...document.querySelectorAll('label[for]')].find(l => l.innerText.replace(/\s/g, '') === name);
    const input = label && document.getElementById(label.getAttribute('for'));
    return input && 'value' in input ? input.value.trim() : '';
  }
  function readTags() {
    const picker = document.querySelector('.work-item-tag-picker');
    if (!picker) return [];
    return [...picker.querySelectorAll('[role="listitem"], .bolt-pill')].map(t => t.innerText.trim()).filter(t => t && t !== 'Add Tag');
  }
  async function copyCaseOut() {
    const id = workItemId();
    if (!id || !isTestCase()) throw new Error('open a saved Test Case first');
    if (isDirty()) throw new Error('save this test case first, so Stepwise gets what ADO has');
    const c = {
      id, title: titleInput().value.trim(),
      area: fieldValue('Area'), priority: fieldValue('Priority'), state: fieldValue('State'),
      assigned: document.querySelector('input[aria-label="Assigned To"]')?.value.trim() || '',
      tags: readTags(), steps: readSteps(), description: await readDescription(),
    };
    const { html, text } = StepwisePayload.encodeAdoCase(c);
    if (!(await writeClipboard(html, text))) throw new Error('the browser didn’t allow copying');
    return c;
  }

  // ---------- the toolbar button and its panel ----------

  // States: idle (nothing going on), filling, stopped, filled (waiting for Save), saved (ID ready
  // to go back), review (an update waiting for OK), message (a result or a refusal).
  let state = { kind: 'idle' };
  function setState(s) {
    state = s;
    render();
  }

  const css = document.createElement('style');
  css.textContent = `
    .swx-btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; margin-right: 8px; padding: 0 10px; border-radius: 4px;
      border: 1px solid rgba(var(--palette-neutral-20, 200, 200, 200), 1); background: transparent; color: inherit;
      font: 600 13px/1 "Segoe UI", system-ui, sans-serif; cursor: pointer; white-space: nowrap; max-width: 340px; }
    .swx-btn:hover { background: rgba(var(--palette-neutral-4, 0, 0, 0), .06); }
    .swx-btn:focus-visible { outline: 2px solid #0d6e66; outline-offset: 1px; }
    .swx-btn .swx-t { overflow: hidden; text-overflow: ellipsis; }
    .swx-btn.good { border-color: #1f8a5b; color: #1f8a5b; }
    .swx-btn.warn { border-color: #b26b00; color: #b26b00; }
    .swx-btn.bad { border-color: #c4314b; color: #c4314b; }
    .swx-btn.float { position: fixed; right: 20px; bottom: 20px; z-index: 2147483646; background: #fff; color: #201f1e; box-shadow: 0 2px 8px rgba(0,0,0,.2); }
    .swx-mark { width: 16px; height: 16px; flex: none; }
    .swx-stop { height: 32px; margin-right: 8px; padding: 0 10px; border-radius: 4px; border: 1px solid #c4314b; background: transparent; color: #c4314b; font: 600 13px/1 "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .swx-stop:focus-visible { outline: 2px solid #0d6e66; outline-offset: 1px; }
    .swx-live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .swx-notice { position: fixed; top: 16px; right: 16px; z-index: 2147483647; width: 340px; max-width: calc(100vw - 32px); padding: 14px 16px; border-radius: 8px;
      background: var(--callout-background-color, #fff); color: var(--text-primary-color, #201f1e); border: 1px solid rgba(0,0,0,.14); box-shadow: 0 8px 24px rgba(0,0,0,.22);
      font: 14px/1.45 "Segoe UI", system-ui, sans-serif; }
    .swx-notice h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: 14px; font-weight: 600; color: #1f8a5b; }
    .swx-notice p { margin: 0 0 10px; }
    .swx-notice .swx-actions { display: flex; gap: 8px; justify-content: flex-end; }
    .swx-notice button { height: 30px; padding: 0 12px; border-radius: 4px; border: 1px solid rgba(0,0,0,.2); background: transparent; color: inherit; font: 600 13px/1 "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .swx-notice button.primary { background: #0d6e66; border-color: #0d6e66; color: #fff; }
    .swx-panel { position: fixed; z-index: 2147483647; width: 340px; max-width: calc(100vw - 16px); padding: 14px 16px; border-radius: 8px;
      background: var(--callout-background-color, #fff); color: var(--text-primary-color, #201f1e);
      border: 1px solid rgba(0,0,0,.14); box-shadow: 0 8px 24px rgba(0,0,0,.22); font: 14px/1.45 "Segoe UI", system-ui, sans-serif; }
    .swx-panel h3 { margin: 0 0 4px; font-size: 14px; font-weight: 600; }
    .swx-panel p { margin: 0 0 10px; }
    .swx-panel .swx-actions { display: flex; gap: 8px; justify-content: flex-end; }
    .swx-panel button { height: 30px; padding: 0 12px; border-radius: 4px; border: 1px solid rgba(0,0,0,.2); background: transparent; color: inherit; font: 600 13px/1 "Segoe UI", system-ui, sans-serif; cursor: pointer; }
    .swx-panel button.primary { background: #0d6e66; border-color: #0d6e66; color: #fff; }
    .swx-panel.good h3 { color: #1f8a5b; } .swx-panel.bad h3 { color: #c4314b; } .swx-panel.warn h3 { color: #b26b00; }
  `;
  document.documentElement.append(css);

  const MARK = '<svg class="swx-mark" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#0d6e66"/><path d="M5 17h4.5v-4.5H14V8h5" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'swx-btn';
  btn.innerHTML = `${MARK}<span class="swx-t"></span>`;
  btn.addEventListener('click', onButton);
  const label = btn.querySelector('.swx-t');
  // Stop sits next to the button while a fill runs (a button can't hold another button).
  const stopLink = document.createElement('button');
  stopLink.type = 'button';
  stopLink.className = 'swx-stop';
  stopLink.textContent = 'Stop';
  // Screen readers hear what the button now says.
  const live = document.createElement('div');
  live.className = 'swx-live';
  live.setAttribute('role', 'status');
  document.documentElement.append(live);

  // A notice in the corner, for things that happen away from a Test Case (the set-up check).
  let noticeEl = null;
  function notice(title, text, action) {
    noticeEl?.remove();
    const n = noticeEl = document.createElement('div');
    n.className = 'swx-notice';
    n.setAttribute('role', 'alertdialog');
    n.setAttribute('aria-label', 'Stepwise');
    const h3 = document.createElement('h3');
    h3.innerHTML = MARK;
    h3.append(title);
    const p = document.createElement('p');
    p.textContent = text;
    const actions = document.createElement('div');
    actions.className = 'swx-actions';
    const close = () => { n.remove(); if (noticeEl === n) noticeEl = null; };
    if (action) {
      const a = document.createElement('button');
      a.type = 'button';
      a.className = 'primary';
      a.textContent = action.label;
      a.addEventListener('click', () => { action.run(); close(); });
      actions.append(a);
    }
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.textContent = 'OK';
    ok.addEventListener('click', close);
    actions.append(ok);
    n.append(h3, p, actions);
    document.body.append(n);
    live.textContent = `${title} ${text}`;
    (n.querySelector('button.primary') || ok).focus();
    setTimeout(close, 30000);
  }

  let panel = null;
  function closePanel() { panel?.remove(); panel = null; }
  function openPanel() {
    closePanel();
    const p = panelContent();
    if (!p) return;
    panel = document.createElement('div');
    panel.className = `swx-panel ${p.tone || ''}`;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Stepwise');
    const h3 = document.createElement('h3');
    h3.textContent = p.title;
    panel.append(h3);
    if (p.text) { const t = document.createElement('p'); t.textContent = p.text; panel.append(t); }
    const actions = document.createElement('div');
    actions.className = 'swx-actions';
    for (const a of p.actions || []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = a.label;
      if (a.primary) b.className = 'primary';
      b.addEventListener('click', () => { closePanel(); a.run(); });
      actions.append(b);
    }
    if (!(p.actions || []).length) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'OK';
      b.addEventListener('click', () => { closePanel(); if (state.kind === 'message') setState({ kind: 'idle' }); });
      actions.append(b);
    }
    panel.append(actions);
    document.body.append(panel);
    const r = btn.getBoundingClientRect();
    const w = panel.offsetWidth;
    panel.style.top = `${Math.min(r.bottom + 6, innerHeight - panel.offsetHeight - 8)}px`;
    panel.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
    (panel.querySelector('button.primary') || panel.querySelector('button'))?.focus();
  }
  document.addEventListener('pointerdown', e => { if (panel && !panel.contains(e.target) && !btn.contains(e.target)) closePanel(); }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.kind === 'filling' && run) { e.stopPropagation(); run.stop = true; return; }
    if (e.key === 'Escape' && noticeEl) { e.stopPropagation(); noticeEl.remove(); noticeEl = null; return; }
    if (e.key === 'Escape' && panel) { e.stopPropagation(); closePanel(); btn.focus(); }
    if (e.key === 'Enter' && panel && state.kind === 'review' && !e.target.closest?.('.swx-panel')) { e.preventDefault(); panel.querySelector('button.primary')?.click(); }
  }, true);

  // Clicking into the form while it's being filled pauses it rather than typing into the wrong cell.
  document.addEventListener('pointerdown', e => {
    if (run && state.kind === 'filling' && e.isTrusted && !btn.contains(e.target) && !panel?.contains(e.target)) run.stop = true;
  }, true);
  stopLink.addEventListener('click', e => { e.stopPropagation(); if (run) run.stop = true; });

  function panelContent() {
    const s = state;
    switch (s.kind) {
      case 'idle':
        if (!workItemId() || s.hint) return { title: 'Fill this Test Case from Stepwise', text: s.hint || `In Stepwise, click Send to ADO. Then press ${MOD}V here.` };
        return null;
      case 'stopped':
        return { tone: 'bad', title: `Stopped at step ${s.at + 1 > s.total ? s.total : s.at + 1} of ${s.total}`, text: s.reason,
          actions: [{ label: 'Leave it', run: () => setState({ kind: 'idle' }) }, ...(run ? [{ label: `Carry on`, primary: true, run: () => go(run.data, run.mode) }] : [])] };
      case 'filled':
        return { tone: s.todo ? 'warn' : 'good', title: s.mode === 'fill' ? 'Filled from Stepwise' : 'Updated from Stepwise', text: s.message };
      case 'saved':
        return { tone: 'good', title: `Saved as #${s.id}`, text: `Copy its ID for Stepwise, then press ${MOD}V in Stepwise to link “${s.data.title}”.`,
          actions: [{ label: 'Later', run: () => setState({ kind: 'idle' }) }, { label: 'Copy ID for Stepwise', primary: true, run: copyReceipt }] };
      case 'review':
        return { title: s.title, text: s.text, actions: [{ label: 'Cancel', run: () => setState({ kind: 'idle' }) }, { label: s.confirm, primary: true, run: () => go(s.data, s.mode) }] };
      case 'message':
        return { tone: s.tone, title: s.title, text: s.text, actions: s.action ? [{ label: 'Close', run: () => setState({ kind: 'idle' }) }, { ...s.action, primary: true }] : [] };
      default:
        return null;
    }
  }

  function copyReceipt() {
    const s = state;
    const { html, text } = receiptFor(s);
    const ok = copyToClipboard(html, text);
    setState(ok
      ? { kind: 'message', tone: 'good', title: `Copied #${s.id} for Stepwise`, text: `Switch to Stepwise and press ${MOD}V to link “${s.data.title}”.`, auto: true }
      : { kind: 'saved', id: s.id, data: s.data });
  }

  async function onButton() {
    if (panel) return closePanel();
    if (state.kind === 'filling') return;
    if (state.kind === 'saved') return copyReceipt();
    if (state.kind === 'idle' && workItemId()) {
      try {
        const c = await copyCaseOut();
        setState({ kind: 'message', tone: 'good', title: `Copied “${c.title}” (${plural(c.steps.length, 'step')})`, text: `Paste it into Stepwise with ${MOD}V.`, auto: true });
      } catch (err) {
        setState({ kind: 'message', tone: 'bad', title: 'Stepwise couldn’t copy this test case', text: `${err.message[0].toUpperCase()}${err.message.slice(1)}.` });
      }
    }
    openPanel();
  }

  function render() {
    btn.classList.remove('good', 'warn', 'bad');
    stopLink.remove();
    const s = state;
    let text;
    switch (s.kind) {
      case 'filling': text = `Filling ${Math.min(s.done + 1, s.total)} of ${s.total}…`; break;
      case 'stopped': text = `Stopped at step ${Math.min(s.at + 1, s.total)} of ${s.total}`; btn.classList.add('bad'); break;
      case 'filled': text = `${s.mode === 'fill' ? 'Filled' : 'Updated'} from Stepwise — check and Save`; btn.classList.add(s.todo ? 'warn' : 'good'); break;
      case 'saved': text = `✓ #${s.id} — Copy ID for Stepwise`; btn.classList.add('good'); break;
      case 'review': text = 'Stepwise: review the update'; break;
      case 'message': text = s.tone === 'bad' ? 'Stepwise: see why' : (s.title.length < 40 ? s.title : 'Stepwise'); if (s.tone) btn.classList.add(s.tone); break;
      default: text = workItemId() ? 'Copy for Stepwise' : `${MOD}V to fill from Stepwise`;
    }
    label.textContent = text;
    btn.title = s.kind === 'idle' && workItemId() ? 'Copy this test case for Stepwise' : text;
    if (s.kind === 'filling' && btn.parentElement) btn.after(stopLink);
    if (live.textContent !== text) live.textContent = text;
    if (panel && s.kind !== 'filling') openPanel();
    else if (s.kind === 'filling') closePanel();
    // Results fade back to idle after a while.
    clearTimeout(render.timer);
    if (s.kind === 'message' && s.auto) render.timer = setTimeout(() => { if (state === s) setState({ kind: 'idle' }); }, 8000);
  }

  // Mount the button in the work item's command bar, before Save. ADO redraws that bar, so check
  // now and then and put it back; without a command bar, it sits in the corner.
  let lastKey = '';
  function mount() {
    if (state.kind === 'filling') return;
    if (!isTestCase()) {
      btn.remove();
      closePanel();
      if (state.kind !== 'idle') { state = { kind: 'idle' }; run = null; }
      lastKey = '';
      return;
    }
    // A different work item (or a new one) resets what the button says.
    const key = `${location.pathname}${location.search}`;
    if (key !== lastKey && !(state.kind === 'filled' || state.kind === 'saved')) { if (lastKey) setState({ kind: 'idle' }); }
    lastKey = key;
    const bars = [...document.querySelectorAll('.work-item-header-command-bar.bolt-header-commandbar-button-group')].filter(b => b.offsetParent);
    const bar = bars[bars.length - 1];
    if (bar) {
      btn.classList.remove('float');
      if (btn.parentElement !== bar) bar.prepend(btn);
    } else {
      btn.classList.add('float');
      if (btn.parentElement !== document.body) document.body.append(btn);
    }
    if (state.kind === 'idle') render();
  }
  setInterval(mount, 800);
  mount();
  render();

  // The toolbar popup asks whether the extension is running on this tab.
  RT?.onMessage?.addListener((msg, sender, reply) => {
    if (msg && msg.type === 'stepwise-ping') reply({ active: true, testCase: isTestCase(), version: VERSION });
  });
  RT?.sendMessage?.({ type: 'stepwise-active' }).catch?.(() => {});
})();
