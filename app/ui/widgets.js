// How each widget looks and behaves. The data comes from an MCP tool call, so a
// widget always has the right shape by the time it gets here.

import { dayNumber, getConcept } from '../core/learner.js';
import { shuffle } from '../core/text.js';
import { viewFrame } from '../mcp/view.js';
import { ACTIVITIES } from './activities.js';
import { button, h, plural, show } from './dom.js';
import { icon } from './icons.js';
import { runQuestions } from './questions.js';

export const LOOK = {
  flashcards: ['cards', 'rose'], quiz: ['quiz', 'blue'], mind_map: ['map', 'violet'], study_guide: ['guide', 'amber'], match_pairs: ['match', 'teal'],
  order_steps: ['steps', 'green'], compare_table: ['compare', 'blue'], worked_example: ['caseIcon', 'rose'], analogy_card: ['analogy', 'amber'], why_chain: ['why', 'violet'], note: ['note', 'amber'],
};
export const look = (tool) => LOOK[tool] || ['plug', 'teal'];

function flashcards(app, root, item) {
  const { cards } = item.data; item.known ||= {};
  let queue = cards.map((_, i) => i).filter((i) => !item.known[i]); let turned = false;
  const draw = () => {
    const done = cards.length - queue.length;
    const bar = h('div', { class: 'deckbar' }, h('progress', { max: cards.length, value: done, 'aria-label': 'Cards known' }), h('span', {}, `${done} of ${cards.length} known`));
    if (!queue.length) {
      show(root, bar, h('div', { class: 'deckdone' }, icon('check', 32), h('p', {}, 'You knew every card.'), button('Go through them again', () => { item.known = {}; queue = shuffle(cards.map((_, i) => i)); turned = false; app.save(); draw(); }, 'main')));
      return;
    }
    const c = cards[queue[0]];
    const flip = () => { turned = !turned; draw(); root.querySelector('.card').focus(); };
    const mark = (known) => { const i = queue.shift(); if (known) item.known[i] = true; else queue.splice(Math.min(3, queue.length), 0, i); turned = false; app.save(); draw(); root.querySelector('.card')?.focus(); };
    show(root, bar,
      h('button', { type: 'button', class: `card ${turned ? 'turned' : ''}`, onclick: flip, onkeydown: (e) => { if (turned && e.key === 'ArrowRight') mark(true); if (turned && e.key === 'ArrowLeft') mark(false); } },
        h('span', { class: 'cardtext' }, turned ? c.back : c.front), h('small', {}, turned ? 'Answer' : 'Say the answer, then turn the card')),
      turned ? h('div', { class: 'actions center' }, button('Missed it', () => mark(false)), button('I knew it', () => mark(true), 'main')) : h('div', { class: 'actions center' }, button('Turn the card', flip, 'main')));
  };
  draw();
}

function mindMap(app, root, item) {
  const { center, branches } = item.data; const closed = new Set(branches.length > 5 ? branches.map((_, i) => i).slice(2) : []);
  const draw = (focus) => {
    show(root, h('div', { class: 'mindmap' }, h('div', { class: 'mapcenter' }, center),
      h('ul', { class: 'branches' }, branches.map((b, i) => h('li', { class: `hue${i % 5}` },
        h('button', { type: 'button', class: 'branch', 'aria-expanded': String(!closed.has(i)), onclick: () => { if (closed.has(i)) closed.delete(i); else closed.add(i); draw(i); } }, h('span', {}, b.label), icon(closed.has(i) ? 'next' : 'down', 16)),
        closed.has(i) ? null : h('ul', { class: 'leaves' }, b.items.map((x) => h('li', {}, h('button', { type: 'button', title: 'Ask about this', onclick: () => app.chat.send(`Tell me more about this: ${x}`) }, x)))))))),
      h('p', { class: 'aside' }, 'Choose any fact to ask about it in the chat.'));
    if (focus !== undefined) root.querySelectorAll('.branch')[focus].focus();
  };
  draw();
}

