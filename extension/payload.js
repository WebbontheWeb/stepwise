// Reads the case Stepwise puts on the clipboard (see toExtensionClip in src/core.js). No DOM, so
// test.js runs it against what Stepwise writes and the two can't drift apart unnoticed.
//
// Any page can put a payload like this on the clipboard, so its shape is checked and every HTML
// field goes through `clean` (the DOM sanitizer in content.js) before anything uses it.

(function (root) {
  // Base64 has no quotes, so the attribute's value can be picked out without parsing the HTML.
  const ATTR_RE = /data-stepwise-case="([A-Za-z0-9+/=]+)"/;

  function decodePayload(html, clean) {
    const m = typeof html === 'string' && html.match(ATTR_RE);
    if (!m) return null;
    let data;
    try {
      data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]), ch => ch.charCodeAt(0))));
    } catch {
      return null;
    }
    return checkCase(data, clean);
  }

  /**
   * A case (or the set-up check) as an object: what's inside a pasted payload, or what Stepwise
   * sends over the direct connection. Same checks either way.
   */
  function checkCase(data, clean) {
    const str = v => typeof v === 'string';
    // Extensions reject any other `v`, so bump it (here and in core.js) only for a change an older
    // extension couldn't read; adding a field it can ignore doesn't need one.
    if (!data || data.v !== 1) return null;
    const copiedAt = str(data.copied_at) && !Number.isNaN(Date.parse(data.copied_at)) ? data.copied_at : '';
    if (data.kind === 'check') return { kind: 'check', copied_at: copiedAt };
    if ((data.kind != null && data.kind !== 'case') || !str(data.title) || !Array.isArray(data.steps) ||
        !data.steps.every(s => s && str(s.action) && str(s.expected)) ||
        (data.description != null && !str(data.description))) return null;
    return {
      kind: 'case',
      title: data.title,
      steps: data.steps.map(s => ({ action: clean(s.action), expected: clean(s.expected) })),
      description: data.description ? clean(data.description) : '',
      todos: Number.isInteger(data.todos) && data.todos > 0 ? data.todos : 0,
      // Which Stepwise case this is (its file name) and the ADO ID it's linked to, if any.
      file: str(data.file) && /^[a-z0-9][a-z0-9._-]{0,150}$/i.test(data.file) ? data.file : '',
      ado_id: str(data.ado_id) && /^\d{1,10}$/.test(data.ado_id) ? data.ado_id : '',
      copied_at: copiedAt,
    };
  }

  function wrapReceipt(data, readable) {
    const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, ...data }));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return { html: `<div data-stepwise-receipt="${btoa(bin)}"><p>${esc(readable)}</p></div>`, text: readable };
  }

  /** After a case filled from Stepwise is saved: which case, and the ADO ID it was saved as. */
  function encodeReceipt({ file, ado_id, title }) {
    return wrapReceipt({ kind: 'receipt', file, ado_id, title }, `Stepwise: “${title}” is ADO #${ado_id}. Paste this into Stepwise to link it.`);
  }

  /** The answer to Stepwise's "Check the extension". */
  function encodeCheckOk({ browser, version }) {
    return wrapReceipt({ kind: 'check-ok', browser, version }, 'The Stepwise extension is working. Paste this into Stepwise to finish setting it up.');
  }

  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const plain = html => String(html).replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{2,}/g, '\n').trim();

  /**
   * The other direction: a Test Case read from ADO's form, for pasting into Stepwise (read by
   * decodeAdoClip in src/core.js). HTML fields are already cleaned. Like Stepwise's payload, the
   * case rides in a data attribute next to a readable copy, so a paste anywhere else is harmless.
   */
  function encodeAdoCase(c) {
    const data = { v: 1, ...c };
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    const head = `${c.title} (ADO ${c.id})`;
    const html = `<div data-stepwise-ado-case="${btoa(bin)}"><p><strong>${esc(head)}</strong></p>` +
      `<ol>${c.steps.map(s => `<li>${s.action}${s.expected ? `<br>Expected: ${s.expected}` : ''}</li>`).join('')}</ol></div>`;
    const text = [head, '', ...c.steps.map((s, i) => `${i + 1}. ${plain(s.action)}${s.expected ? `\n   Expected: ${plain(s.expected)}` : ''}`)].join('\n');
    return { html, text };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { decodePayload, checkCase, encodeAdoCase, encodeReceipt, encodeCheckOk };
  else root.StepwisePayload = { decodePayload, checkCase, encodeAdoCase, encodeReceipt, encodeCheckOk };
})(typeof window !== 'undefined' ? window : globalThis);
