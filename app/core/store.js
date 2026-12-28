// Saves the learner record in this browser (IndexedDB) and nowhere else.

const DB = 'rounds-tutor'; const STORE = 'records'; const KEY = 'learner';

function open() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } finally { db.close(); }
}

export const load = () => run('readonly', (s) => s.get(KEY));
export const save = (learner) => run('readwrite', (s) => s.put(JSON.parse(JSON.stringify(learner)), KEY));
export const clear = () => run('readwrite', (s) => s.delete(KEY));

export function checkImport(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.concepts) || !Array.isArray(data.sources) || typeof data.techniques !== 'object' || !data.prefs) {
    throw new Error('This file is not a Rounds backup.');
  }
  for (const c of data.concepts) {
    if (typeof c.id !== 'string' || typeof c.title !== 'string' || typeof c.passage !== 'string' || !Array.isArray(c.bank)) {
      throw new Error('This backup is damaged: one of its concepts is incomplete.');
    }
  }
  return data;
}

/** A readable copy of the record: what was learned, what was missed, what worked. */
export function toNotes(learner, harness, report, today) {
  const L = harness.policy.levels;
  const out = ['# My study notes', ''];
  const started = learner.concepts.filter((c) => c.firstDay !== null);
  for (const c of started) {
    out.push(`## ${c.title}`, '', `Level: ${c.mastered ? 'Mastered' : L[c.level].name}. Next review: ${c.dueDay <= today ? 'due now' : `in ${c.dueDay - today} day${c.dueDay - today === 1 ? '' : 's'}`}.`, '');
    for (const p of c.points || []) out.push(`- ${p}`);
    const mine = c.notes || [];
    if (mine.length) out.push('', '**In my own words**', '', ...mine.map((n) => `> ${n.text.replace(/\n/g, '\n> ')}`));
    const missed = Object.values(c.misses).filter((m) => m.open);
    if (missed.length) out.push('', '**Still missing**', '', ...missed.map((m) => `- ${m.q}`));
    out.push('');
  }
  if (!started.length) out.push('Nothing studied yet.', '');
  out.push('## What works for me', '');
  const known = report.filter((r) => r.reviews);
  if (!known.length) out.push('Not enough delayed reviews yet.');
  for (const r of known) out.push(`- ${r.name}: remembered ${Math.round(r.remembered * 100)}% at the next review (${r.reviews} review${r.reviews === 1 ? '' : 's'}${r.enough ? '' : ', too few to trust yet'})`);
  return `${out.join('\n')}\n`;
}
