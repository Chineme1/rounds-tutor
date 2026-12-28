// Looks for new reviews and meta-analyses about how people learn, and writes a
// reading list for a person to check. It never changes the harness by itself.
//
//   npm run scan             the last 8 days
//   npm run scan -- 90       the last 90 days

import { writeFile } from 'node:fs/promises';

const days = Math.min(730, Math.max(1, Number(process.argv[2]) || 8));
const day = (t) => new Date(t).toISOString().slice(0, 10);
const from = day(Date.now() - days * 86400000); const to = day(Date.now());

const TOPICS = ['retrieval practice', 'practice testing', 'testing effect', 'spaced repetition', 'spaced practice', 'distributed practice', 'interleaving',
  'interleaved practice', 'worked examples', 'self-explanation', 'elaborative interrogation', 'learning by teaching', 'concept mapping', 'active learning',
  'test-enhanced learning', 'intelligent tutoring', 'AI tutor', 'learning strategies', 'study strategies'];
const query = `(${TOPICS.map((t) => `TITLE:"${t}"`).join(' OR ')}) AND (TITLE:"meta-analysis" OR TITLE:"systematic review" OR PUB_TYPE:"meta-analysis" OR PUB_TYPE:"systematic review") AND FIRST_PDATE:[${from} TO ${to}]`;

// Titles come from outside, so nothing in them may act as Markdown or ping anyone.
export const plain = (s) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/[\\`*_{}[\]<>|#]/g, ' ').replace(/@/g, '(at)').replace(/\s+/g, ' ').trim().slice(0, 300);

const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${new URLSearchParams({ query, format: 'json', resultType: 'lite', pageSize: '40' })}`;
const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
if (!res.ok) { console.error(`Europe PMC answered ${res.status}. Try again later.`); process.exit(1); }
const list = (await res.json()).resultList?.result;
if (!Array.isArray(list)) { console.error('Europe PMC sent a reply this script does not understand.'); process.exit(1); }

const out = [`Reviews about how people learn, published ${from} to ${to}. Found ${list.length}.`, ''];
for (const r of list) {
  const doi = /^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/.test(r.doi || '') ? `https://doi.org/${r.doi}` : null;
  out.push(`- [ ] **${plain(r.title)}**`, `  ${plain(r.authorString).split(',')[0]} and others, ${plain(r.journalTitle) || 'preprint'}, ${plain(r.firstPublicationDate)}. ${doi || ''}`);
}
out.push('', 'Before adding one to `harness/teaching/techniques/`, check:', '',
  '- Did it test what people remembered after a delay, not only right after?', '- Were the learners and material like yours?', '- Can one of the existing tools carry it out, or does it need a new one?', '',
  'The steps are in `harness/teaching/inbox/README.md`. Close this issue when you have read the list.');
await writeFile('teaching-scan.md', `${out.join('\n')}\n`);
console.log(`found=${list.length}`);
