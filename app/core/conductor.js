// The conductor runs the session. It decides what happens next using the
// learner record and policy.json. The model is never asked "what should we do
// now?", because a small model cannot hold a plan over a long conversation.

import { dueReviews, finishQuiz, finishReview, getConcept, nextLessons, pickReviewQuestion } from './learner.js';
import { creditTechnique } from './selector.js';

const FIRST_LESSON = ['why', 'guess', 'explain', 'practice', 'quiz', 'wrap'];
const LATER_LESSON = ['explain', 'practice', 'quiz', 'wrap'];

export function planSession(learner, policy, today) {
  const reviews = dueReviews(learner, today).slice(0, policy.session.maxWarmups)
    .filter((c) => pickReviewQuestion(c));
  const lesson = nextLessons(learner, today)[0] || null;
  return { reviews: reviews.map((c) => c.id), lesson: lesson?.id || null };
}

/**
 * With an agenda (see timeplan.js) the session follows it and ends when it is done.
 * Without one it keeps choosing lessons until the goal is met.
 */
export function startSession(learner, policy, { now, today, conceptId = null, goalMinutes, agenda = null }) {
  const plan = planSession(learner, policy, today);
  const queue = agenda ? agenda.parts.map((p) => ({ kind: p.kind, conceptId: p.conceptId, budgetMs: p.minutes * 60000, usedMs: 0 })) : conceptId ? [{ kind: 'lesson', conceptId }] : [
    ...plan.reviews.map((id) => ({ kind: 'review', conceptId: id })),
    ...(plan.lesson ? [{ kind: 'lesson', conceptId: plan.lesson }] : []),
  ];
  return {
    startedAt: now, goalMinutes: goalMinutes ?? agenda?.minutes ?? learner.prefs.goalMinutes, fixed: !!agenda, total: queue.length, queue, item: null, phases: [], phase: 0,
    activeMs: 0, sinceBreakMs: 0, snoozeUntilMs: 0, breaks: 0, tries: [], attempts: {}, done: [], chosen: conceptId,
  };
}

function beginItem(s, learner) {
  s.item = s.queue.shift() || null;
  s.phase = 0;
  if (!s.item) return;
  const c = getConcept(learner, s.item.conceptId);
  if (s.item.kind === 'review') s.phases = ['review'];
  else {
    s.attempts[c.id] = (s.attempts[c.id] || 0) + 1;
    s.phases = c.firstDay === null && s.attempts[c.id] === 1 ? FIRST_LESSON : LATER_LESSON;
    s.item.level = c.level;
  }
}

export const minutes = (ms) => ms / 60000;

/** Why a break is due, or null. */
export function breakReason(s, learner, policy) {
  if (s.sinceBreakMs < s.snoozeUntilMs) return null;
  const mins = minutes(s.sinceBreakMs);
  if (mins >= learner.prefs.workMinutes) return 'time';
  const last = s.tries.slice(-policy.focus.struggleWindow);
  if (last.length === policy.focus.struggleWindow && mins >= policy.focus.struggleMinMinutes &&
      last.filter(Boolean).length <= policy.focus.struggleMaxCorrect) return 'struggling';
  return null;
}

/** The next thing to show: { type, conceptId, level } */
export function nextStep(s, learner, policy, today) {
  const atBoundary = !s.item || s.phases[s.phase] !== 'wrap';
  const reason = atBoundary && (s.done.length || s.item) ? breakReason(s, learner, policy) : null;
  if (reason) return { type: 'break', reason };
  while (!s.item) {
    if (!s.queue.length) {
      const goalMet = s.fixed || minutes(s.activeMs) >= s.goalMinutes;
      const skip = Object.keys(s.attempts).filter((id) => s.attempts[id] >= policy.maxAttemptsPerConceptPerSession);
      const more = goalMet || s.stop ? null : nextLessons(learner, today, skip)[0];
      if (!more) return { type: 'end', reason: s.stop ? 'stopped' : goalMet ? 'goal' : 'nothing-left' };
      s.queue.push({ kind: 'lesson', conceptId: more.id });
    }
    beginItem(s, learner);
    if (s.item && !getConcept(learner, s.item.conceptId)) s.item = null;
  }
  return { type: s.phases[s.phase], conceptId: s.item.conceptId, level: s.item.level ?? getConcept(learner, s.item.conceptId).level };
}

/** Takes the result of the step just shown and moves on. */
export function completeStep(s, learner, harness, step, result, today) {
  const { policy, techniques } = harness;
  if (step.type === 'break') {
    if (result?.taken) { s.sinceBreakMs = 0; s.snoozeUntilMs = 0; s.breaks += 1; s.tries = []; }
    else s.snoozeUntilMs = s.sinceBreakMs + policy.focus.snoozeMinutes * 60000;
    return null;
  }
  const c = getConcept(learner, step.conceptId);
  let outcome = null;
  if (step.type === 'review' && result?.total) {
    const ratio = result.right / result.total;
    creditTechnique(learner, techniques, c, ratio, today);
    outcome = finishReview(c, ratio, policy, today);
    s.done.push({ kind: 'review', conceptId: c.id, ok: outcome.ok });
  }
  if (step.type === 'quiz') {
    if (!result?.total) { s.item = null; s.done.push({ kind: 'skipped', conceptId: c.id }); return { outcome: 'skipped' }; }
    outcome = finishQuiz(c, step.level, result.right / result.total, policy, today);
    s.item.outcome = outcome;
    s.done.push({ kind: 'lesson', conceptId: c.id, level: step.level, ...outcome });
  }
  s.phase += 1;
  if (s.phase >= s.phases.length) s.item = null;
  return outcome;
}

export function skipItem(s) { s.item = null; }

// `tries` drives the break offer and is cleared after a break. The totals are not.
export function recordTry(s, ok) { s.tries.push(ok); s.count = (s.count || 0) + 1; s.right = (s.right || 0) + (ok ? 1 : 0); }

/** Called about once a second while the student is really studying. */
export function addTime(s, ms) {
  s.activeMs += ms; s.sinceBreakMs += ms;
  if (s.item) s.item.usedMs = (s.item.usedMs || 0) + ms;
}

/** Time left on the clock for this part, or null if it has none. Negative means over. */
export const partLeft = (s) => (s?.item?.budgetMs ? s.item.budgetMs - (s.item.usedMs || 0) : null);

/** Simple commands typed into the chat. Code handles these so they always work. */
export function readCommand(text) {
  const t = text.trim().toLowerCase();
  if (t.length > 60) return null;
  if (/\b(need|take|want|have|start)\b.*\bbreak\b|^break[.!]?$/.test(t)) return 'break';
  if (/^(a )?hint( please)?[?.!]?$|\bgive me a hint\b/.test(t)) return 'hint';
  if (/\b(quiz|test) me\b/.test(t)) return 'quiz';
  if (/\b(video|youtube)\b/.test(t)) return 'video';
  if (/(simpler|too hard|don'?t (get|understand)|confus|another way|differently)/.test(t)) return 'simpler';
  if (/(too easy|harder|already know)/.test(t)) return 'harder';
  if (/^(stop|end|i'?m done|finish)( (the )?session| for today)?[.!]?$/.test(t)) return 'stop';
  return null;
}
