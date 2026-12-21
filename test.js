const S = require('./src/core.js');
const files = require('./src/sample.js');
const assert = require('assert');
const p = S.createProject();
for (const [path, text] of Object.entries(files)) {
  const id = path.split('/').pop().replace(/\.md$/, '');
  if (path.startsWith('cases/')) p.cases[id] = S.parseCase(id, text);
  if (path.startsWith('blocks/')) p.blocks[id] = S.parseBlock(id, text);
}
S.resolveReferences(p);
const bt = S.blockTitleFn(p);

// round trip is byte-identical for every sample file
for (const [path, text] of Object.entries(files)) {
  const id = path.split('/').pop().replace(/\.md$/, '');
  if (path.startsWith('cases/')) assert.strictEqual(S.writeCase(p.cases[id], bt), text, 'roundtrip ' + path);
  if (path.startsWith('blocks/')) assert.strictEqual(S.writeBlock(p.blocks[id]), text, 'roundtrip ' + path);
}
console.log('round trip ok');

const c = p.cases['expense-over-limit-approval'];
const textRows = S.flatten(p, c, { blocks: 'inline', repeats: 'text' });
console.log(textRows.map((r, i) => `${i + 1}. ${r.action}  =>  ${r.expected}`).join('\n'));
assert.strictEqual(textRows.length, 9);
assert.strictEqual(textRows[8].action, 'Repeat steps 3–6 as the manager');
// every row knows which of the case's steps it comes from (blocks and repeats included)
assert.deepStrictEqual(S.flatten(p, c, { blocks: 'inline', repeats: 'inline' }).map(r => c.steps.findIndex(st => st.id === r.src)), [0, 0, 1, 1, 1, 2, 3, 4, 5, 5, 5, 5]);
const inl = S.flatten(p, c, { blocks: 'inline', repeats: 'inline' });
assert.strictEqual(inl.length, 12);
const named = S.flatten(p, c, { blocks: 'name', repeats: 'text' });
assert.strictEqual(named[5].action, 'Repeat steps 2–3 as the manager');

// renumbering: insert a step at the top, repeat label follows
c.steps.unshift(S.newStep('action', new Set(), { action: 'Clear browser cache', expected: 'Cache cleared' }));
assert.match(S.writeCase(c, bt), /\[Repeat steps 3–4\] as the manager `#t7w2 repeat:p2x1\.\.m8q4`/);
c.steps.shift();

// hand-written steps (Claude style, no ids)
const hand = S.parseCase('x', `---\ntitle: Hand\n---\n\n## Steps\n\n1. Open app\n   Expected: Loads\n2. Use block: Create a basic expense report\n3. Click save\n   and wait\n   Expected: Saved\n   with toast\n4. Repeat steps 2-3 as admin\n5. Step five \`#k3f9\`\n6. dup id \`#k3f9\`\n`);
p.cases.x = hand; S.resolveReferences(p);
assert.strictEqual(hand.steps[1].type, 'use'); assert.strictEqual(hand.steps[1].block, 'create-basic-expense-report');
assert.strictEqual(hand.steps[2].action, 'Click save\nand wait'); assert.strictEqual(hand.steps[2].expected, 'Saved\nwith toast');
assert.strictEqual(hand.steps[3].from, hand.steps[1].id); assert.strictEqual(hand.steps[3].to, hand.steps[2].id); assert.strictEqual(hand.steps[3].note, 'as admin');
assert.notStrictEqual(hand.steps[4].id, hand.steps[5].id);
const again = S.parseCase('x', S.writeCase(hand, bt));
assert.deepStrictEqual(again.steps, hand.steps);
console.log('hand-written ok');
delete p.cases.x;

// checks
console.log(S.lintCase(p, p.cases['expense-pdf-export']));
const broken = JSON.parse(JSON.stringify(c)); broken.steps.splice(1, 1);
console.log(S.lintCase(p, broken).filter(i => i.level === 'error'));

// exports
console.log('--- TSV ---\n' + S.toGridTSV(c, textRows.slice(0, 3), {}));
const csv = S.toCSV(p, [p.cases['expense-pdf-export']], {});
console.log('--- CSV ---\n' + csv);
console.log(S.relatedOf(p, c), Object.keys(S.coverage(p)));

// formula-looking cells are neutralized in CSV, left alone in grid paste
const evil = S.parseCase('evil', `---\ntitle: =HYPERLINK("http://x")\n---\n\n## Steps\n\n1. -2+3 opens calc\n   Expected: @SUM(A1)\n`);
const evilCsv = S.toCSV(p, [evil], {});
assert.match(evilCsv, /,"'=HYPERLINK\(""http:\/\/x""\)",/);
assert.match(evilCsv, /,1,'-2\+3 opens calc,'@SUM\(A1\),/);
assert.match(S.toGridTSV(evil, S.flatten(p, evil), {}), /^=HYPERLINK/);
console.log('formula cells ok');

// a block used twice: written out every time, or once and then "Repeat steps"
const twice = S.parseCase('twice', `---\ntitle: Twice\n---\n\n## Steps\n\n1. Use block: Log in as an employee\n2. Sign out \`#so01\`\n   Expected: Signed out\n3. Use block: Log in as an employee\n`);
p.cases.twice = twice; S.resolveReferences(p);
assert.strictEqual(S.flatten(p, twice, { blocks: 'inline' }).length, 5);
const once = S.flatten(p, twice, { blocks: 'once' });
assert.strictEqual(once.length, 4);
assert.strictEqual(once[3].action, 'Repeat steps 1–2 (Log in as an employee)');
assert.strictEqual(once[3].expected, 'Same results as steps 1–2');
delete p.cases.twice;
console.log('block once ok');

