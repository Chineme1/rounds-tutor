// A notebook holds one subject: its sources, its chat, and what was made in the
// Studio. What the student has learned stays with each section of the sources.

import { hash } from './text.js';

const KEEP_MESSAGES = 120;

export function createNotebook(learner, { title, now }) {
  const nb = { id: `nb-${hash(`${title}${now}${learner.notebooks?.length || 0}`)}`, title, named: false, createdAt: now, openedAt: now, thread: [], items: [] };
  (learner.notebooks ||= []).push(nb);
  return nb;
}

/** Puts every source that has no notebook yet into one of its own. */
export function ensureNotebooks(learner, now) {
  learner.notebooks ||= [];
  const known = new Set(learner.notebooks.map((n) => n.id));
  for (const src of learner.sources) {
    if (known.has(src.notebookId)) continue;
    const nb = createNotebook(learner, { title: src.title, now });
    nb.named = true; src.notebookId = nb.id; known.add(nb.id);
  }
}

export const getNotebook = (learner, id) => (learner.notebooks || []).find((n) => n.id === id);
export const sourcesOf = (learner, nb) => learner.sources.filter((s) => s.notebookId === nb.id);

/**
 * The learner record as seen from one notebook. Concepts are the real objects,
 * so what is learned in a session is saved. Sources that are switched off are left out.
 */
export function scopeOf(learner, nb, { all = false } = {}) {
  const ids = new Set(sourcesOf(learner, nb).filter((s) => all || !s.off).map((s) => s.id));
  return { ...learner, concepts: learner.concepts.filter((c) => ids.has(c.sourceId)) };
}

export function addMessage(nb, message) {
  nb.thread = [...nb.thread, message].slice(-KEEP_MESSAGES);
  return message;
}

export function removeNotebook(learner, id) {
  const gone = new Set(learner.sources.filter((s) => s.notebookId === id).map((s) => s.id));
  learner.sources = learner.sources.filter((s) => !gone.has(s.id));
  learner.concepts = learner.concepts.filter((c) => !gone.has(c.sourceId));
  learner.notebooks = learner.notebooks.filter((n) => n.id !== id);
}

const SIGNS = [
  [/heart|cardi|blood pressure|vascul/, '🫀'], [/lung|respir|breath|gas exchange|pulmon/, '🫁'], [/brain|neuro|nerve|action potential|psych/, '🧠'],
  [/gene|dna|rna|chromos|heredit|crispr/, '🧬'], [/bone|skelet|ortho|muscle/, '🦴'], [/tooth|teeth|dent/, '🦷'], [/eye|vision|optic/, '👁️'],
  [/bacter|virus|microb|infect|immun/, '🦠'], [/drug|pharma|medicin/, '💊'], [/kidney|renal|renin|urin/, '🫘'], [/chem|acid|molecul|reaction/, '🧪'],
  [/physic|quantum|force|energy|atom|nuclear/, '⚛️'], [/math|algebra|calculus|statist|probab/, '📐'], [/star|planet|space|astro|galax/, '🔭'],
  [/plant|botan|ecolog|photosynth/, '🌱'], [/computer|code|program|algorithm|network|machine learning/, '💻'], [/histor|war|empire|revolution/, '🏛️'],
  [/econom|financ|market/, '📈'], [/language|grammar|vocab/, '🗣️'], [/cell|tissue|histol|biolog/, '🔬'],
];
export const signFor = (title) => SIGNS.find(([re]) => re.test(title.toLowerCase()))?.[1] || '📘';
