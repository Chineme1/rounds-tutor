// Checks the harness folder itself. This is what fails when an edit to a
// prompt, tool, technique or pack leaves something out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readHarness } from '../scripts/lib.mjs';
import { schemaErrors } from '../app/core/schema.js';
import { findQuote, questionProblems } from '../app/core/grounding.js';
import { hash, wordCount } from '../app/core/text.js';

const h = await readHarness();
const TYPES = ['process', 'comparison', 'structure', 'quantity', 'idea'];

test('every task has a prompt, and a schema unless it writes plain text', () => {
  const plain = ['answer_student', 'give_hint', 'grade_explanation', 'read_image'];
  for (const t of Object.values(h.tasks)) {
    assert.ok(t.prompt.length > 40, `${t.id} has no Prompt section`);
    if (!plain.includes(t.id)) assert.ok(t.schema, `${t.id} has no Schema section`);
  }
});

test('the system prompt stays short enough for a small model', () => {
  assert.ok(wordCount(h.system) < 200, `system prompt is ${wordCount(h.system)} words`);
});

test('the longest section plus the longest prompt fits in the model context', () => {
  // About 1.6 tokens per word for dense medical text. Pictures are read by another model, so that task is left out.
  const tasks = Object.values(h.tasks).filter((x) => x.id !== 'read_image');
  const words = Math.max(...[...tasks, ...Object.values(h.tools)].map((t) => wordCount(t.prompt)));
  const reply = Math.max(...[...tasks, ...Object.values(h.tools)].map((t) => t.maxTokens));
  const total = (wordCount(h.system) + words + h.policy.model.sectionWords.max + 150) * 1.6 + reply;
  assert.ok(total < h.policy.model.contextTokens * 0.75, `worst case is about ${Math.round(total)} tokens`);
});

test('every technique is complete and points at a real tool', () => {
  for (const t of Object.values(h.techniques)) {
    for (const k of ['id', 'name', 'role', 'evidence', 'source', 'what']) assert.ok(t[k], `${t.id} is missing ${k}`);
    if (t.role !== 'rotating') continue;
    assert.ok(h.tools[t.tool], `${t.id} uses the tool "${t.tool}", which is not in manifest.json`);
    assert.ok(t.levels.length && t.levels.every((l) => l >= 1 && l <= 4), `${t.id} has a bad levels line`);
    assert.ok(t.types.length && t.types.every((x) => TYPES.includes(x)), `${t.id} has a bad types line`);
    assert.ok(t.prior.a > 0 && t.prior.b > 0, `${t.id} has a bad prior`);
  }
});

test('at least two techniques fit every level and type', () => {
  for (const type of TYPES) for (const level of [1, 2, 3, 4]) {
    const n = Object.values(h.techniques).filter((t) => t.role === 'rotating' && t.levels.includes(level) && t.types.includes(type)).length;
    assert.ok(n >= 2, `only ${n} technique(s) for ${type} at level ${level}`);
  }
});

for (const pack of h.packs) for (const c of pack.concepts) {
  test(`${pack.id}: "${c.title}" is complete and its answers are in its passage`, () => {
    assert.ok(TYPES.includes(c.type));
    assert.ok(wordCount(c.passage) <= h.policy.model.sectionWords.max, `passage is ${wordCount(c.passage)} words`);
    for (const l of [1, 2, 3, 4]) assert.ok(c.explain[l]?.paragraphs.length && c.explain[l].remember, `no explanation for level ${l}`);
    for (const [tool, data] of Object.entries(c.activities)) assert.deepEqual(schemaErrors(h.tools[tool].schema, data), [], tool);
    const ids = c.questions.map((q) => hash(q.q));
    assert.equal(new Set(ids).size, ids.length, 'two questions are the same');
    for (const l of [1, 2, 3, 4]) {
      const need = h.policy.levels[l].questions - (l === 2 ? 1 : 0);
      assert.ok(c.questions.filter((q) => q.level === l).length >= need, `level ${l} needs ${need} questions`);
    }
    for (const q of c.questions) {
      if (q.points) { assert.ok(q.points.length >= 2, q.q); continue; }
      assert.equal(q.wrong.length, 3, q.q);
      assert.ok(findQuote(q.evidence, c.passage), `evidence not found in the passage: ${q.q}`);
      // Authored questions may reword the passage, so only the format rules apply.
      const format = questionProblems({ ...q, why: '' }, c.passage, 3);
      assert.deepEqual(format, [], q.q);
    }
  });
}
