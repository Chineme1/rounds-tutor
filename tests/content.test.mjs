// Tests what happens to the model's work: good work is kept, bad work is not.
// The "models" here are scripts that play a careful, a lying and a broken model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readHarness } from '../scripts/lib.mjs';
import { Content, markScore } from '../app/core/content.js';
import { createConcept } from '../app/core/learner.js';
import { containsAnswer } from '../app/core/grounding.js';
import { seededRandom } from '../app/core/text.js';

const h = await readHarness();
const src = h.packs[0].concepts[1];
const upload = () => createConcept({ id: 'u1', title: 'Kidney hormones', passage: src.passage, origin: 'upload', order: 0 });
const authored = () => createConcept({ ...structuredClone(src), origin: 'pack', order: 0 });
const bank = src.questions.filter((q) => !q.points);

/** Answers each task from the authored pack, unless `twist` changes the reply. */
function model(twist = {}) {
  let i = 0; const calls = [];
  const kind = (u) => (/without|QUESTION:/.test(u) && /^A\. /m.test(u) ? 'check' : /Write ONE multiple/.test(u) ? 'write' : /list what a student/.test(u) ? 'map' :
    /want to know it/.test(u) ? 'why' : /^Explain "/.test(u) ? 'explain' : /Write ONE hard/.test(u) ? 'open' : /KEY POINTS/.test(u) ? 'grade' : /Give ONE hint/.test(u) ? 'hint' : 'tool');
  const good = {
    map: () => ({ type: src.type, points: src.points }),
    why: () => ({ importance: 'It is the main system that raises blood pressure.', application: 'ACE inhibitors lower blood pressure by acting on it.', tidbit: 'Renin is an enzyme, not a hormone receptor.', tidbit_quote: 'Renin is an enzyme.' }),
    explain: () => ({ paragraphs: ['Juxtaglomerular cells release renin when pressure in the afferent arteriole is low.', 'Renin cuts angiotensinogen into angiotensin I, and ACE converts it into angiotensin II.'], remember: 'Aldosterone makes the kidney reabsorb sodium.' }),
    write: () => { const q = bank[i++ % bank.length]; return { question: q.q, correct: q.correct, wrong1: q.wrong[0], wrong2: q.wrong[1], wrong3: q.wrong[2], quote: q.evidence, why: q.why }; },
    check: (u) => { const q = bank.find((x) => u.includes(x.q)); return { choice: u.match(new RegExp(`^([A-D])\\. ${q.correct.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'))[1] }; },
    open: () => ({ question: `What would happen if part ${i++} of the chain failed?`, points: src.points.slice(0, 2) }),
    grade: (u) => ({ ...Object.fromEntries([...u.matchAll(/^p(\d)\./gm)].map((m, k) => [`p${m[1]}`, k ? 'no' : 'yes'])), feedback: 'You named renin. What does it act on?' }),
    tool: () => src.activities.order_steps,
    hint: () => 'Think about which gland sits on top of the kidney.',
  };
  return { calls, async complete(r) {
    const k = kind(r.user); calls.push({ k, ...r });
    const out = (twist[k] || good[k])(r.user, good[k]);
    return typeof out === 'string' ? out : JSON.stringify(out);
  } };
}
const make = (llm) => new Content({ harness: h, llm, rng: seededRandom('t') });

test('a careful model: questions are kept, checked twice and marked as the model’s', async () => {
  const llm = model(); const t = make(llm); const c = upload();
  const quiz = await t.quiz(c, 1);
  assert.equal(quiz.length, 5);
  assert.ok(quiz.every((q) => q.origin === 'model'));
  assert.equal(llm.calls.filter((x) => x.k === 'check').length, llm.calls.filter((x) => x.k === 'write').length);
});

test('a model whose second answer disagrees: no question survives, the text fills in', async () => {
  const t = make(model({ check: () => ({ choice: 'X' }) }));
  const quiz = await t.quiz(upload(), 1);
  assert.equal(quiz.length, 5); assert.ok(quiz.every((q) => q.kind === 'cloze'));
});

test('a model that invents facts: rejected', async () => {
  const t = make(model({ write: () => ({ question: 'Which organ stores renin for later use?', correct: 'The spleen', wrong1: 'The heart', wrong2: 'The skin', wrong3: 'The brain', quote: 'The spleen stores 80% of all renin.', why: 'The spleen stores it.' }) }));
  const quiz = await t.quiz(upload(), 1);
  assert.ok(quiz.every((q) => q.kind === 'cloze'));
  assert.ok(t.stats.reasons['the quote is not in the passage'] > 0);
});

test('a broken model: every screen still gets something to show', async () => {
  for (const bad of ['', 'Sure! Here is your JSON:', '{"question": "What', '[]', '{}']) {
    const all = Object.fromEntries(['map', 'why', 'explain', 'write', 'check', 'open', 'grade', 'tool'].map((k) => [k, () => bad]));
    const t = make(model(all)); const c = upload();
    await t.map(c); assert.ok(c.points.length >= 3 && c.type);
    assert.ok((await t.why(c)).points.length); assert.equal((await t.explain(c, 1)).origin, 'text');
    for (const l of [1, 2, 3, 4]) assert.ok((await t.quiz(c, l)).length > 0);
    assert.equal(await t.activity(c, 'order_steps'), null);
    assert.equal((await t.grade({ q: 'x', points: c.points }, 'renin is released by the kidney')).by, 'words');
  }
});

test('a model that stops answering does not block the student', async () => {
  const t = make({ complete: async () => { throw new Error('gone'); } });
  assert.equal((await t.quiz(upload(), 1)).length, 5);
  assert.equal((await t.hint(upload(), bank[0])).origin, 'text');
});

test('a tidbit without proof is dropped, the rest is kept', async () => {
  const t = make(model({ why: (u, good) => ({ ...good(), tidbit: 'Renin was first found in whales.', tidbit_quote: 'found first in the kidneys of whales' }) }));
  const w = await t.why(upload());
  assert.equal(w.tidbit, null); assert.ok(w.importance);
});

test('an explanation with an invented number is sent back, then used once fixed', async () => {
  let n = 0;
  const llm = model({ explain: (u, good) => (n++ ? good() : { ...good(), paragraphs: ['Renin rises by 340 percent when pressure in the afferent arteriole is low.'] }) });
  const x = await make(llm).explain(upload(), 1);
  assert.equal(x.origin, 'model'); assert.equal(n, 2);
  assert.match(llm.calls.at(-1).user, /rejected because it uses a number/);
});

test('steps that are not in the passage are rejected', async () => {
  const t = make(model({ tool: () => ({ steps: ['The lungs collapse quickly.', 'The patient turns bright green.', 'Doctors order a new scanner.', 'Everyone recovers by Tuesday.'] }) }));
  assert.equal(await t.activity(upload(), 'order_steps'), null);
});

test('a hint that gives the answer away is replaced', async () => {
  const q = { ...bank[3], kind: 'mc' };
  const t = make(model({ hint: () => 'The answer is aldosterone, which saves sodium.' }));
  const x = await t.hint(upload(), q);
  assert.equal(x.origin, 'text'); assert.ok(!containsAnswer(x.text, q.correct));
  assert.equal((await make(model()).hint(upload(), q)).origin, 'model');
});

test('grading: marks come back per point, short answers are not sent to the model', async () => {
  const llm = model(); const t = make(llm);
  const g = await t.grade({ q: 'Explain it', points: src.points }, 'The kidney releases renin when flow is low.');
  assert.deepEqual(g.marks, ['yes', 'no', 'no', 'no']); assert.equal(markScore(g.marks), 0.25);
  assert.equal((await t.grade({ q: 'Explain it', points: src.points }, 'renin')).by, 'rule');
  assert.equal(llm.calls.length, 1);
});

test('the starter pack works in full with no model', async () => {
  const t = make(null); const c = authored();
  for (const l of [1, 2, 3, 4]) {
    const quiz = await t.quiz(c, l);
    assert.equal(quiz.length, h.policy.levels[l].questions, `level ${l}`);
    assert.ok(quiz.every((q) => q.kind !== 'cloze'));
  }
  assert.equal((await t.explain(c, 3)).origin, 'pack');
});

test('uploaded text works at every level with no model', async () => {
  const t = make(null); const c = upload();
  await t.map(c);
  for (const l of [1, 2, 3, 4]) assert.ok((await t.quiz(c, l)).length > 0, `level ${l}`);
});

test('the same work is not requested twice at once', async () => {
  const llm = model(); const t = make(llm); const c = upload();
  await Promise.all([t.quiz(c, 1), t.quiz(c, 1), t.map(c)]);
  assert.equal(llm.calls.filter((x) => x.k === 'map').length, 1);
  assert.ok(llm.calls.filter((x) => x.k === 'write').length <= 6);
});

test('invented sentences are cut from an explanation and doubtful ones are marked', async () => {
  const t = make(model({ explain: () => ({ paragraphs: ['Juxtaglomerular cells release renin when pressure in the afferent arteriole is low. Martians invented purple magnetic spoons long ago.', 'Renin cuts angiotensinogen inside tiny secret liver chambers during deep sleep cycles.'], remember: 'Renin starts the system.' }) }));
  const x = await t.explain(upload(), 1);
  assert.ok(!x.paragraphs.join().includes('Martians'));
  assert.equal(x.flagged.length, 1); assert.match(x.flagged[0], /secret liver/);
});
