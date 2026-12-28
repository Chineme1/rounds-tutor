// Chooses how to explain something again. The ways themselves are written in
// harness/teaching/ways/.

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const says = (text, words) => words.some((w) => new RegExp(`\\b${esc(w)}\\b`, 'i').test(text));

/** The way a student asked for by name, if any. The earliest mention wins. */
export function askedWay(ways, text) {
  const at = (w) => Math.min(...w.asks.map((a) => { const i = text.search(new RegExp(`\\b${esc(a)}\\b`, 'i')); return i < 0 ? Infinity : i; }));
  const hit = Object.values(ways).filter((w) => says(text, w.asks)).sort((a, b) => at(a) - at(b))[0];
  return hit?.id || null;
}

/** Average quiz result after this way, pulled toward the middle while there is little to go on. */
export const wayScore = (learner, id) => { const r = learner.ways?.[id] || { n: 0, sum: 0 }; return (r.sum + 1.5) / (r.n + 3); };

/** Suited to the material first, then not used on it yet, then what has worked for this student. */
export function pickWay(ways, learner, { type, used = [] }) {
  const all = Object.values(ways).filter((w) => w.id !== 'simple'); // kept for when they ask for simpler words
  const times = (w) => used.filter((x) => x === w.id).length;
  const order = (a, b) => times(a) - times(b) || wayScore(learner, b.id) - wayScore(learner, a.id) || all.indexOf(a) - all.indexOf(b);
  const suited = all.filter((w) => !type || w.types.includes(type));
  return (suited.length ? suited : all).sort(order)[0].id;
}

/** share is 0 to 1: the quiz result after it, or 0 if they had to ask again. */
export function creditWay(learner, id, share) {
  const r = ((learner.ways ||= {})[id] ||= { n: 0, sum: 0 });
  r.n += 1; r.sum += share;
}
