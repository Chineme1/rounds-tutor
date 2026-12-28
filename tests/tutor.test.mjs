// The parts that put the tutor in charge: the plan and its clock, notebooks,
// what the student types, and the widgets it makes through MCP.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readHarness } from '../scripts/lib.mjs';
import * as L from '../app/core/learner.js';
import * as N from '../app/core/notebook.js';
import * as T from '../app/core/timeplan.js';
import * as C from '../app/core/conductor.js';
import { Content } from '../app/core/content.js';
import { readIntent } from '../app/core/intent.js';
import { sectionizePages } from '../app/core/ingest.js';
import { schemaErrors } from '../app/core/schema.js';
import { seededRandom } from '../app/core/text.js';
import { connect, httpTransport, localTransport, UI_MIME } from '../app/mcp/client.js';
import { sealed } from '../app/mcp/view.js';
import { createWidgetServer } from '../app/mcp/widgets.js';

const h = await readHarness(); const P = h.policy; const starter = h.packs[0];
const make = () => {
  const l = L.createLearner(P, 1e12);
  L.addSource(l, { id: 'a', title: 'Heart' }, starter.concepts.slice(0, 2).map((c) => ({ ...structuredClone(c), origin: 'pack' })));
  L.addSource(l, { id: 'b', title: 'Nerve' }, starter.concepts.slice(2).map((c) => ({ ...structuredClone(c), origin: 'pack' })));
  N.ensureNotebooks(l, 1e12); return l;
};

test('older records get one notebook per source, once, and notebooks do not mix', () => {
  const l = make(); N.ensureNotebooks(l, 2e12);
  assert.deepEqual(l.notebooks.map((n) => n.title), ['Heart', 'Nerve']);
  const s = N.scopeOf(l, l.notebooks[0]);
  assert.equal(s.concepts.length, 2); assert.equal(s.concepts[0], l.concepts[0], 'the real concept, so progress is saved');
  l.sources[0].off = true; assert.equal(N.scopeOf(l, l.notebooks[0]).concepts.length, 0); assert.equal(N.scopeOf(l, l.notebooks[0], { all: true }).concepts.length, 2);
  N.removeNotebook(l, l.notebooks[0].id); assert.deepEqual(l.concepts.map((c) => c.id), ['action-potential']);
});

test('the clock: longer text, higher pace and first lessons take longer', () => {
  const c = make().concepts[0]; const base = T.lessonMinutes(c, 1, P);
  assert.ok(base >= 8 && base <= 15, String(base));
  assert.ok(T.lessonMinutes({ ...c, passage: `${c.passage} ${c.passage}` }, 1, P) > base);
  assert.ok(T.lessonMinutes(c, 1, P, 1.6) > base); assert.ok(T.lessonMinutes({ ...c, firstDay: 1 }, 1, P) < base);
  assert.ok(T.lessonMinutes({ ...c, passage: 'x '.repeat(9000) }, 1, P) <= P.time.maxLesson);
});

test('the plan fits the time, never cuts a lesson in half, and says what is left', () => {
  const l = make(); const s = { ...l };
  const small = T.makeAgenda(s, P, 100, { wanted: 5 }); assert.equal(small.parts.length, 1, 'always at least one lesson');
  const mid = T.makeAgenda(s, P, 100, { wanted: 25 }); assert.deepEqual(mid.parts.map((p) => p.level), [1, 2]); assert.ok(mid.minutes <= 29); assert.ok(mid.later > 0 && mid.sittings >= 1);
  const big = T.makeAgenda(s, P, 100, { wanted: 120 }); assert.equal(big.parts.length, 6); assert.equal(big.later, 0); assert.ok(big.breaks >= 1);
  assert.equal(new Set(T.makeAgenda(s, P, 100, { wanted: 90, only: 'raas' }).parts.map((p) => p.conceptId)).size, 1);
  assert.equal(T.makeAgenda({ ...s, concepts: [] }, P, 100).parts.length, 0);
});

test('a session follows its plan, keeps time for each part, and then ends', () => {
  const l = make(); const agenda = T.makeAgenda(l, P, 100, { wanted: 25 });
  const s = C.startSession(l, P, { now: 1, today: 100, agenda }); const seen = [];
  for (let i = 0; i < 40; i++) {
    const step = C.nextStep(s, l, P, 100); seen.push(step.type); if (step.type === 'end') break;
    if (i === 0) { assert.equal(C.partLeft(s), agenda.parts[0].minutes * 60000); C.addTime(s, 60000); assert.equal(C.partLeft(s), (agenda.parts[0].minutes - 1) * 60000); }
    C.completeStep(s, l, h, step, { right: 5, total: 5 }, 100);
  }
  assert.equal(seen.filter((x) => x === 'quiz').length, 2); assert.equal(seen.at(-1), 'end'); assert.equal(l.concepts[0].level, 3);
});

