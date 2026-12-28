// Looks outside the student's sources, for when those are not enough or the
// student wants to hear it another way. These sites can be read straight from a
// web page, are free to reuse, and explain things at different depths.

import { contentWords, splitSentences, wordCount } from './text.js';

export const SITES = [
  { id: 'simple', name: 'Simple English Wikipedia', host: 'simple.wikipedia.org' },
  { id: 'en', name: 'Wikipedia', host: 'en.wikipedia.org' },
  { id: 'books', name: 'Wikibooks', host: 'en.wikibooks.org' },
];
const END = /^=+\s*(references|see also|external links|further reading|notes|bibliography|sources|related pages|other websites)\s*=+$/im;
const WINDOW = 120;

/** The run of sentences that best matches the words, or null if the page is not about them. */
export function bestPart(text, words, max = WINDOW) {
  const end = text.search(END);
  const body = (end > 0 ? text.slice(0, end) : text).replace(/\{\\displaystyle[^\n]*/g, ' ');
  if (/\bmay (also )?(refer to|mean)\b/i.test(body.slice(0, 250))) return null;
  const want = [...new Set(words)]; if (!want.length) return null;
  const sentences = body.split(/\n+/).filter((p) => !/^=+.*=+$/.test(p.trim()) && wordCount(p) > 5).flatMap(splitSentences);
  const sets = sentences.map((s) => new Set(contentWords(s))); const sizes = sentences.map(wordCount);
  let best = null;
  for (let i = 0; i < sentences.length; i++) {
    let n = 0; let j = i; const have = new Set(); let hits = 0;
    while (j < sentences.length && (j === i || n + sizes[j] <= max)) { n += sizes[j]; for (const w of want) if (sets[j].has(w)) { have.add(w); hits++; } j++; }
    // Covering more of the words matters most. The opening of an article gets a small lift.
    const score = have.size + hits * 0.1 + (i === 0 ? 0.5 : 0);
    if (!best || score > best.score) best = { score, share: have.size / want.length, matched: have.size, text: sentences.slice(i, j).join(' ') };
  }
  return best;
}

/**
 * Returns { found: [{ site, title, url, text }], reached }.
 *   queries: article names to try, best first
 *   words:   what the part must be about
 *   skip:    addresses already used or already among the student's sources
 */
export async function research({ queries, words, skip = new Set(), get = fetch, need = 3 }) {
  const tries = [...new Set(queries.map((q) => q?.trim()).filter(Boolean))].slice(0, 3);
  const enough = Math.min(need, new Set(words).size);
  let reached = false;
  const one = async (site) => {
    const api = async (p) => {
      const r = await get(`https://${site.host}/w/api.php?${new URLSearchParams({ format: 'json', origin: '*', action: 'query', ...p })}`, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error('no answer'); const j = await r.json(); reached = true; return j;
    };
    for (const q of tries) {
      const hits = ((await api({ list: 'search', srsearch: q, srlimit: 3 })).query?.search || [])
        .map((x) => ({ ...x, url: `https://${site.host}/?curid=${x.pageid}` })).filter((x) => !skip.has(x.url)).slice(0, 2);
      for (const hit of hits) {
        const page = Object.values((await api({ prop: 'extracts', explaintext: 1, exsectionformat: 'wiki', pageids: hit.pageid })).query?.pages || {})[0];
        const part = page?.extract && bestPart(page.extract, words);
        if (part && part.matched >= enough && wordCount(part.text) >= 15) return { site: site.name, title: page.title, url: hit.url, text: part.text };
      }
    }
    return null;
  };
  const got = await Promise.allSettled(SITES.map(one));
  return { found: got.map((x) => x.value).filter(Boolean), reached };
}
