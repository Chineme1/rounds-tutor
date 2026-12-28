import test from 'node:test';
import assert from 'node:assert/strict';
import { readHarness } from '../scripts/lib.mjs';
import { seededRandom, splitSentences, wordCount } from '../app/core/text.js';
import { containsAnswer, findQuote, likelyFlip, questionProblems, strayNumbers } from '../app/core/grounding.js';
import { guessType, pdfItemsToText, sectionize } from '../app/core/ingest.js';
import { clozeQuestions, hintFrom } from '../app/core/fallback.js';
import { search } from '../app/core/retrieve.js';
import * as L from '../app/core/learner.js';
import * as S from '../app/core/selector.js';
import * as C from '../app/core/conductor.js';
import { Queue } from '../app/llm/queue.js';

const h = await readHarness();
const P = h.policy;
const starter = h.packs[0];
const NOON = Date.UTC(2026, 0, 5, 20);
const fresh = () => {
  const l = L.createLearner(P, NOON);
  L.addSource(l, { id: 'starter', title: 'Starter' }, starter.concepts.map((c) => ({ ...structuredClone(c), origin: 'pack' })));
  return l;
};
const passage = starter.concepts[1].passage;

test('sentences: abbreviations and minus signs do not split', () => {
  assert.equal(splitSentences('Give a drug, e.g. Lidocaine, now. It works. −70 mV is rest.').length, 3);
});

test('quotes: exact and slightly miscopied pass, invented ones fail', () => {
  assert.ok(findQuote('Water follows the sodium, so blood volume rises.', passage));
  assert.ok(findQuote('Juxtaglomerular cells in wall of the afferent arteriole release renin', passage));
  assert.equal(findQuote('Aldosterone directly constricts the coronary arteries of the heart', passage), null);
  assert.equal(findQuote('renin', passage), null);
});

test('numbers and reversed directions are caught', () => {
  assert.deepEqual(strayNumbers('It pumps 3 sodium and 7 potassium', '3 sodium out and 2 potassium in'), ['7']);
  assert.ok(likelyFlip('Angiotensin II constricts the afferent arteriole and keeps filtration going when blood flow is low', 'In the kidney it constricts the efferent arteriole which helps keep filtration going when blood flow is low.'));
  assert.ok(!likelyFlip('Water follows the sodium so blood volume rises', passage));
});

test('bad questions are rejected with a reason', () => {
  const good = { q: 'Which hormone makes principal cells reabsorb sodium?', correct: 'Aldosterone', wrong: ['Renin', 'Bradykinin', 'Insulin'], evidence: 'Aldosterone acts on principal cells in the late distal tubule', why: 'Aldosterone acts on principal cells.' };
  assert.deepEqual(questionProblems(good, passage, 1), []);
  assert.match(questionProblems({ ...good, wrong: ['Renin', 'renin', 'Insulin'] }, passage, 1).join(), /same/);
  assert.match(questionProblems({ ...good, correct: 'Cortisol' }, passage, 1).join(), /not supported/);
  assert.match(questionProblems({ ...good, q: 'What does aldosterone do?' }, passage, 1).join(), /gives the answer away/);
  assert.match(questionProblems({ ...good, evidence: 'Studies at Harvard have proven this beyond doubt' }, passage, 1).join(), /quote/);
});

test('hints that contain the answer are caught, and the built-in hint never does', () => {
  assert.ok(containsAnswer('Think about aldosterone and salt.', 'Aldosterone'));
  assert.ok(containsAnswer('The sodium channels there are inactivated.', 'The sodium channels are inactivated'));
  assert.ok(!containsAnswer('Which adrenal hormone saves salt?', 'Aldosterone'));
  for (const c of starter.concepts) for (const q of c.questions.filter((x) => !x.points)) {
    const hint = hintFrom({ ...q, kind: 'mc' });
    assert.ok(!containsAnswer(hint, q.correct), `${q.q} -> ${hint}`);
  }
});

