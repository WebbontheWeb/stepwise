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
    const str = v => typeof v === 'string';
    // Extensions reject any other `v`, so bump it (here and in core.js) only for a change an older
    // extension couldn't read; adding a field it can ignore doesn't need one.
    if (!data || data.v !== 1 || !str(data.title) || !Array.isArray(data.steps) ||
        !data.steps.every(s => s && str(s.action) && str(s.expected)) ||
        (data.description != null && !str(data.description))) return null;
    return {
      title: data.title,
      steps: data.steps.map(s => ({ action: clean(s.action), expected: clean(s.expected) })),
      description: data.description ? clean(data.description) : '',
      todos: Number.isInteger(data.todos) && data.todos > 0 ? data.todos : 0,
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { decodePayload };
  else root.StepwisePayload = { decodePayload };
})(typeof window !== 'undefined' ? window : globalThis);
