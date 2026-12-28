// Checks on what the model writes. A small model is fluent and often wrong, so
// nothing it produces is used until it passes these.

import { contentWords, normalize, splitSentences, tokens, wordCount } from './text.js';

/** Finds a quote in the passage. Returns the matching sentence, or null. */
export function findQuote(quote, passage) {
  const q = tokens(quote);
  if (q.length < 3) return null;
  const sentences = splitSentences(passage);
  const nq = normalize(quote);
  if (normalize(passage).includes(nq)) {
    return sentences.find((s) => normalize(s).includes(nq)) || bestSentence(quote, sentences);
  }
  // Allow small copying slips: slide a window and need 85% of words to match.
  const p = tokens(passage);
  let best = 0;
  for (let i = 0; i + Math.min(q.length, p.length) <= p.length; i++) {
    const seen = new Map();
    for (const w of p.slice(i, i + q.length)) seen.set(w, (seen.get(w) || 0) + 1);
    let hit = 0;
    for (const w of q) if (seen.get(w) > 0) { hit++; seen.set(w, seen.get(w) - 1); }
    best = Math.max(best, hit / q.length);
    if (best === 1) break;
  }
  return best >= 0.85 ? bestSentence(quote, sentences) : null;
}

function bestSentence(text, sentences) {
  let top = null; let score = -1;
  for (const s of sentences) {
    const v = support(text, s);
    if (v > score) { score = v; top = s; }
  }
  return top;
}

/** Share of the content words in `text` that also appear in `passage`. */
export function support(text, passage) {
  const words = contentWords(text);
  if (!words.length) return 1;
  const have = new Set(contentWords(passage));
  return words.filter((w) => have.has(w)).length / words.length;
}

const numbersIn = (s) => (normalize(s).match(/\d+(?:\.\d+)?/g) || []);

/** Numbers in `text` that the passage never mentions. */
export function strayNumbers(text, passage) {
  const have = new Set(numbersIn(passage));
  return [...new Set(numbersIn(text))].filter((n) => !have.has(n));
}

/** Pairs where a flipped word reverses the meaning. */
const OPPOSITES = [
  ['raise', 'lower'], ['raises', 'lowers'], ['rises', 'falls'], ['rise', 'fall'], ['increases', 'decreases'], ['increase', 'decrease'],
  ['constricts', 'dilates'], ['constricts', 'relaxes'], ['opens', 'closes'], ['afferent', 'efferent'],
  ['depolarization', 'repolarization'], ['reabsorb', 'secrete'], ['systole', 'diastole'], ['activates', 'inhibits'],
  ['stimulates', 'inhibits'], ['hyper', 'hypo'], ['gain', 'lose'], ['agonist', 'antagonist'],
];

/** True if `text` uses one side of a pair where its closest source sentence uses only the other. */
export function likelyFlip(text, passage) {
  const source = bestSentence(text, splitSentences(passage));
  if (!source || support(text, source) < 0.5) return false;
  const t = new Set(tokens(text)); const s = new Set(tokens(source));
  return OPPOSITES.some(([a, b]) =>
    (t.has(a) && !t.has(b) && s.has(b) && !s.has(a)) || (t.has(b) && !t.has(a) && s.has(a) && !s.has(b)));
}

export function containsAnswer(reply, answer) {
  const r = ` ${normalize(reply)} `; const a = normalize(answer);
  if (!a) return false;
  if (r.includes(` ${a} `)) return true;
  const words = contentWords(answer);
  if (words.length < 2) return words.length === 1 && contentWords(reply).includes(words[0]);
  const have = new Set(contentWords(reply));
  return words.filter((w) => have.has(w)).length / words.length >= 0.8;
}

/** Problems with a multiple-choice question. An empty list means it can be used. */
export function questionProblems(item, passage, level) {
  const out = [];
  const options = [item.correct, ...item.wrong];
  const norm = options.map(normalize);
  if (options.some((o) => !normalize(o))) out.push('one of the options is empty');
  if (new Set(norm).size !== norm.length) out.push('two options are the same');
  if (options.some((o) => /\b(all|none|both|neither) of (the above|these|them)\b/i.test(o))) out.push('do not use "all of the above" or "none of the above"');
  const answerInStem = contentWords(item.correct).length > 0 && ` ${normalize(item.q)} `.includes(` ${normalize(item.correct)} `);
  if (answerInStem) out.push('the question gives the answer away');
  if (!findQuote(item.evidence, passage)) out.push('the quote is not in the passage');
  if (level <= 2) {
    const base = `${passage}`;
    if (support(item.correct, base) < 0.5) out.push('the right answer is not supported by the passage');
    if (strayNumbers(`${item.q} ${item.correct}`, base).length) out.push('it uses a number that is not in the passage');
  }
  if (likelyFlip(item.why, passage)) out.push('the explanation reverses what the passage says');
  const meanWrong = item.wrong.reduce((n, w) => n + w.length, 0) / item.wrong.length;
  if (item.correct.length > 25 && item.correct.length > 2.2 * meanWrong) out.push('the right answer is much longer than the wrong ones');
  if (wordCount(item.q) > 110) out.push('the question is too long');
  return out;
}

/** Sentences of an explanation that the passage does not clearly back up. */
export function unsupportedSentences(text, passage) {
  return splitSentences(text).filter((s) => {
    if (contentWords(s).length < 4) return false;
    return support(s, passage) < 0.5 || strayNumbers(s, passage).length > 0 || likelyFlip(s, passage);
  });
}
