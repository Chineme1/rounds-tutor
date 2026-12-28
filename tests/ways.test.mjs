import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { askedWay, creditWay, pickWay } from '../app/core/ways.js';
import { readIntent } from '../app/core/intent.js';
import { wordCount } from '../app/core/text.js';
import { Content } from '../app/core/content.js';
import { readHarness } from '../scripts/lib.mjs';

const h = await readHarness();

test('every way to explain is complete, listed and short', async () => {
  const files = (await readdir(new URL('../harness/teaching/ways/', import.meta.url))).filter((f) => f !== 'README.md').map((f) => f.replace('.md', '')).sort();
  assert.deepEqual(files, [...h.manifest.ways].sort());
  for (const w of Object.values(h.ways)) {
    for (const k of ['id', 'name', 'how', 'example', 'watch', 'source']) assert.ok(w[k], `${w.id} is missing ${k}`);
    assert.ok(w.asks.length && w.types.length); assert.ok(wordCount(w.guide) < 260, `${w.id} is ${wordCount(w.guide)} words`);
  }
  for (const type of ['process', 'comparison', 'structure', 'quantity', 'idea']) assert.ok(Object.values(h.ways).filter((w) => w.types.includes(type)).length >= 4, type);
});

test('a prompt with its guide, notes and other pages fits in the model context', () => {
  const guide = Math.max(...Object.values(h.ways).map((w) => wordCount(w.guide)));
  const total = (wordCount(h.system) + wordCount(h.tasks.explain_analogy.prompt) + guide + 200 + 3 * 120 + 110 + 40) * 1.6 + h.tasks.explain_analogy.maxTokens;
  assert.ok(total < h.policy.model.contextTokens * 0.75, `about ${Math.round(total)} of ${h.policy.model.contextTokens}`);
});

test('a way asked for by name is used', () => {
  for (const [t, id] of [['explain it with an analogy', 'analogy'], ['can you explain this using a real example', 'example'], ['explain renin step by step', 'chain'], ['explain it in simple words', 'simple'], ['give me an analogy', 'analogy']]) { assert.equal(readIntent(t).kind, 'research', t); assert.equal(askedWay(h.ways, t), id, t); }
  assert.equal(readIntent('make an analogy card').kind, 'tool'); assert.equal(readIntent('what is an example of an enzyme?').kind, 'ask');
});

test('the tutor changes its approach, and leans toward what works', () => {
  const l = {}; const used = [];
  for (let i = 0; i < 4; i++) used.push(pickWay(h.ways, l, { type: 'process', used }));
  assert.equal(used[0], 'analogy'); assert.equal(new Set(used).size, 4); assert.ok(!used.includes('simple'));
  for (let i = 0; i < 4; i++) { creditWay(l, 'chain', 1); creditWay(l, 'analogy', 0); }
  assert.equal(pickWay(h.ways, l, { type: 'process' }), 'chain');
});

test('an analogy is guided, checked and kept apart from the facts', async () => {
  const seen = []; const replies = [];
  const c = new Content({ harness: h, llm: { complete: async (x) => { seen.push(x.user); return JSON.stringify(replies.shift()); } } });
  const concept = { title: 'Renin', passage: 'The kidney releases renin when blood pressure falls. Renin starts a chain that narrows the arteries.' };
  const good = { found: 'yes', analogy: 'A thermostat notices that a room has grown cold and switches on the heater until it is warm.', pairs: [{ real: 'kidney', like: 'thermostat' }, { real: 'renin', like: 'the signal to the heater' }], breaks: 'A thermostat only switches on and off, while the body adjusts little by little.', paragraphs: ['The kidney releases renin when blood pressure falls.'], remember: 'Renin starts a chain that narrows the arteries.' };
  replies.push({ ...good, pairs: [{ real: 'unicorn', like: 'a' + 'bc' }, { real: 'dragon', like: 'xyz' }] }, { ...good, analogy: 'Voltage is like water pressure in a pipe. The pump is the battery, the water is the charge.' }, good);
  h.policy.model.retries = 2;
  const r = await c.explainNew({ concept, way: 'analogy' });
  assert.equal(seen.length, 3); assert.match(seen[0], /Match the parts one by one/); assert.match(seen[2], /reuses the example/);
  assert.equal(r.analogy.pairs.length, 2); assert.ok(r.analogy.breaks); assert.doesNotMatch(r.paragraphs.join(' '), /thermostat/);
});