test('material is split into sections of a teachable size', () => {
  const para = 'The heart is a muscular organ that pumps blood through the vessels of the body with every beat it makes. ';
  const text = `# The heart\n\n${para.repeat(12)}\n\n${para.repeat(12)}\n\n## Valves\n\n${para.repeat(5)}\n\nReferences\n\nSmith 2001. ${para.repeat(8)}`;
  const s = sectionize(text, { title: 'x', size: P.model.sectionWords });
  assert.ok(s.length >= 3);
  assert.ok(s.every((x) => wordCount(x.passage) <= P.model.sectionWords.max));
  assert.ok(!s.some((x) => /Smith 2001/.test(x.passage)));
  assert.equal(s.at(-1).title, 'Valves');
  assert.equal(new Set(s.map((x) => x.id)).size, s.length);
});

test('one giant paragraph with no punctuation is still split', () => {
  const s = sectionize('word '.repeat(3000), { title: 'x', size: P.model.sectionWords });
  assert.ok(s.length > 5 && s.every((x) => wordCount(x.passage) <= P.model.sectionWords.max));
});

test('a short pasted note stays one section with the given title', () => {
  const s = sectionize(passage, { title: 'RAAS', size: P.model.sectionWords });
  assert.equal(s.map((x) => x.passage).join(' ').split(/\s+/).length, wordCount(passage));
  assert.ok(s.length <= 2);
});