// inline formatting: **bold**, *italic*, escaped \* and HTML stay safe
assert.strictEqual(S.inlineToHtml('Click **Save** and *wait*'), 'Click <strong>Save</strong> and <em>wait</em>');
assert.strictEqual(S.inlineToHtml('2 \\* 3 <b>'), '2 * 3 &lt;b&gt;');
assert.strictEqual(S.inlineToPlain('Click **Save**\nthen *wait*'), 'Click Save\nthen wait');
const boldCase = S.parseCase('b', `---\ntitle: B\n---\n\n## Steps\n\n1. Click **Save** \`#bb01\`\n   Expected: A *toast* appears\n`);
assert.match(S.toGridTSV(boldCase, S.flatten(p, boldCase), {}), /\tClick Save\tA toast appears/);
console.log('formatting ok');

// line diffs for reviewing changes made outside the app
const kinds = d => d.map(l => (l.type === 'same' ? ' ' : l.type === 'add' ? '+' : '-') + l.text).join('|');
assert.strictEqual(kinds(S.diffLines('a\nb\nc\n', 'a\nb\nc\n')), ' a| b| c');
assert.strictEqual(kinds(S.diffLines('a\nb\nc\n', 'a\nB\nc\n')), ' a|-b|+B| c');
assert.strictEqual(kinds(S.diffLines('a\nc', 'a\nb\nc')), ' a|+b| c');
assert.strictEqual(kinds(S.diffLines('a\nb\nc', 'a\nc')), ' a|-b| c');
assert.strictEqual(kinds(S.diffLines(null, 'x\ny\n')), '+x|+y');
assert.strictEqual(kinds(S.diffLines('x\r\ny', null)), '-x|-y');
assert.strictEqual(kinds(S.diffLines('', '')), '');
assert.strictEqual(kinds(S.diffLines('1\n2\n3\n4', '0\n1\n3\n4\n5')), '+0| 1|-2| 3| 4|+5');
const big = S.diffLines(files['cases/expense-over-limit-approval.md'], files['cases/expense-over-limit-approval.md'].replace('$600', '$700'));
assert.strictEqual(big.filter(l => l.type !== 'same').length, 2);
console.log('diff ok');

// frontmatter keys Stepwise doesn't know about are written back unchanged
const custom = `---\ntitle: Custom keys\nowner: Pat Lee # QA lead\nado_id: 42\nlinks:\n  - https://example.com/a\n  - https://example.com/b\nreviewed: [2026-10-01, "x, y"]\n---\n\n## Steps\n\n1. Do it \`#cu01\`\n   Expected: Done\n`;
const cc = S.parseCase('custom', custom);
assert.strictEqual(cc.ado_id, '42');
const written = S.writeCase(cc, bt);
for (const line of ['owner: Pat Lee # QA lead', 'links:', '  - https://example.com/a', '  - https://example.com/b', 'reviewed: [2026-10-01, "x, y"]']) {
  assert.ok(written.split('\n').includes(line), 'kept ' + line);
}
assert.strictEqual(S.writeCase(S.parseCase('custom', written), bt), written);
const cb = S.parseBlock('b', `---\ntitle: Block\nversion: 3\n---\n\n## Steps\n\n1. One \`#bk01\`\n`);
assert.match(S.writeBlock(cb), /^---\ntitle: Block\nversion: 3\n---/);
console.log('unknown frontmatter ok');