test('pace moves toward how long lessons really take, and ignores clicking through', () => {
  const l = { pace: 1 }; for (let i = 0; i < 6; i++) T.learnPace(l, 15, 10, P); assert.ok(l.pace > 1.4 && l.pace <= 2);
  const q = { pace: 1 }; T.learnPace(q, 1, 10, P); assert.equal(q.pace, 1); for (let i = 0; i < 30; i++) T.learnPace(q, 5, 10, P); assert.equal(q.pace, P.time.minPace);
});

test('reading times from a sentence', () => {
  for (const [t, m] of [['I have 40 minutes', 40], ['half an hour', 30], ['1.5 hours', 90], ['1 hour 20 minutes', 80], ['an hour and a half', 90], ['about an hour', 60], ['25-min session', 25], ['3 sodium ions', null], ['0 minutes', null], ['900 minutes', 180]]) assert.equal(T.readMinutes(t), m, t);
});

test('what the student means', () => {
  const kind = (t, e) => { const { kind: k, ...r } = readIntent(t, { empty: e }); return [k, r.topic ?? r.tool ?? r.name ?? r.minutes ?? null]; };
  for (const [t, want] of [
    ['Teach me the Krebs cycle', ['learn', 'the Krebs cycle']], ['I want to learn about photosynthesis in 30 minutes', ['learn', 'photosynthesis']], ['can you help me study renal physiology?', ['learn', 'renal physiology']],
    ['help me understand action potentials', ['learn', 'action potentials']], ['teach me my notes', ['start', null]], ["let's start", ['start', null]], ['I have 20 minutes', ['time', 20]],
    ['make flashcards', ['tool', 'flashcards']], ['give me a mind map of the kidney', ['tool', 'mind_map']], ['I need a break', ['command', 'break']], ['quiz me', ['command', 'quiz']], ['Give me a hint', ['command', 'hint']],
    ['What does aldosterone do?', ['ask', null]], ['how long does an action potential last, 2 minutes?', ['ask', null]], ['What is the refractory period and why does it matter for conduction?', ['ask', null]],
  ]) assert.deepEqual(kind(t, false), want, t);
  assert.equal(readIntent('I want to learn about photosynthesis in 30 minutes').minutes, 30);
  assert.deepEqual(kind('nuclear fission', true), ['learn', 'nuclear fission']); assert.deepEqual(kind('What is osmosis?', true), ['learn', 'osmosis']);
});

test('the built-in MCP server lists its widgets, checks arguments, and answers errors properly', async () => {
  const c = await connect(localTransport(createWidgetServer(h.tools)));
  for (const n of ['flashcards', 'quiz', 'mind_map', 'match_pairs', 'study_guide', 'order_steps', 'compare_table', 'worked_example']) assert.ok(c.tools.some((t) => t.name === n && t.inputSchema.type === 'object' && t.description), n);
  const args = { cards: [1, 2, 3].map((n) => ({ front: `Question ${n}?`, back: 'yes' })) };
  assert.deepEqual((await c.call('flashcards', args)).structuredContent, args);
  await assert.rejects(c.call('flashcards', { cards: [] }), /Not usable/); await assert.rejects(c.call('nope', {}), /Unknown tool/); await assert.rejects(c.request('x/y'), /Unknown method/);
});

test('every Studio widget can be made from the starter pack with no model, and passes its own check', async () => {
  const c = await connect(localTransport(createWidgetServer(h.tools))); const content = new Content({ harness: h, rng: seededRandom('w') }); const { concepts } = make();
  for (const tool of ['flashcards', 'quiz', 'mind_map', 'study_guide', 'match_pairs', 'worked_example', 'order_steps', 'compare_table']) for (const set of [concepts, [concepts[2]]]) {
    const w = await content.widget(tool, set, 'All'); assert.ok(w, tool); await c.call(tool, w.args);
  }
});

test('uploaded text with no model still gives flashcards, a map, a guide and a quiz', async () => {
  const content = new Content({ harness: h, rng: seededRandom('u') }); const c = L.createConcept({ id: 'x', title: 'Kidney', passage: starter.concepts[1].passage, origin: 'upload', order: 0 });
  for (const tool of ['flashcards', 'mind_map', 'study_guide', 'quiz']) { const w = await content.widget(tool, [c], 'Kidney'); assert.deepEqual(schemaErrors(h.tools[tool].schema, w.args), [], tool); }
  assert.equal(await content.widget('worked_example', [c], 'Kidney'), null);
});