test('pdf text: larger type becomes a heading', () => {
  const t = pdfItemsToText([[
    { str: 'Kidney', x: 10, y: 700, width: 60, height: 18 }, { str: 'The kidney filters', x: 10, y: 670, width: 90, height: 10 },
    { str: 'blood.', x: 104, y: 670, width: 30, height: 10 }, { str: 'It makes urine.', x: 10, y: 658, width: 80, height: 10 },
  ]]);
  assert.match(t, /# Kidney/); assert.match(t, /The kidney filters blood\.\nIt makes urine\./);
});

test('type guess', () => {
  assert.equal(guessType(passage), 'process');
});

test('no-model questions: four different options, answer removed from the sentence', () => {
  for (const c of starter.concepts) {
    const qs = clozeQuestions(L.createConcept({ ...c, order: 0 }), 1, 4, { rng: seededRandom('a') });
    assert.ok(qs.length >= 3, `${c.title}: ${qs.length}`);
    for (const q of qs) {
      assert.equal(new Set([q.correct, ...q.wrong]).size, 4);
      assert.ok(q.q.includes('_____') && !q.q.toLowerCase().includes(` ${q.correct} `));
    }
  }
});

test('search finds the right concept', () => {
  const l = fresh();
  assert.equal(search('why does an ACE inhibitor cause a cough', l.concepts)[0].concept.id, 'raas');
  assert.equal(search('what does myelin do', l.concepts)[0].concept.id, 'action-potential');
  assert.deepEqual(search('zzzz qqqq', l.concepts), []);
});

test('levels: pass goes up, fail repeats, time gates hold', () => {
  const c = fresh().concepts[0];
  assert.equal(L.finishQuiz(c, 1, 0.6, P, 100).outcome, 'repeat');
  assert.equal(c.level, 1); assert.ok(c.needsReteach);
  assert.equal(L.finishQuiz(c, 1, 0.8, P, 100).outcome, 'up');
  assert.equal(c.level, 2); assert.equal(c.lessonDay, 100);
  L.finishQuiz(c, 2, 1, P, 100);
  assert.equal(c.level, 3); assert.equal(c.lessonDay, 101);
  L.finishQuiz(c, 3, 2 / 3, P, 101);
  assert.equal(c.level, 4); assert.equal(c.lessonDay, 103);
  assert.equal(L.finishQuiz(c, 4, 1, P, 103).outcome, 'hold');
  assert.ok(!c.mastered); assert.equal(c.lessonDay, 107);
  assert.equal(L.finishQuiz(c, 4, 1, P, 107).outcome, 'mastered');
});

test('reviews spread out when remembered and come back when missed', () => {
  const c = fresh().concepts[0];
  L.finishQuiz(c, 1, 1, P, 100);
  assert.equal(c.dueDay, 101);
  L.finishReview(c, 1, P, 101); assert.equal(c.dueDay, 104);
  L.finishReview(c, 1, P, 104); assert.equal(c.dueDay, 111);
  L.finishReview(c, 0, P, 111); assert.equal(c.dueDay, 112); assert.ok(!c.needsReteach);
  L.finishReview(c, 0, P, 112); assert.ok(c.needsReteach);
});

test('a missed question comes first until it is right on two later days', () => {
  const c = fresh().concepts[0];
  const q = c.bank.find((x) => x.level === 1);
  for (const x of c.bank) L.recordAnswer(c, x, x.id !== q.id, 100);
  assert.equal(L.pickQuestions(c, 1, 5)[0].id, q.id);
  assert.equal(L.pickReviewQuestion(c).id, q.id);
  L.recordAnswer(c, q, true, 100); assert.ok(c.misses[q.id].open, 'same day does not count');
  L.recordAnswer(c, q, true, 101); assert.ok(c.misses[q.id].open);
  L.recordAnswer(c, q, true, 104); assert.ok(!c.misses[q.id].open);
});

test('a reported question disappears', () => {
  const c = fresh().concepts[0]; const q = c.bank[0];
  L.recordAnswer(c, q, false, 1); L.retireQuestion(c, q.id);
  assert.equal(L.openMisses(c).length, 0);
  assert.ok(!L.pickQuestions(c, q.level, 99).some((x) => x.id === q.id));
});

test('technique choice settles on what works for the student', () => {
  const l = fresh(); const rng = seededRandom('bandit');
  const truth = { analogy: 0.3, step_builder: 0.4, contrast: 0.4, worked_case: 0.5, why_questions: 0.9, teach_back: 0.4 };
  const uses = {};
  for (let i = 0; i < 400; i++) {
    const c = { type: 'process', needsReteach: false };
    const id = S.rankTechniques({ techniques: h.techniques, learner: l, concept: c, level: 2, policy: P, rng })[0];
    if (i >= 200) uses[id] = (uses[id] || 0) + 1;
    S.recordLesson(l, h.techniques[id], c, i);
    assert.ok(!S.creditTechnique(l, h.techniques, c, 1, i), 'no credit on the same day');
    assert.ok(S.creditTechnique(l, h.techniques, c, rng() < truth[id] ? 1 : 0, i + 1));
    assert.ok(!S.creditTechnique(l, h.techniques, c, 1, i + 1), 'credit only once');
  }
  assert.equal(Object.entries(uses).sort((a, b) => b[1] - a[1])[0][0], 'why_questions');
  assert.ok(uses.why_questions > 90 && Object.keys(uses).length > 2, JSON.stringify(uses));
});

test('after a failed lesson the tutor changes technique', () => {
  const l = fresh(); const rng = seededRandom('x');
  for (let i = 0; i < 60; i++) {
    const c = { type: 'process', needsReteach: true, lastLesson: { technique: 'analogy', day: 1 } };
    assert.notEqual(S.rankTechniques({ techniques: h.techniques, learner: l, concept: c, level: 1, policy: P, rng })[0], 'analogy');
  }
});

function drive(l, today, answer, mins = 2, opts = {}) {
  const s = C.startSession(l, P, { now: NOON, today, ...opts });
  const seen = [];
  for (let i = 0; i < 200; i++) {
    const step = C.nextStep(s, l, P, today);
    seen.push(step.type === 'break' ? `break:${step.reason}` : step.type);
    if (step.type === 'end') return { s, seen, step };
    if (step.type === 'break') { C.completeStep(s, l, h, step, { taken: true }, today); continue; }
    C.addTime(s, mins * 60000);
    const total = step.type === 'quiz' ? P.levels[step.level].questions : 1;
    const right = Array.from({ length: total }, () => answer()).filter(Boolean).length;
    if (['quiz', 'review'].includes(step.type)) for (let k = 0; k < total; k++) C.recordTry(s, k < right);
    C.completeStep(s, l, h, step, { right, total }, today);
  }
  assert.fail(`session never ended: ${seen.join(' ')}`);
}

test('a first session: why, guess, explain, practice, quiz, wrap, then level 2', () => {
  const l = fresh();
  const { seen, step } = drive(l, 100, () => true);
  assert.deepEqual(seen.slice(0, 6), ['why', 'guess', 'explain', 'practice', 'quiz', 'wrap']);
  assert.deepEqual(seen.slice(6, 10), ['explain', 'practice', 'quiz', 'wrap']);
  assert.equal(l.concepts[0].level, 3); assert.equal(step.reason, 'goal');
});

test('a student who misses everything gets breaks, a limit of two tries, and an end', () => {
  const l = fresh();
  const { seen, s } = drive(l, 100, () => false, 3, { goalMinutes: 500 });
  assert.ok(seen.includes('break:struggling'));
  assert.ok(Object.values(s.attempts).every((n) => n <= 2));
  assert.ok(l.concepts.every((c) => c.level === 1));
});

test('six weeks of daily study reaches mastery and keeps reviewing', () => {
  const l = fresh(); const rng = seededRandom('weeks');
  let reviews = 0;
  for (let d = 0; d < 42; d++) reviews += drive(l, 100 + d, () => rng() < 0.92).seen.filter((x) => x === 'review').length;
  assert.ok(l.concepts.every((c) => c.mastered), l.concepts.map((c) => c.level).join());
  assert.ok(reviews >= 9 && reviews < 60, `${reviews}`);
});

test('a session with nothing to study ends at once', () => {
  const l = L.createLearner(P, NOON);
  assert.equal(C.nextStep(C.startSession(l, P, { now: NOON, today: 1 }), l, P, 1).reason, 'nothing-left');
});

test('declining a break puts off the next offer', () => {
  const l = fresh(); const s = C.startSession(l, P, { now: NOON, today: 1 });
  C.nextStep(s, l, P, 1); C.addTime(s, 26 * 60000);
  const b = C.nextStep(s, l, P, 1); assert.equal(b.type, 'break');
  C.completeStep(s, l, h, b, { taken: false }, 1);
  assert.notEqual(C.nextStep(s, l, P, 1).type, 'break');
  C.addTime(s, 11 * 60000); assert.equal(C.nextStep(s, l, P, 1).type, 'break');
});

test('typed commands', () => {
  for (const [t, want] of [['I need a break', 'break'], ['quiz me', 'quiz'], ["I don't get this", 'simpler'], ['this is too easy', 'harder'], ['stop', 'stop'],
    ['show me a video', 'video'], ['why does the heart stop beating in cardiac arrest?', null], ['what breaks down bradykinin', null]]) {
    assert.equal(C.readCommand(t), want, t);
  }
});

test('the queue puts waiting students ahead of background work', async () => {
  const q = new Queue(); const order = [];
  const job = (n) => async () => { await new Promise((r) => setTimeout(r, 2)); order.push(n); };
  await Promise.all([q.add(job('a')), q.add(job('b')), q.add(job('urgent'), 5)]);
  assert.deepEqual(order, ['a', 'urgent', 'b']);
});

test('older records move to the server once, and a model in use is left alone', () => {
  const old = (engine) => ({ prefs: { engine, browserModel: '3b', ollamaModel: 'llama3.2:3b' } });
  const a = old('none'); L.updateModelDefaults(a);
  assert.equal(a.prefs.engine, 'server'); assert.equal(a.prefs.browserModel, '8b');
  a.prefs.engine = 'none'; L.updateModelDefaults(a); assert.equal(a.prefs.engine, 'none', 'turning it off is respected');
  const b = old('ollama'); L.updateModelDefaults(b); assert.equal(b.prefs.engine, 'ollama'); assert.equal(b.prefs.ollamaModel, 'llama3.2:3b');
});
