// What the tutor does when no model is running, or when the model's work was
// rejected. Everything here is built from the student's own text.

import { keySentences } from './ingest.js';
import { contentWords, hash, normalize, shuffle, splitSentences, tokens, wordCount } from './text.js';

const COMMON = new Set(('system systems process people patient patients number amount level levels person result results change changes ' +
  'example different several another through without within because important known include includes including usually often common ' +
  'increase increases decrease decreases first second third small large higher lower makes moves comes falls rises raises lowers leaves keeps takes gives works helps little inside outside releases absorbs splits causes becomes strikes happens starts stays needs brings called').split(' '));

// Rough word class, so the wrong options fit the gap as well as the right one.
const wordClass = (w) => (/(al|ic|ary|ous|ive|ar|ent|ant|ed)$/i.test(w) ? 'describes' : /(s)$/i.test(w) ? 'plural' : 'names');

/** Words worth blanking out: long, repeated or technical-looking. */
export function keyTerms(text) {
  const seen = new Map();
  for (const m of text.matchAll(/[\p{L}][\p{L}\p{N}-]{4,}/gu)) {
    const w = m[0]; const k = w.toLowerCase();
    if (COMMON.has(k) || contentWords(w).length === 0) continue;
    const technical = /(ase|in|ine|gen|one|tion|sis|itis|emia|cyte|cytes|oma|pathy|ular|ium|ate|oid|ole|ary|ule|ules|ors?|um)$/.test(k) || /[A-Z]{2,}/.test(w);
    const e = seen.get(k) || { word: w, count: 0, technical };
    e.count++;
    seen.set(k, e);
  }
  return [...seen.values()]
    .map((e) => ({ ...e, score: Math.min(e.count, 4) + (e.technical ? 2 : 0) + Math.min(e.word.length, 12) / 6 }))
    .sort((a, b) => b.score - a.score);
}

/** Fill-in-the-blank questions taken straight from the passage. */
export function clozeQuestions(concept, level, n, { exclude = [], rng = Math.random, extraTerms = [] } = {}) {
  const terms = keyTerms(concept.passage);
  const ranked = keySentences(concept.passage, 99);
  const order = shuffle(ranked, rng);
  const out = []; const used = new Set();
  for (const s of order) {
    if (out.length >= n) break;
    if (wordCount(s) < 6 || wordCount(s) > 45) continue;
    const term = terms.find((t) => !used.has(t.word.toLowerCase()) && tokens(s).filter((w) => w === normalize(t.word)).length === 1);
    if (!term) continue;
    const near = terms.concat(extraTerms.map((w) => ({ word: w })))
      .filter((t) => t.word.toLowerCase() !== term.word.toLowerCase() && !tokens(s).includes(normalize(t.word)) &&
        contentWords(t.word)[0] !== contentWords(term.word)[0] && /s$/.test(t.word) === /s$/.test(term.word))
      .sort((a, b) => (wordClass(a.word) !== wordClass(term.word)) - (wordClass(b.word) !== wordClass(term.word)) ||
        Math.abs(a.word.length - term.word.length) - Math.abs(b.word.length - term.word.length));
    const wrong = [];
    for (const t of near) { if (!wrong.some((w) => w.toLowerCase() === t.word.toLowerCase())) wrong.push(t.word); if (wrong.length === 3) break; }
    if (wrong.length < 3) continue;
    const q = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${term.word}(?![\\p{L}\\p{N}])`, 'iu'), '_____');
    if (!q.includes('_____')) continue;
    const id = hash(q);
    if (exclude.includes(id)) continue;
    used.add(term.word.toLowerCase());
    out.push({ id, level, kind: 'cloze', origin: 'text', q, correct: term.word.toLowerCase(), wrong: wrong.map((w) => w.toLowerCase()), evidence: s, why: '' });
  }
  return out;
}

export const readingExplanation = (concept) => ({
  paragraphs: concept.passage.split(/\n\n+/), remember: keySentences(concept.passage, 1)[0] || '', origin: 'text',
});

export function hintFrom(question) {
  if (!question.evidence) return 'Start with the first thing that changes, then follow what each change causes.';
  const answer = question.correct || '';
  const words = new Set(contentWords(answer));
  const blanked = question.evidence.split(' ').map((w) => (contentWords(w).some((x) => words.has(x)) ? '_____' : w)).join(' ').replace(/(_____ ?)+/g, '_____ ');
  if (question.kind === 'cloze') return `It starts with "${answer[0]}" and has ${answer.length} letters.`;
  return `Look at this part of the passage: “${blanked.trim()}”`;
}

/** Rough check of an open answer when there is no model: which points share words with it. */
export function roughGrade(points, answer) {
  const have = new Set(contentWords(answer));
  return points.map((p) => {
    const w = [...new Set(contentWords(p))];
    const hit = w.filter((x) => have.has(x)).length / (w.length || 1);
    return hit >= 0.55 ? 'yes' : hit >= 0.3 ? 'partly' : 'no';
  });
}

export const firstSentences = (text, n) => splitSentences(text).slice(0, n).join(' ');
