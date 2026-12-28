// The learner record: what the student knows, what they missed, and what is due.
// Plain data in, plain data out, so it can be saved, exported and tested.

import { DEFAULT_BROWSER, DEFAULT_OLLAMA } from '../llm/config.js';
import { hash } from './text.js';

const DAY = 86400000;

/** Whole days in the student's own time zone. */
export function dayNumber(ts) {
  return Math.floor((ts - new Date(ts).getTimezoneOffset() * 60000) / DAY);
}

export function createLearner(policy, now) {
  return {
    version: 1, createdAt: now, concepts: [], sources: [], notebooks: [], pace: 1,
    techniques: {}, recentTechniques: [], sessions: [],
    prefs: {
      goalMinutes: policy.session.goalMinutes, workMinutes: policy.focus.workMinutes, breakMinutes: policy.focus.breakMinutes,
      engine: 'server', serverCode: '', ollamaUrl: 'http://localhost:11434', ollamaModel: DEFAULT_OLLAMA, browserModel: DEFAULT_BROWSER, modelDefaults: 3,
    },
  };
}

/** Older records move to the server once, unless the student was already using a model. */
export function updateModelDefaults(learner) {
  const p = learner.prefs;
  if (p.modelDefaults === 3) return;
  if (p.engine === 'none') { p.engine = 'server'; p.browserModel = DEFAULT_BROWSER; p.ollamaModel = DEFAULT_OLLAMA; }
  p.serverCode ??= '';
  p.modelDefaults = 3;
}

export function toQuestion(raw, origin) {
  const open = !!raw.points;
  return {
    id: hash(raw.q), level: raw.level, kind: open ? 'open' : (raw.kind || 'mc'), q: raw.q, origin,
    ...(open ? { points: raw.points } : { correct: raw.correct, wrong: raw.wrong, evidence: raw.evidence, why: raw.why }),
  };
}

export function createConcept({ id, title, type, passage, sourceId, origin, order, points, why, explain, activities, questions = [], videos, pictureIndex }) {
  return {
    id, title, type: type || null, passage, sourceId, origin, order, videos: videos || [], ...(pictureIndex >= 0 ? { pictureIndex } : {}),
    points: points || null, why: why || null, explain: explain || {}, activities: activities || {},
    bank: questions.map((q) => toQuestion(q, origin)),
    level: 1, firstDay: null, lessonDay: 0, reviewStep: -1, dueDay: null,
    needsReteach: false, mastered: false, misses: {}, seen: {}, lastLesson: null, history: [], notes: [],
  };
}

export const getConcept = (learner, id) => learner.concepts.find((c) => c.id === id);

/** Records a first try at a question. Later tries on the same screen do not count. */
export function recordAnswer(concept, question, ok, today) {
  const s = concept.seen[question.id] || { times: 0, right: 0, last: 0 };
  concept.seen[question.id] = { times: s.times + 1, right: s.right + (ok ? 1 : 0), last: today };
  const miss = concept.misses[question.id];
  if (!ok) {
    concept.misses[question.id] = { count: (miss?.count || 0) + 1, last: today, open: true, streak: 0, q: question.q };
  } else if (miss?.open) {
    // A missed question stays on the list until it is right on two later days.
    const streak = today > miss.last ? miss.streak + 1 : miss.streak;
    concept.misses[question.id] = { ...miss, streak, last: today, open: streak < 2 };
  }
}

export const openMisses = (concept) =>
  Object.entries(concept.misses).filter(([, m]) => m.open).map(([id, m]) => ({ id, ...m }));

/** Open misses first, then questions not seen, then the ones seen longest ago. */
export function pickQuestions(concept, level, n, { exclude = [], kind = null, rng = Math.random } = {}) {
  const pool = concept.bank.filter((q) => !q.retired && q.level === level && !exclude.includes(q.id) &&
    (kind === null || (kind === 'open') === (q.kind === 'open')));
  const rank = (q) => {
    const m = concept.misses[q.id]; const s = concept.seen[q.id];
    if (m?.open) return -1000 - m.count;
    if (!s) return -500 + rng();
    return s.last + rng();
  };
  return pool.map((q) => [rank(q), q]).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, q]) => q);
}

/** Review questions come from levels the student has worked at, misses first. */
export function pickReviewQuestion(concept, exclude = [], rng = Math.random) {
  const reached = concept.mastered ? 4 : concept.level;
  const pool = concept.bank.filter((q) => !q.retired && q.level <= reached && q.kind !== 'open' && !exclude.includes(q.id) &&
    (concept.seen[q.id] || q.level < reached));
  const missed = pool.filter((q) => concept.misses[q.id]?.open).sort((a, b) => concept.misses[b.id].count - concept.misses[a.id].count);
  if (missed.length) return missed[0];
  const sorted = pool.map((q) => [(concept.seen[q.id]?.last ?? 0) - q.level * 0.1 + rng() * 0.05, q]).sort((a, b) => a[0] - b[0]);
  return sorted[0]?.[1] || null;
}