test('made-up flashcards are thrown out', async () => {
  const llm = { complete: async () => JSON.stringify({ cards: Array.from({ length: 6 }, (_, i) => ({ front: `What color is planet ${i}?`, back: 'Bright turquoise with golden stripes' })) }) };
  const c = L.createConcept({ id: 'x', title: 'Kidney', passage: starter.concepts[1].passage, origin: 'upload', order: 0 });
  const w = await new Content({ harness: h, llm, rng: seededRandom('f') }).widget('flashcards', [c], 'Kidney');
  assert.ok(!JSON.stringify(w.args).includes('turquoise'));
});

test('an outside MCP server: session, streamed replies, pages of tools, and its web view', async () => {
  const seen = [];
  const fetcher = async (url, o) => {
    const m = JSON.parse(o.body); seen.push([m.method, o.headers['Mcp-Session-Id'], o.headers['MCP-Protocol-Version'], o.credentials]);
    const result = { initialize: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'other' } }, 'tools/list': m.params?.cursor ? { tools: [{ name: 'two', inputSchema: {} }] } : { tools: [{ name: 'one', inputSchema: {}, _meta: { ui: { resourceUri: 'ui://x/y' } } }], nextCursor: 'n' },
      'tools/call': { content: [{ type: 'text', text: 'hi' }] }, 'resources/read': { contents: [{ uri: 'ui://x/y', mimeType: UI_MIME, text: '<p>view</p>' }] } }[m.method];
    if (m.id === undefined) return new Response(null, { status: 202 });
    const body = JSON.stringify({ jsonrpc: '2.0', id: m.id, result });
    return m.method === 'tools/call' ? new Response(`: ping\n\nevent: message\ndata: {"jsonrpc":"2.0","method":"notifications/x"}\n\ndata: ${body}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } })
      : new Response(body, { headers: { 'Content-Type': 'application/json', 'Mcp-Session-Id': 's1' } });
  };
  const c = await connect(httpTransport('https://x.example/mcp', { fetcher }));
  assert.deepEqual(c.tools.map((t) => t.name), ['one', 'two']); assert.equal((await c.call('one', {})).content[0].text, 'hi');
  assert.equal((await c.view(c.tools[0])).html, '<p>view</p>'); assert.equal(await c.view(c.tools[1]), null);
  assert.deepEqual(seen[1], ['notifications/initialized', 's1', '2025-06-18', 'omit']);
  assert.throws(() => httpTransport('http://x.example/mcp'), /https/);
});

test('an outside widget is sealed: only addresses it declared, and no way to break out of the rule', () => {
  const page = sealed('<!doctype html><script>1</script>', { resourceDomains: ['https://cdn.example.com', "https://a.com'; script-src *", 'http://plain.com', '*'], connectDomains: [] });
  assert.ok(page.indexOf('Content-Security-Policy') < page.indexOf('<script>')); assert.match(page, /https:\/\/cdn\.example\.com/); assert.ok(!page.includes('a.com')); assert.ok(!page.includes('plain.com')); assert.match(page, /connect-src 'none'/);
});

test('pictures become sections that remember their picture', () => {
  const long = (w) => `# ${w}\n\n${`The ${w} moves blood through the body with every beat it makes. `.repeat(9)}`;
  const s = sectionizePages([{ text: long('Heart'), picture: 'p0' }, { text: 'A short caption.', picture: 'p1' }, { text: long('Artery'), picture: 'p2' }], { title: 'Photos', size: P.model.sectionWords });
  assert.deepEqual(s.map((x) => [x.title, x.pictureIndex]), [['Heart', 0], ['Artery', 2]]); assert.match(s[0].passage, /short caption/);
  const l = L.createLearner(P, 1); L.addSource(l, { id: 's', title: 'x' }, s); assert.equal(l.concepts[1].pictureIndex, 2);
});

test('pictures are saved apart from the record and come back', async () => {
  const { split, join, checkImport } = await import('../app/core/store.js');
  const l = L.createLearner(P, 1); L.addSource(l, { id: 's', title: 'x', pictures: ['data:image/jpeg;base64,AA'] }, []);
  const { record, pics } = split(l); assert.equal(record.sources[0].pictures, undefined); assert.equal(l.sources[0].pictures.length, 1);
  assert.deepEqual(join(record, pics).sources[0].pictures, l.sources[0].pictures);
  l.sources[0].pictures = ['https://evil.example/x.jpg']; assert.throws(() => checkImport(l), /picture/);
});

test('sentences with unreadable parts are left out', async () => {
  const { withoutUnclear } = await import('../app/ui/pictures.js');
  assert.equal(withoutUnclear('# Dose\n\nGive 2.5 mg daily. Then raise it to [unclear] mg. Check potassium.'), '# Dose\n\nGive 2.5 mg daily. Check potassium.');
  assert.equal(withoutUnclear('Raise by 2.5 mg to [unclear] mg.\nNext line.'), 'Next line.');
});
