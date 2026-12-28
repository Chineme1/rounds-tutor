// Chooses which teaching technique to try next.
//
// Each technique keeps two counts, a and b, which start at the "prior" in its
// file. After a lesson, the FIRST DELAYED REVIEW of that concept decides the
// credit: remembered adds to a, forgotten adds to b. Choosing means drawing one
// random score per technique from its counts and taking the highest
// (Thompson sampling), so good ones get used more while others still get tried.

export function gammaSample(shape, rng) {
  if (shape < 1) return gammaSample(shape + 1, rng) * Math.pow(rng() || 1e-12, 1 / shape);
  const d = shape - 1 / 3; const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x; let v;
    do {
      const u1 = rng() || 1e-12; const u2 = rng();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng() || 1e-12;
    if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

export function betaSample(a, b, rng) {
  const x = gammaSample(a, rng); const y = gammaSample(b, rng);
  return x / (x + y);
}

export function statsFor(learner, technique) {
  const s = learner.techniques[technique.id];
  return s || { a: technique.prior.a, b: technique.prior.b, reviews: 0, lessons: 0 };
}

export function eligible(techniques, { type, level }) {
  return Object.values(techniques).filter((t) => t.role === 'rotating' && t.levels.includes(level) && t.types.includes(type));
}

/** Returns technique ids, best first. The caller uses the first one it can build. */
export function rankTechniques({ techniques, learner, concept, level, policy, usable = () => true, rng = Math.random }) {
  const pool = eligible(techniques, { type: concept.type, level }).filter(usable);
  const recent = learner.recentTechniques || [];
  const cap = policy.techniques.maxSameInARow;
  const last = concept.lastLesson?.technique;
  const scored = pool.map((t) => {
    const s = statsFor(learner, t);
    let score = betaSample(s.a, s.b, rng);
    const worn = recent.length >= cap && recent.slice(-cap).every((r) => r === t.id);
    if (worn) score -= 1;
    if (concept.needsReteach && t.id === last) score -= 2; // it just failed here, so change approach
    return { id: t.id, score };
  });
  return scored.sort((x, y) => y.score - x.score).map((x) => x.id);
}

export function recordLesson(learner, technique, concept, today) {
  const s = { ...statsFor(learner, technique) };
  s.lessons += 1;
  learner.techniques[technique.id] = s;
  learner.recentTechniques = [...(learner.recentTechniques || []), technique.id].slice(-6);
  concept.lastLesson = { technique: technique.id, day: today, credited: false };
}

/** score is 0 to 1. Only counts once per lesson, and only on a later day. */
export function creditTechnique(learner, techniques, concept, score, today) {
  const l = concept.lastLesson;
  if (!l || l.credited || today <= l.day || !techniques[l.technique]) return false;
  const s = { ...statsFor(learner, techniques[l.technique]) };
  s.a += score; s.b += 1 - score; s.reviews += 1;
  learner.techniques[l.technique] = s;
  l.credited = true;
  return true;
}

export function techniqueReport(learner, techniques, policy) {
  const min = policy.techniques.minDelayedReviewsToReport;
  return Object.values(techniques).filter((t) => t.role === 'rotating').map((t) => {
    const s = statsFor(learner, t);
    const kept = s.a - t.prior.a;
    return {
      id: t.id, name: t.name, evidence: t.evidence, lessons: s.lessons, reviews: s.reviews,
      remembered: s.reviews ? kept / s.reviews : null, enough: s.reviews >= min, needed: Math.max(0, min - s.reviews),
    };
  }).sort((x, y) => (y.enough - x.enough) || ((y.remembered ?? -1) - (x.remembered ?? -1)));
}
