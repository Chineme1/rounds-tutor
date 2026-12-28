// The tutor's clock. It decides how long each part should take, how much fits
// in one sitting, and learns whether this student is faster or slower than that.

import { dueReviews, nextLessons, pickReviewQuestion } from './learner.js';
import { wordCount } from './text.js';

/** Minutes one lesson should take. */
export function lessonMinutes(concept, level, policy, pace = 1) {
  const t = policy.time;
  const read = (wordCount(concept.passage) / t.readWordsPerMinute) * (concept.firstDay === null && level === 1 ? 1 : t.rereadShare);
  const first = concept.firstDay === null ? t.why + t.guess : 0;
  const questions = policy.levels[level].questions;
  const quiz = level === 2 ? (questions - 1) * t.perQuestion[2] + t.explainBack : questions * t.perQuestion[level];
  const total = (read + first + t.practice + quiz + t.wrap) * pace;
  return Math.min(t.maxLesson, Math.max(t.minLesson, Math.round(total)));
}

/**
 * Plans one sitting. Returns the parts in order with their minutes, and how
 * much of the material is left for later sittings.
 */
export function makeAgenda(scope, policy, today, { wanted = null, only = null } = {}) {
  const pace = scope.pace || 1; const parts = [];
  const target = wanted ?? scope.prefs.goalMinutes;
  const lesson = (c, level, assumeStarted) => ({ kind: 'lesson', conceptId: c.id, title: c.title, level, minutes: lessonMinutes(assumeStarted ? { ...c, firstDay: today } : c, level, policy, pace) });

  const candidates = [];
  if (!only) for (const c of dueReviews(scope, today).slice(0, policy.session.maxWarmups)) if (pickReviewQuestion(c)) candidates.push({ kind: 'review', conceptId: c.id, title: c.title, minutes: policy.time.review });
  const ready = only ? scope.concepts.filter((c) => c.id === only) : nextLessons(scope, today);
  for (const c of ready) {
    candidates.push(lesson(c, c.level, false));
    // Level 2 opens the same day, and explaining an idea right after meeting it is part of learning it.
    if (c.level === 1 && policy.levels[2].gateDays === 0) candidates.push(lesson(c, 2, true));
  }
  let used = 0;
  for (const p of candidates) {
    const hasLesson = parts.some((x) => x.kind === 'lesson');
    // Whole lessons only. Going a little over is better than cutting one in half.
    if (used + p.minutes > target * 1.15 && (hasLesson || (p.kind === 'review' && parts.length))) break;
    parts.push(p); used += p.minutes;
  }
  const breaks = Math.max(0, Math.ceil(used / scope.prefs.workMinutes) - 1);
  const todo = scope.concepts.filter((c) => !c.mastered && c.level <= 2)
    .reduce((n, c) => n + (c.level === 1 ? lessonMinutes(c, 1, policy, pace) : 0) + lessonMinutes({ ...c, firstDay: today }, 2, policy, pace), 0);
  const later = Math.max(0, todo - parts.filter((p) => p.kind === 'lesson' && p.level <= 2).reduce((n, p) => n + p.minutes, 0));
  return { parts, minutes: used, breaks, breakMinutes: breaks * scope.prefs.breakMinutes, later, sittings: Math.ceil(later / target) };
}

/** Moves the student's pace toward what a finished lesson really took. */
export function learnPace(learner, usedMinutes, plannedMinutes, policy) {
  const { minPace, maxPace } = policy.time;
  // Under a third of the plan is clicking through, not a pace to plan by.
  if (!plannedMinutes || usedMinutes < plannedMinutes * 0.33) return;
  const ratio = Math.min(2, usedMinutes / plannedMinutes);
  const old = learner.pace || 1;
  learner.pace = Math.min(maxPace, Math.max(minPace, old * (0.7 + 0.3 * ratio)));
}

/** "I have 40 minutes", "half an hour", "1.5 hours". Returns minutes or null. */
export function readMinutes(text) {
  const t = text.toLowerCase();
  if (/\bhalf an hour\b/.test(t)) return 30;
  if (/\ban? hour and a half\b/.test(t)) return 90;
  let m = t.match(/(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:hours?|hrs?|h)\b(?:\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?|m)\b)?/);
  if (m) return clamp(Number(m[1]) * 60 + Number(m[2] || 0));
  m = t.match(/(\d+)\s*(?:-\s*)?(?:minutes?|mins?|m)\b/);
  if (m) return clamp(Number(m[1]));
  if (/\ban hour\b/.test(t)) return 60;
  return null;
}
const clamp = (n) => (n > 0 ? Math.min(180, Math.max(1, Math.round(n))) : null);

export const clockText = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