// AI instruction files: what gets added or updated in a folder
const W = require('./src/workspace.js');
const all = Object.keys(W.files);
assert.deepStrictEqual(W.plan({}).map(f => `${f.path}:${f.why}`), all.map(p => `${p}:add`));
assert.deepStrictEqual(W.plan({ ...W.files }), []);
for (const name of ['Review cases', 'Draft cases from a user story', 'Find steps worth reusing', 'Cases from a transcript']) {
  assert.ok(W.files['AGENTS.md'].includes(`### ${name}\n`), 'AGENTS.md has ' + name);
  assert.ok(Object.values(W.prompts).some(p => p('cases/x.md').includes(`"${name}" workflow in AGENTS.md`)), 'a prompt uses ' + name);
  assert.ok(Object.values(W.files).some(t => t.startsWith('---') && t.includes(`"${name}" workflow in AGENTS.md`)), 'a command uses ' + name);
}
// an AGENTS.md from an older Stepwise that someone edited keeps their text and gets the workflows
const olderAgents = W.files['AGENTS.md'].slice(0, W.files['AGENTS.md'].indexOf('## Workflows')).trimEnd() + '\n\n## Our notes\n\nUse the staging tenant.\n';
const appended = W.plan({ ...W.files, 'AGENTS.md': olderAgents });
assert.deepStrictEqual(appended.map(f => f.why), ['append']);
assert.ok(appended[0].text.startsWith(olderAgents.trimEnd()) && W.hasWorkflows(appended[0].text));
// the version before runs/ is updated when nobody edited it
const beforeRuns = W.files['AGENTS.md'].replace(/- `runs\/`[^]*?(?=- `\.claude)/, '');
assert.strictEqual(W.fingerprint(beforeRuns), 'def4d3e2');
assert.deepStrictEqual(W.plan({ ...W.files, 'AGENTS.md': beforeRuns }).map(f => `${f.path}:${f.why}`), ['AGENTS.md:update']);
// someone else's AGENTS.md and edited commands are left alone
assert.deepStrictEqual(W.plan({ ...W.files, 'AGENTS.md': '# Our repo\n', '.claude/commands/audit.md': 'mine\n' }), []);
// an old full-guide CLAUDE.md is replaced, a CLAUDE.md someone wrote isn't
assert.deepStrictEqual(W.plan({ ...W.files, 'CLAUDE.md': '# Stepwise test cases\n\nold guide\n' }).map(f => f.why), ['update']);
assert.deepStrictEqual(W.plan({ ...W.files, 'CLAUDE.md': '# Mine\n' }), []);
assert.ok(W.fingerprint('') === '811c9dc5');
// prompts stay short enough for a link, and transcript files get safe names
for (const p of Object.values(W.prompts)) assert.ok(p('transcripts/2026-10-17-x.md').length < 300);
const day = new Date(2026, 9, 17, 23, 30);
assert.strictEqual(W.transcriptName('Expense approval — iPhone café!', day), '2026-10-17-expense-approval-iphone-cafe');
assert.strictEqual(W.transcriptName('  ', day), '2026-10-17-transcript');
assert.match(W.transcriptName('x'.repeat(200), day), /^2026-10-17-x{60}$/);
assert.strictEqual(W.transcriptFile('', 'a\r\nb\r\n\n', day), '# Test session\n\nNarrated test session, saved by Stepwise on 2026-10-17.\n\n---\n\na\nb\n');
console.log('workspace files ok');

// YAML block lists and trailing comments in frontmatter
const yamlCase = S.parseCase('y', `---\ntitle: "Fix #12 # not a comment"\nado_id:      # filled in once it's in ADO\ntags:\n  - expenses\n  - "approvals, managers"\ntests:\n- 1201\n- 1202 # main story\nrelated: [a, b] # both ways\npriority: 1 # highest\n---\n\n## Steps\n\n1. Go \`#yy01\`\n`);
assert.strictEqual(yamlCase.title, 'Fix #12 # not a comment');
assert.strictEqual(yamlCase.ado_id, '');
assert.deepStrictEqual(yamlCase.tags, ['expenses', 'approvals, managers']);
assert.deepStrictEqual(yamlCase.tests, ['1201', '1202']);
assert.deepStrictEqual(yamlCase.related, ['a', 'b']);
assert.strictEqual(yamlCase.priority, '1');
assert.deepStrictEqual(S.parseCase('y', S.writeCase(yamlCase, bt)).tags, yamlCase.tags);
assert.strictEqual(S.parseCase('t', '---\ntitle: Pay invoice #1234\n---\n').title, 'Pay invoice'); // YAML: " #" starts a comment
console.log('yaml lists ok');

// TODOs an AI assistant (or a person) left to settle are flagged, step by step
const todo = S.parseCase('todo', `---\ntitle: Receipt photo\n---\n\n## Description\n\nTODO: which receipts?\n\n## Steps\n\n1. Take a photo \`#td01\`\n   Expected: The amount fills in. TODO: what if the date is in the future?\n2. ??? \`#td02\`\n   Expected: Saved\n3. Add it to my todo list \`#td03\`\n   Expected: TODOS stay lowercase-free\n`);
const todoMsgs = S.lintCase(p, todo).filter(i => /TODO/.test(i.msg));
assert.deepStrictEqual(todoMsgs.map(i => [i.level, i.msg, i.step]), [
  ['warn', 'The description has a TODO.', undefined],
  ['warn', "Step 1's expected result has a TODO.", 'td01'],
  ['warn', "Step 2's action has a TODO.", 'td02'],
]);
assert.ok(S.hasTodo('TODO: x') && S.hasTodo('what now???') && !S.hasTodo('a todo list') && !S.hasTodo('TODOS') && !S.hasTodo(null));
assert.deepStrictEqual(S.stepTodos({ action: 'Repeat', expected: '', note: 'as TODO' }).map(([k]) => k), ['note']);
const todoBlock = S.parseBlock('tb', `---\ntitle: Block\n---\n\n## Steps\n\n1. Sign in \`#tb01\`\n   Expected: TODO\n`);
assert.ok(S.lintBlock(p, todoBlock).some(i => i.msg === "Step 1's expected result has a TODO." && i.step === 'tb01'));
console.log('todos ok');

// the browser extension's clipboard payload: what Stepwise writes is what the extension reads
{
  const { decodePayload } = require('./extension/payload.js');
  const same = html => html;
  const ext = S.parseCase('x', `---\ntitle: Café check\n---\n\n## Description\n\nTODO: why\n\n## Steps\n\n1. Click **Save** \`#xx01\`\n   Expected: A *toast* <appears>\n2. Wait \`#xx02\`\n`);
  const clip = S.toExtensionClip(ext.title, S.flatten(p, ext), ext.description, { file: 'cafe-check', ado_id: 42, copied_at: '2026-11-13T10:00:00.000Z' });
  assert.deepStrictEqual(decodePayload(clip.html, same), {
    kind: 'case', title: 'Café check',
    steps: [{ action: 'Click <strong>Save</strong>', expected: 'A <em>toast</em> &lt;appears&gt;' }, { action: 'Wait', expected: '' }],
    description: 'TODO: why', todos: 1, file: 'cafe-check', ado_id: '42', copied_at: '2026-11-13T10:00:00.000Z',
  });
  // without meta it still decodes, with empty file and ID and the time it was copied
  const bare = decodePayload(S.toExtensionClip('T', [], '').html, same);
  assert.deepStrictEqual([bare.file, bare.ado_id, !Number.isNaN(Date.parse(bare.copied_at))], ['', '', true]);
  assert.strictEqual(clip.text, 'Café check\n\n1. Click Save\n   Expected: A toast <appears>\n2. Wait\n\nTODO: why');
  // every HTML field goes through the sanitizer, and the title never does (it's typed as text)
  const seen = [];
  decodePayload(clip.html, h => (seen.push(h), h));
  assert.deepStrictEqual(seen, ['Click <strong>Save</strong>', 'A <em>toast</em> &lt;appears&gt;', 'Wait', '', 'TODO: why']);
  // anything that isn't a well-formed v1 payload is ignored, so the paste goes through as normal
  const wrap = obj => `<div data-stepwise-case="${Buffer.from(JSON.stringify(obj)).toString('base64')}"></div>`;
  const good = { v: 1, title: 'T', steps: [{ action: 'a', expected: '' }] };
  assert.ok(decodePayload(wrap(good), same));
  for (const bad of [{ ...good, v: 2 }, { ...good, title: 1 }, { ...good, steps: 'x' }, { ...good, steps: [{ action: 'a' }] },
    { ...good, steps: [null] }, { ...good, description: {} }, null, 'text']) assert.strictEqual(decodePayload(wrap(bad), same), null);
  for (const junk of ['<p>no payload</p>', '<div data-stepwise-case="!!!"></div>', '<div data-stepwise-case="bm90IGpzb24="></div>', null, undefined])
    assert.strictEqual(decodePayload(junk, same), null);
  assert.strictEqual(decodePayload(wrap({ ...good, todos: -3 }), same).todos, 0);
  console.log('extension clip ok');
}

// the other direction: a Test Case the extension read from ADO, pasted into Stepwise
{
  const { encodeAdoCase } = require('./extension/payload.js');
  const ado = {
    id: '1001', title: ' Example Test Case ', area: 'Example Area', priority: '1', state: 'Ready', assigned: 'Chris Webb',
    tags: ['smoke', ' smoke', 'login', '', 3], description: '<div>Why</div>',
    steps: [{ action: '<div><p>Open the <strong>login</strong> page</p></div>', expected: '<p>Form shown</p>' }, { action: 'Wait', expected: '' }],
  };
  const clip = encodeAdoCase(ado);
  assert.deepStrictEqual(S.decodeAdoClip(clip.html), {
    ado_id: '1001', title: 'Example Test Case', area: 'Example Area', priority: '1', state: 'Ready', assigned: 'Chris Webb',
    tags: ['smoke', 'login'], description: '<div>Why</div>', steps: ado.steps,
  });
  assert.strictEqual(clip.text, ' Example Test Case  (ADO 1001)\n\n1. Open the login page\n   Expected: Form shown\n2. Wait');
  // the two payloads can't be mistaken for each other
  assert.strictEqual(S.decodeAdoClip(S.toExtensionClip('T', [], '').html), null);
  assert.strictEqual(require('./extension/payload.js').decodePayload(clip.html, h => h), null);
  // unknown states and priorities fall back to Stepwise's defaults; anything malformed is ignored
  const wrap = o => `<div data-stepwise-ado-case="${Buffer.from(JSON.stringify(o)).toString('base64')}"></div>`;
  const ok = { v: 1, id: '12', title: 'T', steps: [] };
  assert.deepStrictEqual((({ priority, state, tags, area }) => ({ priority, state, tags, area }))(S.decodeAdoClip(wrap({ ...ok, priority: '9', state: 'Active', tags: 'x', area: 5 }))),
    { priority: '2', state: 'Design', tags: [], area: '' });
  for (const bad of [{ ...ok, v: 2 }, { ...ok, id: 12 }, { ...ok, id: '12; rm' }, { ...ok, title: null }, { ...ok, steps: [{ action: 1, expected: '' }] }, null])
    assert.strictEqual(S.decodeAdoClip(wrap(bad)), null);
  for (const junk of ['<p>x</p>', '<div data-stepwise-ado-case="%%"></div>', null]) assert.strictEqual(S.decodeAdoClip(junk), null);
  console.log('ado clip ok');
}

// text can't break a case file's structure: whatever goes in comes back out unchanged
{
  const nasty = S.parseCase('n', '');
  Object.assign(nasty, {
    title: 'Hi\nado_id: 999', area: 'A\r\nstate: Closed', assigned: 'x\ty', ado_id: '12',
    tags: ['a\n---\n## Steps\n\n1. injected', '"quoted', "'single", 'plain'],
    description: 'Intro\n## Steps\n\n1. evil step\n\\## already escaped\n\\\\## twice',
    preconditions: '## Preconditions\nok',
  });
  nasty.steps = [
    S.newStep('action', new Set(), { action: 'Do\n2. not a step\nExpected: not expected\n → arrow\n\\3. backslash', expected: 'ok\n4. still expected\nexpected result: still\n## heading' }),
    S.newStep('action', new Set(), { action: 'Second', expected: '' }),
  ];
  const back = S.parseCase('n', S.writeCase(nasty, bt));
  for (const k of ['title', 'area', 'assigned', 'ado_id', 'state', 'tags', 'description', 'preconditions']) assert.deepStrictEqual(back[k], nasty[k], k);
  assert.deepStrictEqual(back.steps.map(s => [s.id, s.action, s.expected]), nasty.steps.map(s => [s.id, s.action, s.expected]));
  const blk = { kind: 'block', id: 'b', title: 'B\nx', description: '## Steps\n1. no', steps: [S.newStep('action', new Set(), { action: 'a\n2. b', expected: '' })] };
  const blkBack = S.parseBlock('b', S.writeBlock(blk));
  assert.deepStrictEqual([blkBack.title, blkBack.description, blkBack.steps[0].action], [blk.title, blk.description, blk.steps[0].action]);
  console.log('structure escaping ok');
}

// single-line fields from ADO lose line breaks and are capped
{
  const { encodeAdoCase } = require('./extension/payload.js');
  const d = S.decodeAdoClip(encodeAdoCase({ id: '7', title: 'A\nado_id: 1', area: 'X\r\nY', assigned: 'Z\u0000', tags: ['t\n---', 'x'.repeat(500)], steps: [] }).html);
  assert.deepStrictEqual([d.title, d.area, d.assigned, d.tags[0], d.tags[1].length], ['A ado_id: 1', 'X Y', 'Z', 't ---', 400]);
  assert.strictEqual(S.decodeAdoClip(encodeAdoCase({ id: '7', title: 'x'.repeat(300), steps: [] }).html).title.length, 255);
  console.log('ado field limits ok');
}

// a step whose first line reads like a block or repeat (Stepwise's own exports write "Repeat steps
// 3–6", which can come back from ADO) stays an ordinary step; hand-written forms still work
{
  const heads = ['[Use block: Login]', 'Use shared steps: X', '[Repeat steps 1–2] as manager', 'Repeat steps 1-1', 'repeat step 2 to 3',
    '\\[Use block: x]', '\\\\Repeat steps 1', '  [Use block: spaced]', 'Click `#zzzz use:evil`', '\\plain backslash'];
  const hc = S.parseCase('h', '');
  hc.title = 'H';
  const taken = new Set();
  hc.steps = ['First', ...heads].map(a => { const s = S.newStep('action', taken, { action: a + '\nmore', expected: 'e' }); taken.add(s.id); return s; });
  const hb = S.parseCase('h', S.writeCase(hc, bt));
  assert.deepStrictEqual(hb.steps.map(s => [s.type, s.action, s.expected]), hc.steps.map(s => ['action', s.action.replace(/^\s+/, ''), 'e']));
  const hand = S.parseCase('w', `---\ntitle: W\n---\n\n## Steps\n\n1. Sign in\n2. [Use block: Login]\n3. Repeat steps 1–1 as admin\n`);
  assert.deepStrictEqual(hand.steps.map(s => s.type), ['action', 'use', 'repeat']);
  console.log('step heads ok');
}

// set-up check and receipts: Stepwise → extension → Stepwise
{
  const { decodePayload, encodeReceipt, encodeCheckOk } = require('./extension/payload.js');
  const same = h => h;
  assert.deepStrictEqual(decodePayload(S.toExtensionCheck('2026-11-13T10:00:00.000Z').html, same), { kind: 'check', copied_at: '2026-11-13T10:00:00.000Z' });
  const wrap = o => `<div data-stepwise-case="${Buffer.from(JSON.stringify(o)).toString('base64')}"></div>`;
  assert.strictEqual(decodePayload(wrap({ v: 1, kind: 'other', title: 'T', steps: [] }), same), null);
  assert.deepStrictEqual((({ file, ado_id }) => ({ file, ado_id }))(decodePayload(wrap({ v: 1, title: 'T', steps: [], file: '../etc', ado_id: '12x' }), same)), { file: '', ado_id: '' });

  const r = encodeReceipt({ file: 'login-works', ado_id: '1002', title: 'Login works' });
  assert.deepStrictEqual(S.decodeReceipt(r.html), { kind: 'receipt', file: 'login-works', ado_id: '1002', title: 'Login works' });
  assert.match(r.text, /ADO #1002/);
  assert.deepStrictEqual(S.decodeReceipt(encodeCheckOk({ browser: 'Microsoft Edge', version: '0.2.0' }).html), { kind: 'check-ok', browser: 'Microsoft Edge', version: '0.2.0' });
  // receipts and the two case payloads are never mistaken for each other
  assert.strictEqual(S.decodeReceipt(S.toExtensionClip('T', [], '').html), null);
  assert.strictEqual(S.decodeAdoClip(r.html), null);
  assert.strictEqual(decodePayload(r.html, same), null);
  const rwrap = o => `<div data-stepwise-receipt="${Buffer.from(JSON.stringify(o)).toString('base64')}"></div>`;
  for (const bad of [{ v: 1, kind: 'receipt', file: 'a', ado_id: 'x' }, { v: 1, kind: 'receipt', file: '../a', ado_id: '1' }, { v: 2, kind: 'check-ok' }, { v: 1, kind: 'nope' }])
    assert.strictEqual(S.decodeReceipt(rwrap(bad)), null);
  console.log('receipts ok');
}

// the direct connection: the same shape checks on plain objects, message checks, tickets
{
  // the case object is the one inside the clipboard payload
  const { decodePayload } = require('./extension/payload.js');
  const ext = S.parseCase('x', `---\ntitle: Ticket case\n---\n\n## Steps\n\n1. Click **Go** \`#tk01\`\n   Expected: TODO\n`);
  const rows = S.flatten(p, ext);
  const obj = S.extensionCase(ext.title, rows, '', { file: 'ticket-case', ado_id: '9', copied_at: '2026-11-14T09:00:00.000Z' });
  assert.deepStrictEqual(obj, { v: 1, kind: 'case', title: 'Ticket case', steps: [{ action: 'Click <strong>Go</strong>', expected: 'TODO' }],
    description: '', todos: 1, file: 'ticket-case', ado_id: '9', copied_at: '2026-11-14T09:00:00.000Z' });
  const fromClip = decodePayload(S.toExtensionClip(ext.title, rows, '', { file: 'ticket-case', ado_id: '9', copied_at: obj.copied_at }).html, h => h);
  assert.deepStrictEqual(fromClip, (({ v, ...rest }) => rest)(obj));

  // checkAdoCase / checkReceipt: decodeAdoClip and decodeReceipt's rules, without the clipboard wrapping
  const ok = { id: '12', title: ' T\n2 ', steps: [{ action: '<b>a</b>', expected: '' }], tags: ['x', 'x', 7], priority: '3', state: 'Ready' };
  assert.deepStrictEqual(S.checkAdoCase(ok), { ado_id: '12', title: 'T 2', area: '', priority: '3', state: 'Ready', assigned: '', tags: ['x'], steps: ok.steps, description: '' });
  for (const bad of [null, 'x', [], { ...ok, id: 12 }, { ...ok, id: '1'.repeat(11) }, { ...ok, title: 5 }, { ...ok, steps: [{ action: 'a' }] }, { ...ok, steps: {} }])
    assert.strictEqual(S.checkAdoCase(bad), null);
  assert.deepStrictEqual(S.checkReceipt({ file: 'login-works', ado_id: '1002', title: 'Login\nworks' }), { file: 'login-works', ado_id: '1002', title: 'Login works' });
  for (const bad of [null, { file: '../x', ado_id: '1' }, { file: 'a', ado_id: 1 }, { file: 'a', ado_id: '1a' }, { file: '', ado_id: '1' }, { ado_id: '1' }])
    assert.strictEqual(S.checkReceipt(bad), null);

  // messages from the extension
  const T = 'a1b2c3d4e5f60718';
  const chk = S.checkBridgeMessage;
  assert.deepStrictEqual(chk({ v: 1, type: 'hello', version: '0.3.0', browser: 'Microsoft Edge' }), { type: 'hello', browser: 'Microsoft Edge', version: '0.3.0' });
  assert.deepStrictEqual(chk({ v: 1, type: 'hello', version: { x: 1 }, browser: 'E\ndge' }), { type: 'hello', browser: 'E dge', version: '' });
  assert.deepStrictEqual(chk({ v: 1, type: 'take-ticket', ticket: T }), { type: 'take-ticket', browser: '', ticket: T });
  assert.deepStrictEqual(chk({ v: 1, type: 'status', ado_id: '42' }), { type: 'status', browser: '', ado_id: '42' });
  assert.deepStrictEqual(chk({ v: 1, type: 'open-case' }), { type: 'open-case', browser: '' });
  assert.deepStrictEqual(chk({ v: 1, type: 'saved', file: 'login-works', ado_id: '1003', title: 'Login', ticket: T }),
    { type: 'saved', browser: '', file: 'login-works', ado_id: '1003', title: 'Login', ticket: T });
  assert.strictEqual(chk({ v: 1, type: 'saved', file: 'login-works', ado_id: '1003' }).ticket, undefined);
  assert.strictEqual(chk({ v: 1, type: 'ado-case', case: ok }).case.ado_id, '12');
  for (const [bad, error] of [
    [null, 'bad-request'], [[], 'bad-request'], ['hello', 'bad-request'], [{ type: 'hello' }, 'bad-version'], [{ v: 2, type: 'hello' }, 'bad-version'],
    [{ v: 1, type: 'nope' }, 'unknown-type'], [{ v: 1 }, 'unknown-type'],
    [{ v: 1, type: 'take-ticket' }, 'bad-request'], [{ v: 1, type: 'take-ticket', ticket: 'A1B2C3D4E5F60718' }, 'bad-request'], [{ v: 1, type: 'take-ticket', ticket: T + '0' }, 'bad-request'],
    [{ v: 1, type: 'status', ado_id: 42 }, 'bad-request'], [{ v: 1, type: 'status', ado_id: '4 2' }, 'bad-request'],
    [{ v: 1, type: 'saved', file: '../x', ado_id: '1' }, 'bad-request'], [{ v: 1, type: 'saved', file: 'x', ado_id: '1', ticket: 'nope' }, 'bad-request'],
    [{ v: 1, type: 'ado-case', case: { ...ok, steps: null } }, 'bad-request'], [{ v: 1, type: 'ado-case' }, 'bad-request'], [{ v: 1, type: 'ado-case', case: ok, ticket: 5 }, 'bad-request'],
  ]) assert.deepStrictEqual(chk(bad), { error }, JSON.stringify(bad));

  // tickets: random, one use, ten minutes
  const book = S.createTicketBook();
  const t0 = 1_000_000;
  const id = book.make({ mode: 'new', file: 'login-works', folder: '/f' }, t0);
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.notStrictEqual(book.make({ mode: 'check' }, t0), id);
  assert.deepStrictEqual(book.get(id), { file: 'login-works', ado_id: '', folder: '/f', mode: 'new', id, created: t0, used: false });
  assert.deepStrictEqual(book.take('0000000000000000', t0), { error: 'unknown-ticket' });
  assert.strictEqual(book.take(id, t0 + 1000).ticket.mode, 'new');
  assert.deepStrictEqual(book.take(id, t0 + 2000), { error: 'used-ticket' });
  assert.strictEqual(book.get(id).used, true); // still known, so the ID that comes back later finds its case
  const late = book.make({ mode: 'get', ado_id: '7' }, t0);
  assert.deepStrictEqual(book.take(late, t0 + S.TICKET_MS + 1), { error: 'expired-ticket' });
  book.make({ mode: 'check' }, t0 + 25 * 3600 * 1000); // a day later the old ones are forgotten
  assert.strictEqual(book.get(id), null);

  // Get a case from ADO: an ID or a link to the work item
  for (const [text, want] of [['1001', '1001'], [' #1001 ', '1001'], ['https://dev.azure.com/org/proj/_workitems/edit/1001', '1001'],
    ['https://dev.azure.com/org/proj/_workitems/edit/1001/', '1001'], ['https://org.visualstudio.com/proj/_workitems/edit/12?src=x', '12'],
    ['https://dev.azure.com/org/proj/_testPlans/define?planId=1&suiteId=2&workitem=345', '345'], ['https://ado.example.com/tfs/coll/proj/_workitems/edit/9#x', '9'],
    ['', null], ['abc', null], ['12345678901', null], ['https://dev.azure.com/org/proj', null], ['javascript:alert(1)//_workitems/edit/1', null],
    ['https://dev.azure.com/org/proj/_workitems/edit/12abc', null], ['https://x/?workitem=1;2', null]]) assert.strictEqual(S.workItemId(text), want, text);
  console.log('direct connection ok');
}

// updating a case from ADO: compare with what was sent, apply what can be written back
{
  const c = JSON.parse(JSON.stringify(p.cases['expense-over-limit-approval']));
  const opts = { blocks: 'inline', repeats: 'text' };
  const rows = S.flatten(p, c, opts);
  const o = p.cases['expense-over-limit-approval'];
  const fromCase = () => ({
    title: o.title, description: o.description, preconditions: o.preconditions, state: o.state, priority: o.priority,
    tags: [...o.tags], area: o.area, assigned: o.assigned, steps: rows.map(r => ({ action: r.action, expected: r.expected })),
  });
  // the same case, with the noise ADO adds (spacing, tag order and case), is the same
  const same = fromCase();
  same.tags = ['Approvals', 'expenses'];
  same.steps[5] = { action: same.steps[5].action + '  ', expected: same.steps[5].expected + '\r\n' };
  assert.strictEqual(S.compareAdoCase(p, c, same, opts).same, true);

  const ado = fromCase();
  ado.state = 'Ready';
  ado.steps[5].expected = 'An **"Approval required"** banner appears';
  ado.steps[0].action = 'Go to the sign-in page';
  ado.steps.push({ action: 'Sign out', expected: 'The sign-in page shows' }, { action: 'Close the browser', expected: '' });
  const diff = S.compareAdoCase(p, c, ado, opts);
  assert.strictEqual(diff.same, false);
  assert.deepStrictEqual(diff.fields.map(f => [f.key, f.before, f.after]), [['state', 'Design', 'Ready']]);
  assert.deepStrictEqual(diff.steps.map(d => [d.index, d.change, d.part || '', d.apply, d.why || '']),
    [[0, 'changed', 'action', false, 'block'], [5, 'changed', 'expected', true, ''], [9, 'added', '', true, ''], [10, 'added', '', true, '']]);
  assert.deepStrictEqual([diff.steps[0].block, diff.steps[0].blockTitle], ['log-in-as-employee', 'Log in as an employee']);
  assert.strictEqual(diff.applicable, 4);
  assert.deepStrictEqual(S.summarizeAdoChanges(diff), ['Step 6 expected result changed', 'Steps 10–11 added', 'State: Design → Ready']);
  S.applyAdoChanges(p, c, diff);
  assert.strictEqual(c.state, 'Ready');
  assert.strictEqual(c.steps.find(s => s.id === 'm8q4').expected, 'An **"Approval required"** banner appears');
  assert.deepStrictEqual(c.steps.slice(-2).map(s => [s.type, s.action, s.expected]), [['action', 'Sign out', 'The sign-in page shows'], ['action', 'Close the browser', '']]);
  assert.strictEqual(new Set(c.steps.map(s => s.id)).size, c.steps.length);
  // the block itself is never touched
  assert.strictEqual(p.blocks['log-in-as-employee'].steps[0].action, 'Go to the Expense Hub sign-in page');
  // after applying, the case matches ADO except the block row it couldn't write back
  assert.deepStrictEqual(S.compareAdoCase(p, c, ado, opts).steps.map(d => d.index), [0]);

  // rows missing at the end remove plain steps, but not a step a repeat starts or ends at, nor a repeat
  const c2 = JSON.parse(JSON.stringify(p.cases['expense-over-limit-approval']));
  const short = fromCase();
  short.steps = short.steps.slice(0, 7);
  const d2 = S.compareAdoCase(p, c2, short, opts);
  assert.deepStrictEqual(d2.steps.map(d => [d.index, d.change, d.apply, d.why || '']), [[7, 'removed', true, ''], [8, 'removed', false, 'repeat']]);
  assert.deepStrictEqual(S.summarizeAdoChanges(d2), ['Step 8 removed']);
  S.applyAdoChanges(p, c2, d2);
  assert.deepStrictEqual(c2.steps.map(s => s.id), ['k3f9', 'p2x1', 'm8q4', 'r5d2', 't7w2']);
  const shorter = fromCase();
  shorter.steps = shorter.steps.slice(0, 5);
  assert.deepStrictEqual(S.compareAdoCase(p, p.cases['expense-over-limit-approval'], shorter, opts).steps.filter(d => d.src === 'm8q4').map(d => d.why), ['referenced']);

  // tags, area and the rest
  const tags = fromCase();
  Object.assign(tags, { tags: ['expenses'], area: 'Expense Hub\\Reports', priority: '3', title: 'Over $500 needs approval' });
  const d3 = S.compareAdoCase(p, c2, tags, opts);
  assert.deepStrictEqual(S.summarizeAdoChanges(d3).filter(t => !t.startsWith('Step')), ['Title changed', 'Priority: 1 → 3', 'Tags changed', 'Area path changed']);
  S.applyAdoChanges(p, c2, d3);
  assert.deepStrictEqual([c2.title, c2.tags, c2.area, c2.priority], ['Over $500 needs approval', ['expenses'], 'Expense Hub\\Reports', '3']);
  console.log('update from ADO ok');
}

// test runs: the steps to go through, and the file a finished run is saved as
{
  const p = S.createProject();
  for (const [path, text] of Object.entries(files)) {
    const id = path.split('/').pop().replace(/\.md$/, '');
    if (path.startsWith('cases/')) p.cases[id] = S.parseCase(id, text);
    if (path.startsWith('blocks/')) p.blocks[id] = S.parseBlock(id, text);
  }
  const c = p.cases['expense-over-limit-approval'];
  const steps = S.runSteps(p, c);
  assert.strictEqual(steps.length, 12);
  assert.deepStrictEqual(steps[0].group, { kind: 'block', label: 'Log in as an employee', n: 1, of: 2 });
  assert.strictEqual(steps[5].group, null);
  // a repeat names the steps it repeats by this run's numbers, and its note isn't said twice
  assert.deepStrictEqual(steps[8].group, { kind: 'repeat', label: 'steps 3–6 as the manager', n: 1, of: 4 });
  assert.strictEqual(steps[8].action, steps[2].action);
  // when a repeat expects something else, the step says which result is for this time
  assert.strictEqual(steps[11].expected, `This time: ${c.steps[5].expected}\nLast time: ${steps[5].expected}`);
  assert.ok(steps.every(s => s.result === '' && s.note === ''));
  // a broken reference still gives a step to look at, and an empty step gives none
  const odd = S.parseCase('odd', '---\ntitle: Odd\n---\n\n## Steps\n\n1. Use block: Nope\n2. `#em01`\n3. Go `#go01`\n');
  assert.deepStrictEqual(S.runSteps(p, odd).map(s => [s.action, s.group]), [['[Missing block: Nope]', null], ['Go', null]]);

  const mark = list => list.map(result => ({ result }));
  assert.strictEqual(S.runOutcome(mark(['passed', 'failed', ''])), 'failed');
  assert.strictEqual(S.runOutcome(mark(['passed', 'passed'])), 'passed');
  assert.strictEqual(S.runOutcome(mark(['passed', 'skipped'])), ''); // a person decides
  assert.strictEqual(S.runOutcome(mark(['passed', ''])), '');
  assert.strictEqual(S.runOutcome([]), '');
  assert.deepStrictEqual(S.runCounts(mark(['passed', 'failed', 'skipped', '', ''])), { passed: 1, failed: 1, skipped: 1, left: 2 });

  // everything survives the file, including text that looks like the file's own structure
  steps[0].result = 'passed';
  steps[1].result = 'skipped';
  Object.assign(steps[5], { result: 'failed', action: 'Add a line\n2. not a step\nResult: Passed\n\\Note: kept', expected: 'Banner\nExpected: twice\n\nafter a gap', note: 'Nothing showed\nBlock: x\n## not a heading\n3.' });
  steps[6].action = '';
  const run = {
    case: 'expense-over-limit-approval', title: 'Over $500: needs "approval" # really', ado_id: '42', result: 'failed', environment: 'Build 214, Edge',
    started: '2026-12-21T14:05:09-05:00', finished: '2026-12-21T14:12:00-05:00', notes: 'First line\n## Steps\nlast', preconditions: '- **qa.employee** exists', steps,
  };
  const file = S.writeRun(run);
  assert.deepStrictEqual(S.parseRun('runs/a.md', file), { path: 'runs/a.md', ...run });
  assert.strictEqual(S.writeRun(S.parseRun('runs/a.md', file)), file);
  assert.match(file, /\n1\. Go to the Expense Hub sign-in page\n   Expected: The sign-in page loads\n   Block: Log in as an employee \(1 of 2\)\n   Result: Passed\n2\. /);
  assert.match(file, /\n   Result: Not run\n/);
  // a file from somewhere else can't bring in results Stepwise doesn't know
  const strange = S.parseRun('runs/b.md', '---\ncase: x\nresult: <b>Great</b>\n---\n\n## Steps\n\n1. A\n   Result: maybe\n');
  assert.deepStrictEqual([strange.result, strange.steps[0].result, strange.started], ['', '', '']);
  assert.deepStrictEqual(S.parseRun('runs/c.md', 'nonsense').steps, []);
  assert.strictEqual(S.parseRun('runs/d.md', '---\ncase: x\nstarted: build x=1\n---\n').started, '');

  assert.strictEqual(S.runName(run), '2026-12-21-1405-over-500-needs-approval-really');
  assert.strictEqual(S.runName({ ...run, title: 'It doesn’t save' }), '2026-12-21-1405-it-doesnt-save');
  assert.strictEqual(S.runName({ ...run, title: '☂' }), '2026-12-21-1405-run');
  assert.ok(S.runName({ ...run, title: 'x y '.repeat(60) }).length <= 96); // room for -2, -3…
  const at = new Date(2026, 11, 21, 14, 5, 9);
  assert.match(S.localTime(at), /^2026-12-21T14:05:09[+-]\d\d:\d\d$/);
  assert.strictEqual(new Date(S.localTime(at)).getTime(), at.getTime());

  // the summary for a bug: expected results only where a step failed, and no markup from notes
  steps[5].note = 'Got <b>nothing</b>';
  const sum = S.runSummary(run, '21 Dec 2026, 14:05');
  assert.ok(sum.text.startsWith('Failed: Over $500: needs "approval" # really (ADO #42)\nRun: 21 Dec 2026, 14:05\nEnvironment: Build 214, Edge\nSteps: 1 passed, 1 failed, 1 skipped, 9 not run\nPreconditions: - qa.employee exists\n'));
  assert.match(sum.text, /\n1\. Go to the Expense Hub sign-in page \[PASSED\]\n2\. .* \[SKIPPED\]\n/);
  assert.ok(sum.text.includes('\n   What happened: Got <b>nothing</b>\n'));
  assert.ok(sum.html.includes('<b>What happened:</b> Got &lt;b&gt;nothing&lt;/b&gt;'));
  assert.ok(sum.html.includes('<strong>qa.employee</strong>'));
  console.log('test runs ok');
}
