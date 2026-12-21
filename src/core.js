/*
 * Stepwise core: file format, parsing, flattening, exports and checks.
 * No DOM access here, so it runs in the browser and in Node (for tests).
 */
(function (root) {
  'use strict';

  const CASE_FIELDS = ['title', 'ado_id', 'suite', 'area', 'priority', 'state', 'assigned', 'tags', 'tests', 'related'];
  const LIST_FIELDS = new Set(['tags', 'tests', 'related']);
  const STATES = ['Design', 'Ready', 'Closed'];

  // ---------- ids ----------

  function stepId(taken) {
    const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
    let id;
    do {
      id = '';
      for (let i = 0; i < 4; i++) id += chars[Math.floor(Math.random() * chars.length)];
    } while (taken && taken.has(id));
    return id;
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'untitled';
  }

  function uniqueSlug(base, taken) {
    let slug = slugify(base), n = 2;
    const start = slug;
    while (taken.has(slug)) slug = `${start}-${n++}`;
    return slug;
  }

  // ---------- frontmatter ----------

  function unquote(v) {
    if (/^".*"$/.test(v)) { try { return JSON.parse(v); } catch (e) { return v.slice(1, -1); } }
    if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
    return v;
  }

  function quoteIfNeeded(v) {
    v = String(v ?? '');
    if (v === '') return '';
    // A line break or other control character unquoted would end the line and start another key.
    if (/^[\[\]{}"'`>|*&!%@#,?-]|:\s|\s#|^\s|\s$|[\u0000-\u001f\u007f]/.test(v)) return JSON.stringify(v);
    return v;
  }
  const quoteListItem = v => (/[,\]\[]|^["']|[\u0000-\u001f\u007f]/.test(v) ? JSON.stringify(v) : v);

  /**
   * Splits off the frontmatter. Keys not in `known` (added by a teammate, another tool or an AI assistant)
   * come back in `extra` as their original lines, with any indented or list lines under them, so
   * they can be written back unchanged.
   */
  // A value without its trailing "# comment" (YAML only counts # as a comment after a space, and
  // never inside quotes).
  function stripComment(v) {
    v = v.trim();
    if (/^["']/.test(v)) {
      const q = v.match(/^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')/);
      return q ? q[1] : v;
    }
    return v.replace(/(^|\s+)#.*$/, '').trim();
  }

  function splitFrontmatter(text, known) {
    text = String(text).replace(/\r\n?/g, '\n');
    const m = text.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
    if (!m) return { meta: {}, body: text, extra: [] };
    const meta = {};
    const extra = [];
    let keepingLines = false;
    let listKey = null; // a list written YAML's block way: "tags:" and then "  - a" lines
    for (const line of m[1].split('\n')) {
      const isKey = /^[A-Za-z_][\w.-]*\s*:/.test(line);
      if (!isKey) {
        const item = listKey && line.match(/^\s*-\s+(.*)$/);
        if (item) {
          const v = unquote(stripComment(item[1]));
          if (v) meta[listKey].push(v);
        } else if (keepingLines && line.trim()) {
          extra.push(line);
        }
        continue;
      }
      const i = line.indexOf(':');
      const key = line.slice(0, i).trim();
      listKey = null;
      keepingLines = known && !known.has(key);
      if (keepingLines) { extra.push(line); continue; }
      let value = stripComment(line.slice(i + 1));
      if (LIST_FIELDS.has(key)) {
        value = value.replace(/^\[/, '').replace(/\]$/, '');
        // Split on commas, except inside quotes ("approvals, managers" is one item).
        meta[key] = (value.match(/\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+)/g) || []).map(s => unquote(s.trim())).filter(Boolean);
        if (!value) listKey = key;
      } else {
        meta[key] = unquote(value);
      }
    }
    return { meta, body: text.slice(m[0].length), extra };
  }

  function writeFrontmatter(pairs, extra) {
    const lines = ['---'];
    for (const [key, value] of pairs) {
      if (Array.isArray(value)) {
        lines.push(`${key}: [${value.map(quoteListItem).join(', ')}]`);
      } else {
        lines.push(`${key}: ${quoteIfNeeded(value)}`.trimEnd());
      }
    }
    lines.push(...(extra || []), '---');
    return lines.join('\n');
  }

  // ---------- sections ----------

  function splitSections(body) {
    const sections = [];
    let current = null;
    for (const line of body.split('\n')) {
      const h = line.match(/^##\s+(.+?)\s*$/);
      if (h) { current = { heading: h[1], lines: [] }; sections.push(current); continue; }
      if (current) current.lines.push(line);
    }
    return sections.map(s => ({ heading: s.heading, content: trimBlank(s.lines).join('\n') }));
  }

  function trimBlank(lines) {
    let a = 0, b = lines.length;
    while (a < b && !lines[a].trim()) a++;
    while (b > a && !lines[b - 1].trim()) b--;
    return lines.slice(a, b);
  }

  // Text that would read back as structure is written with one more leading backslash, and read
  // back with one less. `re` matches the structure with any backslashes already in front, so a line
  // that starts with backslashes on its own round-trips too.
  //  - SECTION_LINE: a "## " heading inside a description would start a new section.
  //  - STEP_LINE: inside a step, "2. …" would start a new step and "Expected: …" the expected result.
  const SECTION_LINE = /^\\*##\s/;
  const STEP_LINE = /^\\*(?: ?\d+[.)]\s| ?(?:expected(?:\s+result)?\s*:|→))/i;
  const escapeLine = (l, re) => (re.test(l) ? '\\' + l : l);
  const unescapeLine = (l, re) => (l.startsWith('\\') && re.test(l) ? l.slice(1) : l);
  const escapeText = (text, re) => String(text).split('\n').map(l => escapeLine(l, re)).join('\n');
  const unescapeText = (text, re) => String(text).split('\n').map(l => unescapeLine(l, re)).join('\n');

  // ---------- steps ----------

  const META_RE = /\s*`#([a-z0-9]+)((?:\s+[a-z]+:[^`\s]*)*)`\s*$/i;
  const EXPECTED_RE = /^(?:expected(?:\s+result)?\s*:|→)\s?(.*)$/i;

  // The forms a person or an AI assistant can write by hand instead of the `#id use:…` metadata.
  const HEAD_USE = /^\[?\s*use (?:block|shared steps)\s*:\s*([^\]]+?)\s*\]?$/i;
  const HEAD_REPEAT = /^\[?\s*repeat steps?\s+(\d+)(?:\s*(?:–|-|to|through)\s*(\d+))?\s*\]?\s*(.*)$/i;
  const isHeadForm = t => HEAD_USE.test(t) || HEAD_REPEAT.test(t);
  // An action whose first line looks like one of those is written with one more leading backslash
  // (and read back with one less), so it stays an ordinary step.
  const escapeHead = first => (isHeadForm(first.trim().replace(/^\\+/, '')) ? '\\' + first.trimStart() : first);

  function parseStepHead(text) {
    let id = null;
    const attrs = {};
    const m = text.match(META_RE);
    if (m) {
      id = m[1];
      text = text.slice(0, m.index);
      for (const kv of m[2].trim().split(/\s+/).filter(Boolean)) {
        const i = kv.indexOf(':');
        attrs[kv.slice(0, i)] = kv.slice(i + 1);
      }
    }
    text = text.trim();

    if ('use' in attrs) return { id, type: 'use', block: attrs.use };
    if ('repeat' in attrs) {
      const [from, to] = attrs.repeat.split('..');
      return { id, type: 'repeat', from, to: to || from, note: text.replace(/^\[[^\]]*\]\s*/, ''), expected: '' };
    }
    if (text.startsWith('\\') && isHeadForm(text.replace(/^\\+/, ''))) return { id, type: 'action', action: text.slice(1), expected: '' };
    // Hand-written forms without metadata (e.g. written by an AI assistant or a teammate).
    const use = text.match(HEAD_USE);
    if (use) return { id, type: 'use', block: use[1] };
    const rep = text.match(HEAD_REPEAT);
    if (rep) return { id, type: 'repeat', fromNum: +rep[1], toNum: +(rep[2] || rep[1]), note: rep[3], expected: '' };

    return { id, type: 'action', action: text, expected: '' };
  }

  function parseSteps(text) {
    const steps = [];
    let cur = null, field = 'action';
    for (const raw of text.split('\n')) {
      const num = raw.match(/^ {0,3}\d+[.)]\s+(.*)$/);
      if (num) {
        cur = parseStepHead(num[1]);
        steps.push(cur);
        field = 'action';
        continue;
      }
      if (!cur) continue;
      const line = raw.replace(/^ {1,4}/, '');
      const exp = field === 'action' && line.match(EXPECTED_RE);
      if (exp) {
        field = 'expected';
        cur.expected = exp[1];
        continue;
      }
      if (field === 'expected') {
        cur.expected += '\n' + unescapeLine(line, STEP_LINE);
      } else if (cur.type === 'action') {
        cur.action += '\n' + unescapeLine(line, STEP_LINE);
      } else if (cur.type === 'repeat') {
        cur.note = (cur.note + ' ' + line.trim()).trim();
      }
    }
    for (const s of steps) {
      if (s.type === 'action') s.action = trimBlank(s.action.split('\n')).join('\n');
      if ('expected' in s) s.expected = trimBlank(String(s.expected).split('\n')).join('\n');
    }
    // Give every step a unique id (missing or duplicated ones get a fresh one),
    // then resolve "Repeat steps 2-3" written by number.
    const all = new Set(steps.map(s => s.id).filter(Boolean));
    const used = new Set();
    for (const s of steps) {
      if (!s.id || used.has(s.id)) { s.id = stepId(all); all.add(s.id); }
      used.add(s.id);
    }
    for (const s of steps) {
      if (s.type === 'repeat' && s.fromNum) {
        s.from = steps[s.fromNum - 1]?.id || '';
        s.to = steps[s.toNum - 1]?.id || '';
        delete s.fromNum; delete s.toNum;
      }
    }
    return steps;
  }

  function indent(text) {
    return String(text).split('\n').map(l => (l ? '   ' + l : '')).join('\n');
  }

  function rangeLabel(steps, from, to) {
    const a = steps.findIndex(s => s.id === from) + 1;
    const b = steps.findIndex(s => s.id === to) + 1;
    if (!a || !b) return 'Repeat steps ?';
    return a === b ? `Repeat step ${a}` : `Repeat steps ${a}–${b}`;
  }

  // A step's text after its first line, escaped so it can't read back as another step or field.
  const expectedText = text => {
    const [first, ...rest] = String(text).split('\n');
    return ['Expected: ' + first, ...rest.map(l => escapeLine(l, STEP_LINE))].join('\n');
  };

  function writeSteps(steps, blockTitle) {
    return steps.map((s, i) => {
      const n = `${i + 1}.`;
      if (s.type === 'use') {
        return `${n} [Use block: ${blockTitle(s.block) || s.block}] \`#${s.id} use:${s.block}\``;
      }
      if (s.type === 'repeat') {
        let out = `${n} [${rangeLabel(steps, s.from, s.to)}]${s.note ? ' ' + s.note.replace(/\s+/g, ' ') : ''} \`#${s.id} repeat:${s.from}..${s.to}\``;
        if (s.expected) out += '\n' + indent(expectedText(s.expected));
        return out;
      }
      const [first, ...rest] = String(s.action || '').split('\n');
      let out = `${n} ${first ? escapeHead(first) + ' ' : ''}\`#${s.id}\``;
      if (rest.length) out += '\n' + indent(rest.map(l => escapeLine(l, STEP_LINE)).join('\n'));
      if (s.expected) out += '\n' + indent(expectedText(s.expected));
      return out;
    }).join('\n');
  }

  // ---------- inline formatting ----------
  // Step text and descriptions may use **bold** and *italic*. \* is a literal asterisk.

  const STAR = '\u0000';
  function escapeHtml(t) {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function inlineToHtml(md) {
    return escapeHtml(md || '').replace(/\\\*/g, STAR)
      .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>')
      .split(STAR).join('*');
  }
  function inlineToPlain(md) {
    return String(md || '').replace(/\\\*/g, STAR)
      .replace(/\*\*\*(.+?)\*\*\*/g, '$1')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/\*(.+?)\*/g, '$1')
      .split(STAR).join('*');
  }

  // ---------- documents ----------

  const KNOWN_CASE_KEYS = new Set(CASE_FIELDS);
  const KNOWN_BLOCK_KEYS = new Set(['title']);

  function parseCase(id, text) {
    const { meta, body, extra } = splitFrontmatter(text, KNOWN_CASE_KEYS);
    const sections = splitSections(body);
    const take = name => {
      const i = sections.findIndex(s => s.heading.toLowerCase() === name);
      return i < 0 ? null : sections.splice(i, 1)[0].content;
    };
    const description = unescapeText(take('description') || '', SECTION_LINE);
    const preconditions = unescapeText(take('preconditions') || '', SECTION_LINE);
    const stepsText = take('steps') || '';
    return {
      kind: 'case',
      id,
      title: meta.title || '',
      ado_id: meta.ado_id || '',
      suite: meta.suite || '',
      area: meta.area || '',
      priority: meta.priority || '2',
      state: meta.state || 'Design',
      assigned: meta.assigned || '',
      tags: meta.tags || [],
      tests: meta.tests || [],
      related: meta.related || [],
      description,
      preconditions,
      steps: parseSteps(stepsText),
      extra: sections,
      extraMeta: extra,
    };
  }

  function writeCase(c, blockTitle) {
    const fm = writeFrontmatter(CASE_FIELDS.map(k => [k, c[k] ?? (LIST_FIELDS.has(k) ? [] : '')]), c.extraMeta);
    const parts = [fm, '', '## Description', '', escapeText(c.description || '', SECTION_LINE), '', '## Preconditions', '', escapeText(c.preconditions || '', SECTION_LINE), '', '## Steps', '', writeSteps(c.steps, blockTitle)];
    for (const s of c.extra || []) parts.push('', `## ${s.heading}`, '', s.content);
    return parts.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  }

  function parseBlock(id, text) {
    const { meta, body, extra } = splitFrontmatter(text, KNOWN_BLOCK_KEYS);
    const sections = splitSections(body);
    const get = name => (sections.find(s => s.heading.toLowerCase() === name) || {}).content || '';
    // Blocks hold plain steps only; nested references are flattened to text.
    const steps = parseSteps(get('steps')).map(s => s.type === 'action' ? s
      : { id: s.id, type: 'action', action: s.type === 'use' ? `Use block: ${s.block}` : (s.note || 'Repeat'), expected: s.expected || '' });
    return { kind: 'block', id, title: meta.title || id, description: unescapeText(get('description'), SECTION_LINE), steps, extraMeta: extra };
  }

  function writeBlock(b) {
    return [writeFrontmatter([['title', b.title]], b.extraMeta), '', '## Description', '', escapeText(b.description || '', SECTION_LINE), '', '## Steps', '', writeSteps(b.steps, () => '')]
      .join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  }

  // ---------- project ----------

  function createProject() {
    return { cases: {}, blocks: {}, settings: { adoBaseUrl: '' } };
  }

  function blockTitleFn(project) {
    return id => project.blocks[id]?.title || '';
  }

  // Resolve hand-written block references ("Use block: Log in as admin") to block ids.
  function resolveReferences(project) {
    const byTitle = {};
    for (const b of Object.values(project.blocks)) byTitle[b.title.toLowerCase()] = b.id;
    for (const c of Object.values(project.cases)) {
      for (const s of c.steps) {
        if (s.type === 'use' && !project.blocks[s.block]) {
          const hit = byTitle[String(s.block).toLowerCase()] || (project.blocks[slugify(s.block)] && slugify(s.block));
          if (hit) s.block = hit;
        }
      }
    }
  }

  function newStep(type, taken, extra) {
    const id = stepId(taken);
    if (type === 'use') return { id, type, block: '', ...extra };
    if (type === 'repeat') return { id, type, from: '', to: '', note: '', expected: '', ...extra };
    return { id, type: 'action', action: '', expected: '', ...extra };
  }

  function relatedOf(project, c) {
    const out = new Set(c.related.filter(id => id !== c.id));
    for (const o of Object.values(project.cases)) if (o.id !== c.id && o.related.includes(c.id)) out.add(o.id);
    return [...out];
  }

  function blockUsage(project, blockId) {
    return Object.values(project.cases).filter(c => c.steps.some(s => s.type === 'use' && s.block === blockId));
  }

  function coverage(project) {
    const map = {};
    for (const c of Object.values(project.cases)) for (const t of c.tests) (map[t] = map[t] || []).push(c);
    return map;
  }

  // ---------- flatten (what ADO receives) ----------

  /**
   * opts.blocks:  'inline' (write the block's steps out every time)
   *             | 'once' (write them out the first time; later uses say "Repeat steps 3–5")
   *             | 'name' (one step naming the block)
   * opts.repeats: 'text' ("Repeat steps 4–6", numbered to match the export) | 'inline' (write them out again)
   * Each row's `src` is the id of the case's step it comes from, so the editor can show it.
   */
  function flatten(project, c, opts = {}) {
    const blocks = opts.blocks || 'inline';
    const repeats = opts.repeats || 'text';
    const out = [];
    const span = {};
    const firstUse = {};
    const rangeText = (a, z) => (a === z ? `step ${a + 1}` : `steps ${a + 1}–${z + 1}`);
    c.steps.forEach(s => {
      const start = out.length;
      if (s.type === 'action') {
        out.push({ action: s.action, expected: s.expected, kind: 'action' });
      } else if (s.type === 'use') {
        const b = project.blocks[s.block];
        if (!b) out.push({ action: `[Missing block: ${s.block || 'none chosen'}]`, expected: '', kind: 'error' });
        else if (blocks === 'name') out.push({ action: `Perform shared steps: ${b.title}`, expected: '', kind: 'block', block: b.title });
        else if (blocks === 'once' && firstUse[b.id]) {
          const { start: a, end: z } = firstUse[b.id];
          out.push({ action: `Repeat ${rangeText(a, z)} (${b.title})`, expected: `Same results as ${rangeText(a, z)}`, kind: 'repeat', block: b.title });
        } else {
          b.steps.forEach(bs => out.push({ action: bs.action, expected: bs.expected, kind: 'block', block: b.title }));
          if (b.steps.length) firstUse[b.id] = { start: out.length - b.steps.length, end: out.length - 1 };
        }
      } else if (s.type === 'repeat') {
        const a = span[s.from], z = span[s.to];
        if (!a || !z || a.start > z.end) {
          out.push({ action: '[Broken repeat reference]', expected: '', kind: 'error' });
        } else if (repeats === 'inline') {
          const copied = out.slice(a.start, z.end + 1).map(r => ({ ...r, kind: 'repeat' }));
          if (s.note && copied.length) copied[0] = { ...copied[0], action: `(${s.note}) ${copied[0].action}` };
          if (s.expected && copied.length) {
            const last = copied[copied.length - 1];
            copied[copied.length - 1] = { ...last, expected: last.expected ? `${last.expected}\n${s.expected}` : s.expected };
          }
          out.push(...copied);
        } else {
          const range = rangeText(a.start, z.end);
          out.push({ action: `Repeat ${range}${s.note ? ' ' + s.note : ''}`, expected: s.expected || `Same results as ${range}`, kind: 'repeat' });
        }
      }
      span[s.id] = { start, end: out.length - 1 };
      for (let i = start; i < out.length; i++) out[i] = { ...out[i], src: s.id };
    });
    return out;
  }

  // ---------- exports ----------

  function cell(v, sep) {
    v = String(v ?? '');
    // Spreadsheets run CSV cells starting with these as formulas; a leading ' keeps them as text.
    if (sep === ',' && /^[=+\-@\t\r]/.test(v)) v = "'" + v;
    // CSV quotes any cell with quotes; pasted TSV only needs it for tabs and line breaks.
    const needs = sep === '\t' ? /[\t\n\r]/.test(v) : /[",\n\r]/.test(v);
    return needs ? `"${v.replace(/"/g, '""')}"` : v;
  }

  /** Tab-separated rows for pasting into the Azure Test Plans grid view. */
  function toGridTSV(c, rows, opts = {}) {
    rows = rows.map(r => ({ ...r, action: inlineToPlain(r.action), expected: inlineToPlain(r.expected) }));
    const lines = [];
    if (opts.header) lines.push(['Title', 'Step Action', 'Step Expected Result']);
    if (opts.titleRow === 'first' && rows.length) {
      rows.forEach((r, i) => lines.push([i === 0 ? c.title : '', r.action, r.expected]));
    } else {
      lines.push([c.title, '', '']);
      rows.forEach(r => lines.push(['', r.action, r.expected]));
    }
    return lines.map(l => l.map(v => cell(v, '\t')).join('\t')).join('\n');
  }

  function base64Utf8(s) {
    const bytes = new TextEncoder().encode(s);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  /**
   * The whole case for the Stepwise browser extension, which fills in a new ADO Test Case from one
   * paste. The HTML carries the case as JSON in a data attribute (that's what the extension reads),
   * next to a readable copy; the plain text is readable too, so a paste anywhere else is harmless.
   */
  // `meta`: the case's file name (id), its ADO ID if it has one, and when it was copied, so the
  // extension can say which case it is, check it's pasting onto the right work item, and name the
  // case in the receipt it gives back.
  /**
   * The case as the extension takes it: on the clipboard (inside toExtensionClip's HTML) or straight
   * from Stepwise over the direct connection (take-ticket, open-case). One shape for both routes.
   */
  function extensionCase(title, rows, description, meta = {}) {
    const cells = [title, ...rows.flatMap(r => [r.action, r.expected]), description];
    return {
      v: 1,
      kind: 'case',
      title: inlineToPlain(title),
      steps: rows.map(r => ({ action: inlineToHtml(r.action), expected: inlineToHtml(r.expected) })),
      description: description ? inlineToHtml(description) : '',
      todos: cells.filter(hasTodo).length,
      file: meta.file || '',
      ado_id: String(meta.ado_id || ''),
      copied_at: meta.copied_at || new Date().toISOString(),
    };
  }

  function toExtensionClip(title, rows, description, meta = {}) {
    const data = extensionCase(title, rows, description, meta);
    const html = `<div data-stepwise-case="${base64Utf8(JSON.stringify(data))}">` +
      `<p><strong>${escapeHtml(title)}</strong></p>` +
      `<ol>${rows.map(r => `<li>${inlineToHtml(r.action)}${r.expected ? `<br>Expected: ${inlineToHtml(r.expected)}` : ''}</li>`).join('')}</ol>` +
      (description ? `<p>${inlineToHtml(description)}</p>` : '') + '</div>';
    const text = [inlineToPlain(title), '',
      ...rows.map((r, i) => `${i + 1}. ${inlineToPlain(r.action)}${r.expected ? `\n   Expected: ${inlineToPlain(r.expected)}` : ''}`),
      ...(description ? ['', inlineToPlain(description)] : [])].join('\n');
    return { html, text };
  }

  /** "Check the extension": a payload that makes the extension say it's working, and change nothing. */
  function toExtensionCheck(copiedAt) {
    const data = { v: 1, kind: 'check', copied_at: copiedAt || new Date().toISOString() };
    return {
      html: `<div data-stepwise-case="${base64Utf8(JSON.stringify(data))}"><p>Stepwise extension check</p></div>`,
      text: 'Stepwise extension check: press ⌘V (Ctrl+V) on an Azure DevOps page.',
    };
  }

  // What the extension hands over is untrusted, whether it comes on the clipboard or over the
  // direct connection: the same checks apply to both. Single-line fields lose line breaks and
  // other control characters and are capped at what ADO allows.
  const isStr = v => typeof v === 'string';
  const oneLine = (v, max) => (isStr(v) ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max).trim() : '');
  const ADO_ID = /^\d{1,10}$/;
  const FILE_ID = /^[a-z0-9][a-z0-9._-]{0,150}$/i;

  function decodeData(html, attr) {
    const m = typeof html === 'string' && html.match(new RegExp(`${attr}="([A-Za-z0-9+/=]+)"`));
    if (!m) return null;
    try {
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]), ch => ch.charCodeAt(0))));
    } catch {
      return null;
    }
  }

  /** The ADO ID a sent case was saved as, and which case: { ado_id, file, title }, or null. */
  function checkReceipt(d) {
    if (!d || typeof d !== 'object' || !isStr(d.ado_id) || !ADO_ID.test(d.ado_id) || !isStr(d.file) || !FILE_ID.test(d.file)) return null;
    return { ado_id: d.ado_id, file: d.file, title: oneLine(d.title, 255) };
  }

  /**
   * What the extension hands back (encodeReceipt / encodeCheckOk in extension/payload.js): the ADO
   * ID a sent case was saved as, or the answer to "Check the extension". Null for anything else.
   */
  function decodeReceipt(html) {
    const d = decodeData(html, 'data-stepwise-receipt');
    if (!d || d.v !== 1) return null;
    const r = d.kind === 'receipt' && checkReceipt(d);
    if (r) return { kind: 'receipt', ...r };
    if (d.kind === 'check-ok') return { kind: 'check-ok', browser: oneLine(d.browser, 60), version: oneLine(d.version, 20) };
    return null;
  }

  /**
   * A Test Case the extension read from ADO (encodeAdoCase's object in extension/payload.js), or
   * null if it isn't one. The shape is checked and only known fields come out. Step and description
   * fields are still HTML: the caller turns them into Markdown with an inert DOM.
   */
  function checkAdoCase(d) {
    if (!d || typeof d !== 'object' || !isStr(d.id) || !ADO_ID.test(d.id) || !isStr(d.title) || !Array.isArray(d.steps) ||
        !d.steps.every(s => s && isStr(s.action) && isStr(s.expected))) return null;
    return {
      ado_id: d.id,
      title: oneLine(d.title, 255),
      area: oneLine(d.area, 4000),
      priority: /^[1-4]$/.test(oneLine(d.priority, 1)) ? oneLine(d.priority, 1) : '2',
      state: STATES.includes(oneLine(d.state, 50)) ? oneLine(d.state, 50) : 'Design',
      assigned: oneLine(d.assigned, 256),
      tags: Array.isArray(d.tags) ? [...new Set(d.tags.map(t => oneLine(t, 400)).filter(Boolean))].slice(0, 100) : [],
      steps: d.steps.map(s => ({ action: s.action, expected: s.expected })),
      description: isStr(d.description) ? d.description.trim() : '',
    };
  }

  /** The same, copied to the clipboard by the extension (Copy for Stepwise). */
  function decodeAdoClip(html) {
    const d = decodeData(html, 'data-stepwise-ado-case');
    return d && d.v === 1 ? checkAdoCase(d) : null;
  }

  // ---------- the direct connection with the extension ----------
  // The extension reaches Stepwise through a small helper the browser starts (src-tauri/src/bridge.rs);
  // each message arrives as a "bridge-request" and gets one reply. See bridge-protocol.md.

  const TICKET = /^[0-9a-f]{16}$/;

  /**
   * A message from the extension, checked: { type, …known fields } with the fields cleaned, or
   * { error } to reply with. `browser` (the browser's name) may come with any message.
   */
  function checkBridgeMessage(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return { error: 'bad-request' };
    if (m.v !== 1) return { error: 'bad-version' };
    const out = { type: m.type, browser: oneLine(m.browser, 60) };
    const ticket = () => {
      if (m.ticket == null || m.ticket === '') return true;
      if (!isStr(m.ticket) || !TICKET.test(m.ticket)) return false;
      out.ticket = m.ticket;
      return true;
    };
    switch (m.type) {
      case 'hello':
        return { ...out, version: oneLine(m.version, 20) };
      case 'take-ticket':
        return isStr(m.ticket) && TICKET.test(m.ticket) ? { ...out, ticket: m.ticket } : { error: 'bad-request' };
      case 'open-case':
        return out;
      case 'status':
        return isStr(m.ado_id) && ADO_ID.test(m.ado_id) ? { ...out, ado_id: m.ado_id } : { error: 'bad-request' };
      case 'saved': {
        const r = checkReceipt(m);
        return r && ticket() ? { ...out, ...r } : { error: 'bad-request' };
      }
      case 'ado-case': {
        const c = checkAdoCase(m.case);
        return c && ticket() ? { ...out, case: c } : { error: 'bad-request' };
      }
      default:
        return { error: 'unknown-type' };
    }
  }

  const TICKET_MS = 10 * 60 * 1000;
  // Tickets are remembered for a day: the ID can come back long after the page took its ticket.
  const TICKET_KEEP_MS = 24 * 60 * 60 * 1000;

  function newTicketId() {
    const bytes = new Uint8Array(8);
    globalThis.crypto.getRandomValues(bytes);
    return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /**
   * One-time tickets: Stepwise puts one on the address it opens (#stepwise=…), and the extension on
   * that page hands it back to learn what to do there. A ticket can be taken once, within 10
   * minutes. `fields`: { mode: 'new' | 'update' | 'get' | 'check', file, ado_id, folder }.
   */
  function createTicketBook() {
    const book = new Map();
    return {
      make(fields, now = Date.now()) {
        for (const [id, t] of book) if (now - t.created > TICKET_KEEP_MS) book.delete(id);
        let id;
        do id = newTicketId(); while (book.has(id));
        book.set(id, { file: '', ado_id: '', folder: null, ...fields, id, created: now, used: false });
        return id;
      },
      get: id => book.get(id) || null,
      take(id, now = Date.now()) {
        const t = book.get(id);
        if (!t) return { error: 'unknown-ticket' };
        if (t.used) return { error: 'used-ticket' };
        if (now - t.created > TICKET_MS) return { error: 'expired-ticket' };
        t.used = true;
        return { ticket: t };
      },
      drop: id => book.delete(id),
      all: () => [...book.values()],
    };
  }

  /** The work item ID in what was typed or pasted: "1001", "#1001", or a link to it. Null if none. */
  function workItemId(text) {
    const t = String(text || '').trim();
    const n = t.match(/^#?\s*(\d{1,10})$/);
    if (n) return n[1];
    let u;
    try { u = new URL(t); } catch { return null; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const path = u.pathname.match(/\/_workitems\/edit\/(\d{1,10})(?:\/|$)/i);
    if (path) return path[1];
    const q = u.searchParams.get('workitem') || u.searchParams.get('workItemId');
    return q && ADO_ID.test(q) ? q : null;
  }

  const CSV_HEADER = ['ID', 'Work Item Type', 'Title', 'Test Step', 'Step Action', 'Step Expected', 'Area Path', 'Assigned To', 'State', 'Priority', 'Tags'];

  /** CSV in the shape Azure Test Plans' "Import test cases" expects (one row per step). */
  function toCSV(project, cases, opts = {}) {
    const lines = [CSV_HEADER];
    for (const c of cases) {
      lines.push([c.ado_id, 'Test Case', c.title, '', '', '', c.area, c.assigned, c.state, c.priority, c.tags.join('; ')]);
      flatten(project, c, opts).forEach((r, i) => lines.push(['', '', '', i + 1, inlineToPlain(r.action), inlineToPlain(r.expected), '', '', '', '', '']));
    }
    return '﻿' + lines.map(l => l.map(v => cell(v, ',')).join(',')).join('\r\n') + '\r\n';
  }

  // ---------- checks ----------

  // An AI assistant drafting from a transcript writes "TODO: what should happen?" wherever it
  // couldn't tell; "???" is the same thing written by hand. Both must be settled before ADO.
  const TODO = /\bTODO\b|\?\?\?/;
  const hasTodo = text => TODO.test(String(text || ''));
  const STEP_TEXTS = [['action', 'action'], ['expected', 'expected result'], ['note', 'note']];

  /** The fields of a step that still have a TODO, as [key, name] pairs. */
  function stepTodos(s) {
    return STEP_TEXTS.filter(([key]) => hasTodo(s[key]));
  }

  function lintTodos(item, add) {
    if (hasTodo(item.title)) add('warn', 'The title has a TODO.');
    if (hasTodo(item.description)) add('warn', 'The description has a TODO.');
    if (hasTodo(item.preconditions)) add('warn', 'The preconditions have a TODO.');
    item.steps.forEach((s, i) => {
      for (const [, name] of stepTodos(s)) add('warn', `Step ${i + 1}'s ${name} has a TODO.`, s.id);
    });
  }

  function lintCase(project, c) {
    const issues = [];
    const add = (level, msg, step) => issues.push({ level, msg, step });
    if (!c.title.trim()) add('error', 'Test case has no title.');
    if (!c.steps.length) add('warn', 'No steps yet.');
    const seen = {};
    c.steps.forEach((s, i) => {
      seen[s.id] = i;
      const n = i + 1;
      if (s.type === 'action') {
        if (!s.action.trim()) add('warn', `Step ${n} has no action.`, s.id);
        else if (!s.expected.trim()) add('warn', `Step ${n} has no expected result.`, s.id);
      } else if (s.type === 'use') {
        if (!s.block) add('error', `Step ${n} doesn't say which block to use.`, s.id);
        else if (!project.blocks[s.block]) add('error', `Step ${n} uses a block that doesn't exist (${s.block}).`, s.id);
      } else if (s.type === 'repeat') {
        const a = seen[s.from], b = seen[s.to];
        if (a === undefined || b === undefined) {
          const gone = [s.from, s.to].some(id => !c.steps.some(o => o.id === id));
          add('error', gone ? `Step ${n} repeats steps that no longer exist.` : `Step ${n} repeats steps that come after it.`, s.id);
        } else if (a > b) add('error', `Step ${n} has its repeat range backwards.`, s.id);
      }
    });
    lintTodos(c, add);
    for (const r of c.related) {
      if (r === c.id) add('warn', 'Test case is related to itself.');
      else if (!project.cases[r]) add('warn', `Related case "${r}" doesn't exist.`);
    }
    const dupe = Object.values(project.cases).find(o => o.id !== c.id && o.title.trim() && o.title.trim().toLowerCase() === c.title.trim().toLowerCase());
    if (dupe) add('warn', `Another case has the same title (${dupe.id}).`);
    if (!c.tests.length) add('info', 'Not linked to a requirement.');
    return issues;
  }

  function lintBlock(project, b) {
    const issues = [];
    if (!b.title.trim()) issues.push({ level: 'error', msg: 'Block has no title.' });
    if (!b.steps.length) issues.push({ level: 'warn', msg: 'Block has no steps.' });
    b.steps.forEach((s, i) => {
      if (!s.action.trim()) issues.push({ level: 'warn', msg: `Step ${i + 1} has no action.`, step: s.id });
      else if (!s.expected.trim()) issues.push({ level: 'warn', msg: `Step ${i + 1} has no expected result.`, step: s.id });
    });
    lintTodos(b, (level, msg, step) => issues.push({ level, msg, step }));
    if (!blockUsage(project, b.id).length) issues.push({ level: 'info', msg: 'Not used by any test case.' });
    return issues;
  }

  function worstLevel(issues) {
    if (issues.some(i => i.level === 'error')) return 'error';
    if (issues.some(i => i.level === 'warn')) return 'warn';
    return issues.length ? 'info' : 'ok';
  }

  // ---------- updating a case from ADO ----------

  // Text as ADO hands it back can differ in ways that don't matter: trailing spaces, CRLF, no-break
  // spaces, blank lines at either end.
  const normText = t => String(t ?? '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ')
    .split('\n').map(l => l.replace(/\s+$/, '')).join('\n').trim();
  const sameText = (a, b) => normText(a) === normText(b);
  const cleanTags = list => [...new Set((list || []).map(t => String(t).trim()).filter(Boolean))];
  const tagKey = list => cleanTags(list).map(t => t.toLowerCase()).sort().join('\n');

  const ADO_FIELDS = [['title', 'Title'], ['description', 'Description'], ['preconditions', 'Preconditions'], ['state', 'State'],
    ['priority', 'Priority'], ['tags', 'Tags'], ['area', 'Area path'], ['assigned', 'Assigned to']];

  /**
   * What differs between a case here and the same Test Case pasted from ADO. `ado` holds the work
   * item's fields with Markdown text (description and preconditions already split apart) and its
   * steps as [{ action, expected }]. Steps are compared row by row with what Stepwise sends
   * (`flatten` with the same options). A row from a plain step can be written back to that step;
   * a row from a block or a repeat can't (ADO only has the written-out text), so it's reported with
   * apply: false. ADO rows past the end are new steps; rows missing at the end remove plain steps,
   * except one a "Repeat steps" starts or ends at.
   */
  function compareAdoCase(project, c, ado, opts = {}) {
    const fields = [];
    for (const [key, label] of ADO_FIELDS) {
      if (ado[key] === undefined) continue;
      if (key === 'tags') {
        if (tagKey(c.tags) !== tagKey(ado.tags)) fields.push({ key, label, before: cleanTags(c.tags), after: cleanTags(ado.tags) });
      } else if (!sameText(c[key], ado[key])) {
        fields.push({ key, label, before: String(c[key] ?? ''), after: normText(ado[key]) });
      }
    }
    const rows = flatten(project, c, opts);
    const adoSteps = ado.steps || [];
    const ends = new Set(c.steps.filter(s => s.type === 'repeat').flatMap(s => [s.from, s.to]));
    const why = (row, removing) => {
      const step = c.steps.find(s => s.id === row.src);
      if (row.kind === 'action') return removing && ends.has(row.src) ? { apply: false, why: 'referenced' } : { apply: true };
      if (row.kind === 'block') {
        const block = step && step.type === 'use' ? step.block : '';
        return { apply: false, why: 'block', block, blockTitle: project.blocks[block]?.title || row.block || block };
      }
      return { apply: false, why: row.kind === 'repeat' ? 'repeat' : 'error' };
    };
    const pair = r => ({ action: r.action || '', expected: r.expected || '' });
    const steps = [];
    for (let i = 0; i < Math.max(rows.length, adoSteps.length); i++) {
      const row = rows[i], a = adoSteps[i];
      if (row && a) {
        const action = !sameText(row.action, a.action), expected = !sameText(row.expected, a.expected);
        if (!action && !expected) continue;
        steps.push({ index: i, change: 'changed', part: action && expected ? 'both' : action ? 'action' : 'expected',
          before: pair(row), after: { action: normText(a.action), expected: normText(a.expected) }, src: row.src, ...why(row, false) });
      } else if (a) {
        steps.push({ index: i, change: 'added', after: { action: normText(a.action), expected: normText(a.expected) }, apply: true });
      } else {
        steps.push({ index: i, change: 'removed', before: pair(row), src: row.src, ...why(row, true) });
      }
    }
    const applicable = fields.length + steps.filter(s => s.apply).length;
    return { fields, steps, applicable, same: !fields.length && !steps.length };
  }

  /** Writes the changes compareAdoCase found (the ones it can) into the case. Returns the case. */
  function applyAdoChanges(project, c, diff) {
    for (const f of diff.fields) c[f.key] = Array.isArray(f.after) ? [...f.after] : f.after;
    const byId = new Map(c.steps.map(s => [s.id, s]));
    for (const d of diff.steps) {
      const s = d.apply && d.change === 'changed' && byId.get(d.src);
      if (s && s.type === 'action') Object.assign(s, { action: d.after.action, expected: d.after.expected });
    }
    const gone = new Set(diff.steps.filter(d => d.apply && d.change === 'removed').map(d => d.src));
    c.steps = c.steps.filter(s => !gone.has(s.id));
    const taken = new Set(c.steps.map(s => s.id));
    for (const d of diff.steps) {
      if (d.change !== 'added') continue;
      const s = newStep('action', taken, { action: d.after.action, expected: d.after.expected });
      taken.add(s.id);
      c.steps.push(s);
    }
    return c;
  }

  /** One short phrase per change that will be applied, e.g. "Step 6 added", "State: Design → Ready". */
  function summarizeAdoChanges(diff) {
    const out = [];
    const field = key => diff.fields.find(f => f.key === key);
    if (field('title')) out.push('Title changed');
    const part = { action: ' action', expected: ' expected result', both: '' };
    // Runs of added or removed steps read as one phrase: "Steps 6–8 added".
    const run = (list, verb) => {
      for (let i = 0; i < list.length;) {
        let j = i;
        while (j + 1 < list.length && list[j + 1].index === list[j].index + 1) j++;
        out.push(i === j ? `Step ${list[i].index + 1} ${verb}` : `Steps ${list[i].index + 1}–${list[j].index + 1} ${verb}`);
        i = j + 1;
      }
    };
    for (const d of diff.steps) if (d.apply && d.change === 'changed') out.push(`Step ${d.index + 1}${part[d.part]} changed`);
    run(diff.steps.filter(d => d.apply && d.change === 'added'), 'added');
    run(diff.steps.filter(d => d.apply && d.change === 'removed'), 'removed');
    for (const f of diff.fields) {
      if (f.key === 'title') continue;
      if (f.key === 'state' || f.key === 'priority') out.push(`${f.label}: ${f.before || '(none)'} → ${f.after || '(none)'}`);
      else out.push(`${f.label} changed`);
    }
    return out;
  }

  // ---------- test runs ----------
  // A run goes through a case step by step: blocks and repeats are written out, because each step
  // needs its own result. It keeps its own copy of the steps, so a finished run still says what was
  // tested after the case changes. Finished runs are Markdown files in runs/.

  const RUN_OUTCOMES = ['passed', 'failed', 'blocked'];
  const STEP_RESULTS = ['passed', 'failed', 'skipped']; // '' for a step the run never got to
  const RUN_KEYS = new Set(['case', 'title', 'ado_id', 'result', 'environment', 'started', 'finished']);

  /**
   * The steps to go through: [{ action, expected, group, result, note }]. `group` says which block a
   * step comes from, or which steps it repeats (in this run's own numbers), and where it is in it:
   * { kind: 'block' | 'repeat', label, n, of }.
   */
  function runSteps(project, c) {
    const rows = flatten(project, c, { blocks: 'inline', repeats: 'inline' }).filter(r => String(r.action).trim() || String(r.expected).trim());
    const span = {};
    rows.forEach((r, i) => { if (span[r.src]) span[r.src][1] = i; else span[r.src] = [i, i]; });
    return rows.map((r, i) => {
      const s = c.steps.find(o => o.id === r.src);
      const [a, z] = span[r.src];
      let action = r.action || '', expected = r.expected || '', label = '';
      if (r.kind !== 'error' && s.type === 'use') label = r.block;
      if (r.kind !== 'error' && s.type === 'repeat') {
        const from = span[s.from], to = span[s.to];
        const what = !from || !to ? 'earlier steps' : from[0] === to[1] ? `step ${from[0] + 1}` : `steps ${from[0] + 1}–${to[1] + 1}`;
        label = `${what}${s.note ? ' ' + s.note.replace(/\s+/g, ' ') : ''}`;
        // flatten puts the note in front of the first step; here the group's label says it.
        if (i === a && s.note && action.startsWith(`(${s.note}) `)) action = action.slice(s.note.length + 3);
        // It also adds the repeat's own expected result under the last step's. They often disagree
        // ("as the manager": no banner this time), so say which is which.
        const own = `\n${s.expected}`;
        if (i === z && s.expected && expected.endsWith(own)) expected = `This time: ${s.expected}\nLast time: ${expected.slice(0, -own.length)}`;
      }
      return { action, expected, group: label ? { kind: s.type === 'use' ? 'block' : 'repeat', label, n: i - a + 1, of: z - a + 1 } : null, result: '', note: '' };
    });
  }

  function runCounts(steps) {
    const n = { passed: 0, failed: 0, skipped: 0, left: 0 };
    for (const s of steps) n[s.result || 'left']++;
    return n;
  }

  // What a run's steps add up to, when that's beyond doubt. '' means a person has to say: a skipped
  // step may or may not matter.
  function runOutcome(steps) {
    const n = runCounts(steps);
    return n.failed ? 'failed' : steps.length && n.passed === steps.length ? 'passed' : '';
  }

  /** The local time with its offset (2026-12-21T14:05:09-05:00), so it's right in any time zone. */
  function localTime(d) {
    const two = n => String(n).padStart(2, '0');
    const off = -d.getTimezoneOffset();
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
      + `${off < 0 ? '-' : '+'}${two(Math.floor(Math.abs(off) / 60))}:${two(Math.abs(off) % 60)}`;
  }

  /** The file name for a run, without .md: 2026-12-21-1405-report-over-500. */
  function runName(run) {
    const slug = String(run.title || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
    return `${run.started.slice(0, 10)}-${run.started.slice(11, 16).replace(':', '')}-${slug || 'run'}`;
  }

  // Lines inside a step's text that would read back as another step or field are escaped.
  const RUN_LINE = /^\\*(?: ?\d+[.)](?:\s|$)| ?(?:expected|block|repeat|result|note)\s*:)/i;
  const RUN_FIELD = /^(expected|block|repeat|result|note)\s*:\s?(.*)$/i;
  const capital = w => w.charAt(0).toUpperCase() + w.slice(1);

  function writeRun(run) {
    const fm = writeFrontmatter([
      ['case', run.case], ['title', run.title], ['ado_id', run.ado_id], ['result', capital(run.result || '')],
      ['environment', run.environment], ['started', run.started], ['finished', run.finished],
    ]);
    const text = t => {
      const [first, ...rest] = String(t || '').replace(/\r\n?/g, '\n').split('\n');
      return [first, ...rest.map(l => escapeLine(l, RUN_LINE))].join('\n');
    };
    const steps = run.steps.map((s, i) => {
      const [first, ...rest] = text(s.action).split('\n');
      const more = [
        ...rest,
        s.expected ? `Expected: ${text(s.expected)}` : null,
        s.group ? `${capital(s.group.kind)}: ${s.group.label} (${s.group.n} of ${s.group.of})` : null,
        `Result: ${s.result ? capital(s.result) : 'Not run'}`,
        s.note ? `Note: ${text(s.note)}` : null,
      ].filter(l => l != null);
      return `${i + 1}. ${first}`.trimEnd() + '\n' + indent(more.join('\n'));
    });
    return [fm, '', '## Notes', '', escapeText(run.notes || '', SECTION_LINE), '', '## Preconditions', '', escapeText(run.preconditions || '', SECTION_LINE), '', '## Steps', '', steps.join('\n')]
      .join('\n').trimEnd() + '\n';
  }

  function parseRun(path, text) {
    const { meta, body } = splitFrontmatter(text, RUN_KEYS);
    const sections = splitSections(body);
    const get = name => (sections.find(s => s.heading.toLowerCase() === name) || {}).content || '';
    const steps = [];
    let cur = null, field = 'action';
    for (const raw of get('steps').split('\n')) {
      const num = raw.match(/^\d+[.)](?:\s+(.*))?$/);
      if (num) {
        steps.push(cur = { action: num[1] || '', expected: '', group: null, result: '', note: '' });
        field = 'action';
        continue;
      }
      if (!cur) continue;
      const line = raw.replace(/^ {1,3}/, '');
      const m = line.match(RUN_FIELD);
      if (!m) { if (field) cur[field] += '\n' + unescapeLine(line, RUN_LINE); continue; }
      const key = m[1].toLowerCase();
      field = key === 'expected' || key === 'note' ? key : null;
      if (field) cur[field] = m[2];
      else if (key === 'result') cur.result = STEP_RESULTS.includes(m[2].trim().toLowerCase()) ? m[2].trim().toLowerCase() : '';
      else {
        const g = m[2].match(/^(.*) \((\d+) of (\d+)\)\s*$/);
        cur.group = { kind: key, label: g ? g[1] : m[2].trim(), n: g ? +g[2] : 1, of: g ? +g[3] : 1 };
      }
    }
    for (const s of steps) for (const k of ['action', 'expected', 'note']) s[k] = trimBlank(s[k].split('\n')).join('\n');
    const result = String(meta.result || '').toLowerCase();
    // new Date() finds a date in almost anything ("x=1" is 2001), so only take what writeRun writes.
    const time = v => (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v || '') ? v : '');
    return {
      path, case: meta.case || '', title: meta.title || '', ado_id: meta.ado_id || '',
      result: RUN_OUTCOMES.includes(result) ? result : '',
      environment: meta.environment || '', started: time(meta.started), finished: time(meta.finished),
      notes: unescapeText(get('notes'), SECTION_LINE), preconditions: unescapeText(get('preconditions'), SECTION_LINE), steps,
    };
  }

  /** A run to paste into a bug or a message: the outcome, then every step with its result. `when` is the date as text. */
  function runSummary(run, when) {
    const n = runCounts(run.steps);
    const count = [[n.passed, 'passed'], [n.failed, 'failed'], [n.skipped, 'skipped'], [n.left, 'not run']].filter(([k]) => k).map(([k, w]) => `${k} ${w}`).join(', ');
    const head = `${capital(run.result || 'No result')}: ${run.title || 'Untitled test case'}${run.ado_id ? ` (ADO #${run.ado_id})` : ''}`;
    const facts = [['Run', when], ['Environment', run.environment], ['Steps', count], ['Preconditions', run.preconditions], ['Notes', run.notes]].filter(([, v]) => v);
    const word = s => (s.result ? s.result.toUpperCase() : 'NOT RUN');
    // What was expected only matters where something went wrong.
    const detail = s => [s.result === 'failed' && s.expected ? ['Expected', s.expected] : null, s.note ? [s.result === 'failed' ? 'What happened' : 'Note', s.note] : null].filter(Boolean);
    const rich = new Set(['Preconditions', 'Expected']); // Markdown from the case; notes are plain text
    const plain = ([k, v]) => (rich.has(k) ? inlineToPlain(v) : v);
    const html = ([k, v]) => (rich.has(k) ? inlineToHtml(v) : escapeHtml(v).replace(/\n/g, '<br>'));
    const pad = (t, by) => t.replace(/\n/g, '\n' + by);
    return {
      text: [head, ...facts.map(f => `${f[0]}: ${pad(plain(f), '  ')}`), '',
        ...run.steps.map((s, i) => [`${i + 1}. ${pad(inlineToPlain(s.action), '   ')} [${word(s)}]`, ...detail(s).map(f => `   ${f[0]}: ${pad(plain(f), '   ')}`)].join('\n'))].join('\n'),
      html: `<p><b>${escapeHtml(head)}</b></p><p>${facts.map(f => `<b>${f[0]}:</b> ${html(f)}`).join('<br>')}</p><ol>${
        run.steps.map(s => `<li>${inlineToHtml(s.action)} <b>[${word(s)}]</b>${detail(s).map(f => `<br><b>${f[0]}:</b> ${html(f)}`).join('')}</li>`).join('')}</ol>`,
    };
  }

  // ---------- diff ----------

  function splitLines(text) {
    text = String(text ?? '').replace(/\r\n?/g, '\n');
    return text ? text.replace(/\n$/, '').split('\n') : [];
  }

  /**
   * Line diff of two texts (either may be null for a missing file), as
   * [{ type: 'same' | 'del' | 'add', text }] in reading order. Uses the longest common subsequence,
   * after setting aside the lines both texts start and end with.
   */
  function diffLines(before, after) {
    const a = splitLines(before), b = splitLines(after);
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let ea = a.length, eb = b.length;
    while (ea > start && eb > start && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
    const out = a.slice(0, start).map(text => ({ type: 'same', text }));
    const x = a.slice(start, ea), y = b.slice(start, eb);
    const n = x.length, m = y.length;
    if (n * m > 4e6) {
      // Too big to compare line by line: show it as replaced.
      x.forEach(text => out.push({ type: 'del', text }));
      y.forEach(text => out.push({ type: 'add', text }));
    } else {
      const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
      let i = 0, j = 0;
      while (i < n || j < m) {
        if (i < n && j < m && x[i] === y[j]) { out.push({ type: 'same', text: x[i] }); i++; j++; }
        else if (j >= m || (i < n && lcs[i + 1][j] >= lcs[i][j + 1])) out.push({ type: 'del', text: x[i++] });
        else out.push({ type: 'add', text: y[j++] });
      }
    }
    a.slice(ea).forEach(text => out.push({ type: 'same', text }));
    return out;
  }

  const api = {
    CASE_FIELDS, STATES, stepId, slugify, uniqueSlug,
    inlineToHtml, inlineToPlain, parseCase, writeCase, parseBlock, writeBlock, parseSteps, writeSteps, rangeLabel,
    createProject, blockTitleFn, resolveReferences, newStep, relatedOf, blockUsage, coverage,
    flatten, toGridTSV, extensionCase, toExtensionClip, toExtensionCheck, decodeReceipt, checkReceipt, decodeAdoClip, checkAdoCase,
    checkBridgeMessage, createTicketBook, workItemId, TICKET_MS, compareAdoCase, applyAdoChanges, summarizeAdoChanges, toCSV, lintCase, lintBlock, worstLevel, diffLines, hasTodo, stepTodos,
    runSteps, runCounts, runOutcome, runName, writeRun, parseRun, runSummary, localTime,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Stepwise = api;
})(typeof window !== 'undefined' ? window : globalThis);
