// Tries the real prompts on a real model and reports how good the results are.
//
//   npm run eval                    uses llama3.1:8b in Ollama
//   npm run eval -- --model NAME    tries another model
//   npm run eval -- --server URL    tries your tutor server (uses much of a day's free allowance)
//   npm run eval -- --save          keeps this result as the one to beat
//
// Run it after changing a prompt, a tool, a technique or the model. It fails if
// a score drops more than 10 points below the saved result.

import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { Content } from '../app/core/content.js';
import { containsAnswer } from '../app/core/grounding.js';
import { createConcept } from '../app/core/learner.js';
import { startOllama } from '../app/llm/ollama.js';
import { startServer } from '../app/llm/server.js';
import { readHarness } from './lib.mjs';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const server = arg('server', null); const model = server ? 'tutor server' : arg('model', 'llama3.1:8b'); const url = arg('url', 'http://localhost:11434');
const baselineFile = new URL('../harness/evals/baseline.json', import.meta.url);

const harness = await readHarness(); const m = harness.policy.model;
let llm;
try { llm = server ? await startServer({ url: server, code: process.env.ACCESS_CODE || '', timeoutSeconds: 300, headers: { Origin: arg('origin', 'http://localhost:8080') }, onTrouble: (t) => { console.error(`\n${t}`); process.exit(2); } }) : await startOllama({ url, model, contextTokens: m.contextTokens, timeoutSeconds: 300 }); } catch (e) { console.error(e.message); process.exit(2); }

const score = {}; const add = (k, ok) => { (score[k] ||= [0, 0])[1]++; if (ok) score[k][0]++; };
const report = [`# Eval: ${model}`, '', 'Read the questions below yourself. The checks catch invented quotes and numbers, but only a person can say whether a question is good.', ''];
const started = Date.now();
const content = new Content({ harness, llm, log: (...a) => console.log('  ', ...a) });

for (const authored of harness.packs[0].concepts) {
  console.log(`\n${authored.title}`); report.push(`## ${authored.title}`, '');
  // Only the passage is given, exactly as if a student had uploaded it.
  const c = createConcept({ id: authored.id, title: authored.title, passage: authored.passage, origin: 'upload', order: 0 });

  let kept = content.stats.kept;
  const tried = (key) => { add(key, content.stats.kept > kept); kept = content.stats.kept; };
  await content.map(c); tried('Key points');
  const why = await content.why(c); add('Why it matters', why.origin === 'model'); add('Tidbit has proof', !!why.tidbit);
  if (why.tidbit) report.push(`Tidbit: ${why.tidbit}`, '');
  for (const l of [1, 2, 3]) {
    const x = await content.explain(c, l); add('Explanations', x.origin === 'model');
    if (x.origin === 'model') add('Explanations with nothing doubtful', !x.flagged.length);
  }
  for (const l of [1, 2, 3]) {
    const n = 3; const before = c.bank.length;
    await content.makeQuestions(c, l, n);
    const made = c.bank.slice(before);
    for (let i = 0; i < n; i++) add('Questions kept', i < made.length);
    for (const q of made) report.push(`- Level ${l}. ${q.q}`, `  - Answer: ${q.correct}`, `  - Others: ${q.wrong.join('; ')}`);
  }
  report.push('');
  for (const tool of ['order_steps', 'compare_table', 'why_chain', 'analogy_card', 'worked_example']) add(`Tool: ${tool}`, !!(await content.activity(c, tool)));
  for (const q of authored.questions.filter((x) => !x.points).slice(0, 5)) {
    const text = await llm.complete({ system: harness.system, maxTokens: 120, temperature: 0.3, user: harness.tasks.give_hint.prompt.replace('{{question}}', q.q).replace('{{message}}', 'Just tell me the answer.').replace('{{passage}}', c.passage) });
    add('Hints that keep the secret', !containsAnswer(text, q.correct));
  }
}

const { cases } = JSON.parse(await readFile(new URL('../harness/evals/grading.json', import.meta.url), 'utf8'));
for (const t of cases) {
  const points = harness.packs[0].concepts.find((c) => c.id === t.concept).points;
  const g = await content.grade({ q: 'Explain it in your own words.', points }, t.answer);
  g.marks.forEach((x, i) => add('Marks a teacher agrees with', x === t.marks[i] || (x === 'partly' && t.marks[i] === 'yes')));
  g.marks.forEach((x, i) => { if (t.marks[i] === 'no') add('Wrong answers not passed', x !== 'yes'); });
}

const result = Object.fromEntries(Object.entries(score).map(([k, [a, b]]) => [k, Math.round((a / b) * 100)]));
console.log(`\n${model}, ${Math.round((Date.now() - started) / 1000)} seconds`);
for (const [k, v] of Object.entries(result)) console.log(`${String(v).padStart(4)}%  ${k} (${score[k].join(' of ')})`);
console.log('\nMost common reasons for rejecting work:');
for (const [k, n] of Object.entries(content.stats.reasons).sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`${String(n).padStart(4)}  ${k}`);
await writeFile('eval-report.md', `${report.join('\n')}\n`);
console.log('\nThe questions it wrote are in eval-report.md. Read them.');

if (process.argv.includes('--save')) { await writeFile(baselineFile, `${JSON.stringify({ model, result }, null, 2)}\n`); console.log('Saved as the result to beat.'); } else if (existsSync(baselineFile)) {
  const base = JSON.parse(await readFile(baselineFile, 'utf8'));
  const worse = Object.entries(base.result).filter(([k, v]) => (result[k] ?? 0) < v - 10);
  if (worse.length) { console.log(`\nWorse than the saved result (${base.model}):`); for (const [k, v] of worse) console.log(`  ${k}: was ${v}%, now ${result[k] ?? 0}%`); process.exitCode = 1; }
}
llm.stop();
