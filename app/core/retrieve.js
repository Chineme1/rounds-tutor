// Finds the section that best answers a student's question (BM25 word search).

import { contentWords } from './text.js';

export function search(query, concepts, { boostId = null } = {}) {
  const q = [...new Set(contentWords(query))];
  const docs = concepts.map((c) => ({ c, words: contentWords(`${c.title} ${c.title} ${c.passage}`) }));
  if (!q.length || !docs.length) return [];
  const avg = docs.reduce((n, d) => n + d.words.length, 0) / docs.length;
  const df = Object.fromEntries(q.map((w) => [w, docs.filter((d) => d.words.includes(w)).length]));
  return docs.map(({ c, words }) => {
    let score = 0; let matched = 0;
    for (const w of q) {
      const tf = words.filter((x) => x === w).length;
      if (!tf) continue;
      matched++;
      const idf = Math.log(1 + (docs.length - df[w] + 0.5) / (df[w] + 0.5));
      score += (idf * tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (words.length / avg)));
    }
    if (c.id === boostId) score *= 1.4;
    return { concept: c, score, coverage: matched / q.length };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
}