function gateDay(concept, level, policy) {
  return concept.firstDay + (policy.levels[level]?.gateDays ?? policy.masteredAfterDays);
}

/** Called when a lesson quiz ends. Returns what happened so the screen can say it. */
export function finishQuiz(concept, level, ratio, policy, today) {
  if (concept.firstDay === null) concept.firstDay = today;
  const passed = ratio >= policy.levels[level].passRatio - 1e-9;
  concept.history.push({ day: today, level, ratio, passed, kind: 'lesson' });
  concept.history = concept.history.slice(-60);
  if (concept.dueDay === null) { concept.reviewStep = 0; concept.dueDay = today + policy.reviewStepsDays[0]; }
  if (!passed) {
    concept.needsReteach = true;
    concept.lessonDay = today;
    return { passed, outcome: 'repeat' };
  }
  concept.needsReteach = false;
  if (level === 4) {
    const day = concept.firstDay + policy.masteredAfterDays;
    if (today >= day) { concept.mastered = true; return { passed, outcome: 'mastered' }; }
    concept.lessonDay = day;
    return { passed, outcome: 'hold', day };
  }
  concept.level = level + 1;
  concept.lessonDay = Math.max(today, gateDay(concept, level + 1, policy));
  return { passed, outcome: 'up', level: level + 1, day: concept.lessonDay };
}

/** Called when a warm-up review of one concept ends. */
export function finishReview(concept, ratio, policy, today) {
  const ok = ratio >= 0.5;
  const steps = policy.reviewStepsDays;
  const lastTwo = concept.history.filter((h) => h.kind === 'review').slice(-1);
  concept.history.push({ day: today, level: concept.level, ratio, passed: ok, kind: 'review' });
  if (ok) {
    concept.reviewStep = Math.min(concept.reviewStep + 1, steps.length - 1);
    concept.dueDay = today + steps[concept.reviewStep];
  } else {
    concept.reviewStep = Math.max(0, concept.reviewStep - policy.reviewMissPenalty);
    concept.dueDay = today + 1;
    if (lastTwo.length && !lastTwo[0].passed) {
      // Two misses in a row: the idea did not stick, so teach it again another way.
      concept.needsReteach = true; concept.mastered = false; concept.lessonDay = today;
    }
  }
  return { ok, dueDay: concept.dueDay };
}

/** A question the student reports as wrong is removed, and its marks no longer count. */
export function retireQuestion(concept, id) {
  const q = concept.bank.find((x) => x.id === id);
  if (q) q.retired = true;
  delete concept.misses[id];
  delete concept.seen[id];
}

export function dueReviews(learner, today) {
  return learner.concepts
    .filter((c) => c.dueDay !== null && c.dueDay <= today && c.firstDay !== today)
    .sort((a, b) => openMisses(b).length - openMisses(a).length || a.dueDay - b.dueDay);
}

/** Reteach first, then what is already started, then something new. */
export function nextLessons(learner, today, skip = []) {
  const ready = learner.concepts.filter((c) => !c.mastered && c.lessonDay <= today && !skip.includes(c.id));
  const rank = (c) => (c.needsReteach ? 0 : c.firstDay !== null ? 1 : 2);
  return ready.sort((a, b) => rank(a) - rank(b) || a.order - b.order);
}

export function addSource(learner, source, concepts) {
  learner.sources.push(source);
  const start = learner.concepts.reduce((m, c) => Math.max(m, c.order + 1), 0);
  concepts.forEach((c, i) => learner.concepts.push(createConcept({ ...c, sourceId: source.id, order: start + i })));
}

export function removeSource(learner, sourceId) {
  learner.sources = learner.sources.filter((s) => s.id !== sourceId);
  learner.concepts = learner.concepts.filter((c) => c.sourceId !== sourceId);
}

/** 0 = gone, 1 = fresh. Used only to shade the map, not to schedule. */
export function freshness(concept, today, policy) {
  if (concept.firstDay === null) return 0;
  const gap = policy.reviewStepsDays[Math.max(0, concept.reviewStep)];
  const overdue = today - concept.dueDay;
  return overdue <= 0 ? 1 : Math.max(0.35, 1 - overdue / (gap * 3 + 2));
}
