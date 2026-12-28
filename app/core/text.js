// Small text helpers shared by the checks, the search and the no-model mode.

const STOP = new Set(('a an and are as at be because been but by can could do does for from had has have how if in into is it its ' +
  'more most no not of on one or other so some such than that the their them then there these they this those to was were what ' +
  'when where which while who why will with would you your also may might only very each both between during after before about ' +
  'called near main mainly often usually').split(' '));

export function normalize(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^\p{L}\p{N}%.+\-']+/gu, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const tokens = (s) => normalize(s).split(' ').filter(Boolean);

// Light stemmer: enough to match "constricts" with "constriction".
export function stem(w) {
  if (w.length < 5 || /\d/.test(w)) return w;
  return w.replace(/(ations?|ions?|ings?|ed|es|s|ly)$/, '').replace(/e$/, '');
}

export const contentWords = (s) => tokens(s).filter((w) => !STOP.has(w) && w.length > 1).map(stem);

export function splitSentences(text) {
  return String(text)
    .replace(/\s+/g, ' ')
    .replace(/\b(e\.g|i\.e|vs|Dr|Fig|approx|etc|al)\./gi, '$1\u0001')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9(\u2212-])/)
    .map((s) => s.replace(/\u0001/g, '.').trim())
    .filter(Boolean);
}

export const wordCount = (s) => (String(s).match(/\S+/g) || []).length;

export function hash(s) {
  let h = 2166136261;
  for (const ch of normalize(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return (h >>> 0).toString(36);
}

export function seededRandom(seed) {
  let s = 0;
  for (const ch of String(seed)) s = (Math.imul(s, 31) + ch.codePointAt(0)) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(items, rng = Math.random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