function matchPairs(app, root, item) {
  const { pairs } = item.data; let left = null; let tries = 0; const done = new Set();
  const terms = shuffle(pairs.map((_, i) => i)); const meanings = shuffle(pairs.map((_, i) => i));
  const note = h('p', { class: 'aside', role: 'status' }, 'Choose a term, then its meaning.');
  const cell = (i, side) => h('button', { type: 'button', class: 'tile', 'data-i': i, 'data-side': side, onclick: () => pick(i, side) }, side === 'term' ? pairs[i].term : pairs[i].meaning);
  const board = h('div', { class: 'match' }, h('div', {}, terms.map((i) => cell(i, 'term'))), h('div', {}, meanings.map((i) => cell(i, 'meaning'))));
  const at = (i, side) => board.querySelector(`[data-i="${i}"][data-side="${side}"]`);
  function pick(i, side) {
    if (side === 'term') { board.querySelectorAll('.picked').forEach((x) => x.classList.remove('picked')); left = i; at(i, side).classList.add('picked'); return; }
    if (left === null) { note.textContent = 'Choose a term first.'; return; }
    tries++;
    if (left === i) {
      for (const sd of ['term', 'meaning']) { const el = at(i, sd); el.classList.remove('picked'); el.classList.add('matched'); el.disabled = true; }
      done.add(i); left = null;
      note.textContent = done.size === pairs.length ? `All matched in ${plural(tries, 'try', 'tries')}.` : 'Right.';
      if (done.size === pairs.length) root.append(h('div', { class: 'actions center' }, button('Play again', () => matchPairs(app, root, item), 'main')));
    } else {
      const el = at(i, side); el.classList.add('nope'); setTimeout(() => el.classList.remove('nope'), 500);
      note.textContent = 'Not that one.';
    }
  }
  show(root, note, board);
}

function studyGuide(app, root, item) {
  show(root, h('div', { class: 'guide' }, item.data.sections.map((x) => h('section', {}, h('h3', {}, x.title), h('ul', {}, x.points.map((p) => h('li', {}, p))),
    x.remember ? h('p', { class: 'remember' }, x.remember) : null,
    x.questions?.length ? h('details', {}, h('summary', {}, 'Test yourself'), h('ul', {}, x.questions.map((q) => h('li', {}, q)))) : null))),
  h('div', { class: 'actions' }, button('Copy', () => app.copy(item.data.sections.map((x) => `${x.title}\n${x.points.map((p) => `- ${p}`).join('\n')}`).join('\n\n')))));
}

function quiz(app, root, item) {
  // The stored quiz points at questions in the student's record, so results count and a reported question goes away.
  const items = item.data.questions.map((q) => {
    const concept = getConcept(app.learner, q.conceptId); const real = concept?.bank.find((x) => x.id === q.ref);
    return real && !real.retired ? { ...real, concept } : null;
  }).filter(Boolean);
  if (!items.length) { show(root, h('p', {}, 'The source for this quiz was removed.')); return; }
  const body = h('div', { class: 'stage' }); show(root, body);
  runQuestions(app, body, { items, today: dayNumber(Date.now()), onDone: (r) => {
    item.score = `${r.right} of ${r.total}`; app.save(); app.refresh();
    show(body, h('div', { class: 'deckdone' }, h('p', { class: 'score' }, item.score), h('p', {}, 'right on the first try. The ones you missed will come back in your next review.'), button('Take it again', () => quiz(app, root, item), 'main')));
  } });
}

function note(app, root, item) {
  const box = h('textarea', { rows: 14, value: item.data.text, 'aria-label': 'Note' });
  box.addEventListener('input', () => { item.data.text = box.value; }); box.addEventListener('change', () => app.save());
  show(root, box);
}

/** A widget from another MCP server: its own page if it has one, otherwise its text. */
function external(app, root, item) {
  const text = (item.data.result?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n\n');
  show(root, h('p', { class: 'aside' }, `From ${item.server}. This tutor has not checked it.`),
    item.data.view ? viewFrame(item.data.view, { args: item.data.args, result: item.data.result, title: item.title }) : h('div', { class: 'plaintext' }, text || 'The tool finished without anything to show.'));
}

const VIEWS = { flashcards, mind_map: mindMap, match_pairs: matchPairs, study_guide: studyGuide, quiz, note };

export function drawWidget(app, root, item, back) {
  if (item.server) { external(app, root, item); return; }
  if (VIEWS[item.tool]) { VIEWS[item.tool](app, root, item); return; }
  const concept = getConcept(app.learner, item.conceptId);
  if (!concept || !ACTIVITIES[item.tool]) { show(root, h('p', {}, 'The source for this was removed.')); return; }
  const body = h('div', { class: 'stage' }); show(root, body);
  ACTIVITIES[item.tool](app, body, { concept, data: item.data, today: dayNumber(Date.now()), done: back });
}
