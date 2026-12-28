import test from 'node:test';
import assert from 'node:assert/strict';
import { bestPart, research, SITES } from '../app/core/research.js';
import { readIntent } from '../app/core/intent.js';
import { contentWords } from '../app/core/text.js';
import { Content } from '../app/core/content.js';
import { notCovered } from '../app/ui/chat.js';
import { readHarness } from '../scripts/lib.mjs';

const PAGE = 'The kidneys are two organs in the back of the body. They clean the blood all day.\n\n== Hormones ==\nRenin is made by the kidney when blood pressure is low. Renin starts a chain that makes angiotensin, which narrows the blood vessels.\n\n== References ==\nRenin angiotensin pressure renin.';
const site = (pages) => async (url) => {
  const u = new URL(url); const p = u.searchParams; const list = pages[u.host] || [];
  const body = p.get('list') ? { query: { search: list.map((x) => ({ pageid: x.id, title: x.title })) } } : { query: { pages: { a: { title: list.find((x) => String(x.id) === p.get('pageids')).title, extract: list.find((x) => String(x.id) === p.get('pageids')).text } } } };
  return { ok: true, json: async () => body };
};

test('asking for another source is noticed, and ordinary questions are not', () => {
  for (const t of ['explain this in a different way from a different source', 'use another source', 'can you look it up', 'do some research on this', 'Use a different source', 'can you teach me this from another resource', 'search the web']) assert.equal(readIntent(t).kind, 'research', t);
  for (const t of ['what are other sources of iron?', 'what does renin do?', 'why does research use mice?', 'what is the source of the infection?']) assert.notEqual(readIntent(t).kind, 'research', t);
});

test('the best part of a page is found, without its references', () => {
  const part = bestPart(PAGE, contentWords('renin angiotensin blood pressure'), 30);
  assert.match(part.text, /Renin is made/); assert.doesNotMatch(part.text, /angiotensin pressure renin/);
  assert.equal(bestPart('Pump may refer to: a machine, a shoe.', ['pump']), null);
});

test('pages the student already has, and pages about something else, are left out', async () => {
  const words = contentWords('renin angiotensin blood pressure kidney');
  const get = site({ 'en.wikipedia.org': [{ id: 1, title: 'Kidney', text: PAGE }], 'simple.wikipedia.org': [{ id: 2, title: 'Renin', text: PAGE }], 'en.wikibooks.org': [{ id: 3, title: 'Shoes', text: 'A shoe covers the foot and keeps it warm and dry in winter. Leather shoes last for many years with some care and polish.' }] });
  const r = await research({ queries: ['Renin'], words, skip: new Set(['https://en.wikipedia.org/?curid=1']), get });
  assert.deepEqual(r.found.map((f) => f.site), ['Simple English Wikipedia']); assert.equal(r.reached, true);
  const off = await research({ queries: ['Renin'], words, get: async () => { throw new Error('offline'); } });
  assert.deepEqual(off, { found: [], reached: false }); assert.equal(SITES.length, 3);
});

test('a new explanation may use facts from the other source, but not made-up ones', async () => {
  const harness = await readHarness(); const replies = []; const seen = [];
  const c = new Content({ harness, llm: { complete: async (x) => { seen.push(x.user); return JSON.stringify(replies.shift()); } } });
  const concept = { title: 'Renin', passage: 'Renin is released when blood pressure falls.' };
  const found = [{ site: 'Wikipedia', title: 'Renin', url: 'https://en.wikipedia.org/?curid=2', text: 'Renin starts a chain that makes angiotensin, which narrows the blood vessels.' }];
  const good = { found: 'yes', paragraphs: ['Renin starts a chain that makes angiotensin. Angiotensin narrows the blood vessels.'], remember: 'Renin starts the chain that narrows the blood vessels.', comparison: 'It is like a thermostat that notices a drop and turns on the heat.' };
  replies.push({ ...good, paragraphs: ['Renin raises pressure by 47 points and narrows the blood vessels.'] }, good);
  const r = await c.explainNew({ concept, found, previous: 'Low pressure releases it.' });
  assert.equal(seen.length, 2); assert.match(seen[0], /EARLIER EXPLANATION[^]*Low pressure releases it/); assert.match(r.paragraphs[0], /angiotensin/); assert.deepEqual(r.flagged, []);
  replies.push({ ...good, found: 'no' }); assert.deepEqual(await c.explainNew({ question: 'Who won?', concept, found }), { found: false });
});

test('"not covered" is noticed in the model\u2019s own words too', () => {
  for (const t of ['NOT COVERED', 'Not covered.', 'The passage does not mention dialysis. It covers renin.', 'Your source doesn\u2019t explain this.', 'This is not covered in the passage.']) assert.ok(notCovered(t), t);
  for (const t of ['Renin does not act alone. It needs angiotensinogen.', 'The kidney makes renin when pressure falls.']) assert.ok(!notCovered(t), t);
});
