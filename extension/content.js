// Stepwise for Azure DevOps (spike).
//
// Paste a case copied with Stepwise's "Copy for the browser extension" anywhere on a new Test Case
// work item and this fills in the title, steps and description by typing into ADO's own form, the
// way you would. It never calls ADO's API and never saves: you review the form and press Save.
//
// The clipboard carries the case as HTML with a hidden data-stepwise-case attribute (JSON), next
// to a readable version, so a paste anywhere else just shows the case as text.

(() => {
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

  // payload.js (loaded first, see manifest.json) checks the payload; clean() rebuilds its HTML.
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

  // Inserts the way a paste would, so ADO's own handlers see the change.
  function typeInto(el, html, plain) {
    focusOn(el);
    document.execCommand('selectAll');
    if (html) document.execCommand('insertHTML', false, html);
    else document.execCommand('insertText', false, plain);
  }

  function press(el) {
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window, button: 0 }));
    }
  }

  const stepsRoot = () => document.querySelector('.test-steps-control');
  const stepRows = () => [...document.querySelectorAll('.test-steps-list .grid-canvas .grid-row')];
  const cellEditor = (row, col) => row && row.querySelectorAll('.grid-cell')[col]?.querySelector('[contenteditable]');
  // Every row but the last ("Click or type here to add a step") is a real step.
  const stepCount = () => Math.max(0, stepRows().length - 1);

  // The grid redraws rows as it saves them, so rows are always looked up again by index.
  async function editCell(index, col) {
    const ed = cellEditor(stepRows()[index], col);
    if (!ed) return null;
    if (ed.getAttribute('contenteditable') !== 'true') press(ed);
    return waitFor(() => {
      const e = cellEditor(stepRows()[index], col);
      return e && e.getAttribute('contenteditable') === 'true' ? e : null;
    });
  }

  async function fillCell(index, col, html, what) {
    const ed = await editCell(index, col);
    if (!ed) throw new Error(`couldn't edit ${what}`);
    typeInto(ed, html);
    await sleep(30);
    leave(ed);
    // Check what the grid kept, not just what's on screen.
    const kept = await waitFor(() => {
      const e = cellEditor(stepRows()[index], col);
      return e && e.textContent.trim() ? e : null;
    }, 1500);
    if (!kept) throw new Error(`${what} didn't stick`);
  }

  async function addStep(step, i) {
    const before = stepRows().length;
    press(cellEditor(stepRows()[before - 1], 1));
    // Starting a step adds a new "add a step" row below it.
    if (!(await waitFor(() => stepRows().length > before))) throw new Error(`couldn't start step ${i + 1}`);
    await fillCell(before - 1, 1, step.action, `step ${i + 1}'s action`);
    if (step.expected) await fillCell(before - 1, 2, step.expected, `step ${i + 1}'s expected result`);
  }

  function tab(name) {
    return [...document.querySelectorAll('[role="tab"]')].find(t => t.innerText.trim() === name);
  }

  async function fillDescription(html) {
    const summary = tab('Summary');
    if (summary) { summary.click(); await sleep(200); }
    const ed = await waitFor(() => document.querySelector('[contenteditable][aria-label="Description"]'));
    if (!ed) throw new Error("couldn't find the Description field");
    press(ed);
    await sleep(100);
    typeInto(ed, html);
    leave(ed);
    tab('Steps')?.click();
  }

  async function fill(data) {
    const title = document.querySelector('input[aria-label="Title field"]');
    if (!title || !stepsRoot()) throw new Error('open a Test Case work item first');
    if (stepCount() > 0) throw new Error('this test case already has steps. Paste into a new Test Case');

    const n = data.steps.length;
    try {
      typeInto(title, null, data.title);
      leave(title);
      for (const [i, step] of data.steps.entries()) await addStep(step, i);
      const filled = stepCount();
      if (filled !== n) throw new Error(`expected ${n} steps but the form has ${filled}`);
      if (data.description) await fillDescription(data.description);
    } catch (err) {
      // Something is already in the form: say how far it got, and how to start clean.
      const got = Math.min(stepCount(), n);
      throw new Error(`${err.message}. ${got} of ${n} steps went in. Close this work item without saving, open a new Test Case and paste again`);
    }
    return `Filled the title, ${n} step${n === 1 ? '' : 's'}${data.description ? ' and the description' : ''}. Check it over and Save.`;
  }

  // ---------- ADO → Stepwise ----------

  // The open work item's ID: from the URL (…/_workitems/edit/123, or ?workitem=123 on a board),
  // else from the tab title ("Test Case 123 …").
  function workItemId() {
    const m = location.pathname.match(/\/_workitems\/edit\/(\d+)/) || location.search.match(/[?&]workitem=(\d+)/) ||
      document.title.match(/^Test Case (\d+)\b/);
    return m ? m[1] : null;
  }

  // A field's value by its label. Labels carry access-key markup ("Stat<u>e</u>"), so compare
  // without whitespace.
  function fieldValue(name) {
    const label = [...document.querySelectorAll('label[for]')].find(l => l.innerText.replace(/\s/g, '') === name);
    const input = label && document.getElementById(label.getAttribute('for'));
    return input && 'value' in input ? input.value.trim() : '';
  }

  function readTags() {
    const picker = document.querySelector('.work-item-tag-picker');
    if (!picker) return [];
    return [...picker.querySelectorAll('[role="listitem"], .bolt-pill')]
      .map(t => t.innerText.trim()).filter(t => t && t !== 'Add Tag');
  }

  // Each real step row's action and expected result, as cleaned HTML. The last row ("Click or type
  // here to add a step") is marked test-steps-lastrow and skipped; read-only forms don't have one.
  function readSteps() {
    return stepRows()
      .filter(r => !r.querySelector('.test-steps-lastrow'))
      .map(r => {
        const [, a, e] = r.querySelectorAll('.grid-cell');
        const html = c => (c ? clean((c.querySelector('[contenteditable]') || c).innerHTML) : '');
        return { action: html(a), expected: html(e) };
      });
  }

  async function readDescription() {
    const summary = tab('Summary');
    if (!summary) return '';
    const back = tab('Steps');
    summary.click();
    const ed = await waitFor(() => document.querySelector('[aria-label="Description"]'), 2000);
    const html = ed ? clean(ed.innerHTML) : '';
    back?.click();
    return html.replace(/^(<div><br><\/div>|<p><br><\/p>|<br>)$/, '');
  }

  async function readCase() {
    const id = workItemId();
    const title = document.querySelector('input[aria-label="Title field"]');
    if (!id || !title || !stepsRoot()) throw new Error('open a saved Test Case first');
    return {
      id, title: title.value.trim(),
      area: fieldValue('Area'), priority: fieldValue('Priority'), state: fieldValue('State'),
      assigned: document.querySelector('input[aria-label="Assigned To"]')?.value.trim() || '',
      tags: readTags(), steps: readSteps(), description: await readDescription(),
    };
  }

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

  // A small button on saved Test Cases. ADO is a single-page app, so check now and then whether
  // one is open rather than only at load.
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.textContent = 'Copy for Stepwise';
  Object.assign(copyBtn.style, {
    position: 'fixed', right: '20px', bottom: '20px', zIndex: 2147483646, display: 'none',
    padding: '8px 14px', borderRadius: '6px', border: '1px solid rgba(0,0,0,.2)', cursor: 'pointer',
    font: '600 13px/1.2 system-ui, sans-serif', color: '#fff', background: '#2f5d8a', boxShadow: '0 2px 8px rgba(0,0,0,.2)',
  });
  copyBtn.addEventListener('click', async () => {
    try {
      const c = await readCase();
      const { html, text } = StepwisePayload.encodeAdoCase(c);
      if (!copyToClipboard(html, text)) throw new Error("the browser didn't allow copying");
      const n = c.steps.length;
      toast(`Copied “${c.title}” (${n} step${n === 1 ? '' : 's'}). Paste it into Stepwise to add it as a case.`);
    } catch (err) {
      toast(`Stepwise couldn't copy this test case: ${err.message}`, true);
    }
  });
  document.documentElement.append(copyBtn);
  setInterval(() => {
    copyBtn.style.display = workItemId() && stepsRoot() ? 'block' : 'none';
  }, 1000);

  let toastEl;
  function toast(text, bad) {
    toastEl?.remove();
    toastEl = document.createElement('div');
    toastEl.textContent = text;
    Object.assign(toastEl.style, {
      position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)', zIndex: 2147483647,
      padding: '10px 16px', borderRadius: '6px', font: '14px/1.4 system-ui, sans-serif', maxWidth: '560px',
      color: '#fff', background: bad ? '#a4262c' : '#1f6f43', boxShadow: '0 4px 16px rgba(0,0,0,.25)',
    });
    document.body.append(toastEl);
    const el = toastEl;
    setTimeout(() => el.remove(), bad ? 8000 : 5000);
  }

  let busy = false;
  document.addEventListener('paste', async e => {
    const data = readPayload(e.clipboardData);
    if (!data) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (busy) return;
    busy = true;
    try {
      const todo = data.todos ? ` ${data.todos} cell${data.todos === 1 ? '' : 's'} still say TODO.` : '';
      toast((await fill(data)) + todo, !!data.todos);
    } catch (err) {
      toast(`Stepwise couldn't fill this form: ${err.message}`, true);
    } finally {
      busy = false;
    }
  }, true);
})();
