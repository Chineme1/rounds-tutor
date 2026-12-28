// Shows questions, gives hints and second tries, and reports the score.

import { markScore } from '../core/content.js';
import { recordTry } from '../core/conductor.js';
import { recordAnswer, retireQuestion } from '../core/learner.js';
import { shuffle } from '../core/text.js';
import { button, h, show, toast } from './dom.js';

export function passageBox(concept, quote, open = false) {
  const body = h('div', { class: 'passage' });
  for (const p of concept.passage.split(/\n\n+/)) {
    const i = quote ? p.indexOf(quote) : -1;
    body.append(i < 0 ? h('p', {}, p) : h('p', {}, p.slice(0, i), h('mark', {}, quote), p.slice(i + quote.length)));
  }
  return h('details', { class: 'source', open }, h('summary', {}, 'Show the passage'), body);
}

/**
 * Runs a list of questions. onDone gets { right, total }.
 * `state` keeps the place, so a break or a visit to another page does not restart the quiz.
 */
export function runQuestions(app, root, { concept: only, items, today, repeatMissed = true, title, state = {}, onDone }) {
  if (!state.queue) Object.assign(state, { queue: items.map((q) => ({ q, again: false })), missed: [], total: { right: 0, total: 0 } });
  const { missed, total } = state;
  // A Studio quiz can mix sections. Then each question knows its own.
  const conceptOf = (q) => only || items.find((x) => x.id === q.id).concept;

  const next = () => {
    if (!root.isConnected) return;
    app.openQuestion = null;
    if (!state.queue.length && repeatMissed) state.queue = missed.splice(0).map((q) => ({ q, again: true }));
    const item = state.queue[0];
    if (!item) return onDone(total);
    (item.q.kind === 'open' ? openQuestion : choiceQuestion)(item);
  };

  const finish = () => { state.queue.shift(); next(); };
  const count = (item, ok) => {
    if (item.counted) return;
    item.counted = true; item.ok = ok;
    total.total += 1; total.right += ok ? 1 : 0;
    recordAnswer(conceptOf(item.q), item.q, ok, today);
    if (app.session) recordTry(app.session, ok);
    app.save();
  };
  const position = (again) => {
    const left = state.queue.length - 1;
    return h('p', { class: 'count' }, again ? 'Once more, from memory' : title ? title : left ? `${left + 1} questions left` : 'Last question');
  };

  function choiceQuestion(item) {
    const { q, again } = item; const concept = conceptOf(q);
    app.openQuestion = { concept, question: q };
    let tries = 0; let finished = false;
    const note = h('div', { class: 'feedback', role: 'status' });
    const options = shuffle([q.correct, ...q.wrong]);
    const buttons = options.map((text) => h('button', { type: 'button', class: 'option', onclick: (e) => choose(text, e.currentTarget) }, text));
    const hintBtn = button('Give me a hint', async () => {
      hintBtn.disabled = true;
      show(note, h('p', {}, 'Thinking of a hint…'));
      const hint = await app.content.hint(concept, q);
      if (!finished && note.isConnected) show(note, h('p', {}, h('strong', {}, 'Hint. '), hint.text));
    }, 'quiet');
    const actions = h('div', { class: 'actions' }, hintBtn);

    function choose(text, el) {
      if (finished || el.disabled) return;
      tries++;
      const ok = text === q.correct;
      if (tries === 1 && !again && !item.counted) { count(item, ok); if (!ok) missed.push(q); }
      el.classList.add(ok ? 'right' : 'wrong'); el.disabled = true;
      el.append(h('span', { class: 'verdict' }, ok ? 'Right' : 'Not this one'));
      if (!ok && tries === 1) {
        hintBtn.disabled = true;
        show(note, h('p', {}, 'Not that one. Finding a hint…'));
        app.content.hint(concept, q, `I chose "${text}" and it was wrong.`).then((x) => {
          if (!finished && note.isConnected) show(note, h('p', {}, h('strong', {}, 'Try once more. '), x.text));
        });
        return;
      }
      finished = true; app.openQuestion = null;
      buttons.forEach((b, i) => { b.disabled = true; if (options[i] === q.correct && !ok) { b.classList.add('answer'); b.append(h('span', { class: 'verdict' }, 'The answer')); } });
      show(note, q.why ? h('p', {}, q.why) : null, passageBox(concept, q.evidence, !ok));
      const go = button(state.queue.length > 1 || (repeatMissed && missed.length) ? 'Next question' : 'Continue', finish, 'main');
      show(actions, go, button('This question is wrong', () => {
        retireQuestion(concept, q.id);
        if (!again) { total.total -= 1; total.right -= item.ok ? 1 : 0; const i = missed.indexOf(q); if (i >= 0) missed.splice(i, 1); }
        app.save(); toast('Removed. You will not see it again and it does not count.'); finish();
      }, 'quiet'));
      go.focus({ preventScroll: true });
    }

    show(root, position(again), h('h3', { class: 'question' }, q.q), h('div', { class: 'options' }, buttons), note, actions);
    root.onkeydown = (e) => {
      const i = Number(e.key) - 1;
      if (i >= 0 && i < buttons.length && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) buttons[i].click();
    };
  }

  function openQuestion(item) {
    const { q } = item; const concept = conceptOf(q);
    app.openQuestion = { concept, question: q };
    openAnswer(app, root, { concept, question: q, today, head: position(false), onDone: (score) => {
      count(item, score >= app.harness.policy.openAnswerPass); finish();
    } });
  }
  next();
}

/** One written answer, compared with the key points. The student has the last word on each mark. */
export function openAnswer(app, root, { concept, question, today, head, onDone }) {
  const box = h('textarea', { rows: 7, 'aria-label': 'Your answer', placeholder: 'Write it the way you would say it out loud.' });
  const out = h('div', { class: 'feedback', role: 'status' });
  const check = button('Check my answer', async () => {
    const text = box.value.trim();
    if (!text) { box.focus(); return; }
    check.disabled = true; box.readOnly = true;
    show(out, h('p', {}, 'Comparing it with the key points…'));
    const g = await app.content.grade(question, text);
    if (!out.isConnected) return;
    if (g.by === 'rule') { show(out, h('p', {}, g.feedback)); check.disabled = false; box.readOnly = false; box.focus(); return; }
    app.openQuestion = null;
    concept.notes = [...(concept.notes || []), { day: today, text }].slice(-6);
    app.save();
    const marks = [...g.marks];
    const names = { yes: 'Covered', partly: 'Partly', no: 'Missing' };
    const rows = question.points.map((p, i) => {
      const row = h('li', { class: marks[i] }, h('p', {}, p));
      const set = h('div', { class: 'marks', role: 'group', 'aria-label': 'Change this mark' }, Object.keys(names).map((k) => h('button', {
        type: 'button', 'aria-pressed': String(marks[i] === k),
        onclick: (e) => { marks[i] = k; row.className = k; for (const b of set.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); },
      }, names[k])));
      row.append(set);
      return row;
    });
    show(out, g.feedback ? h('p', {}, g.feedback) : null,
      h('p', { class: 'aside' }, g.by === 'words'
        ? 'These marks only come from matching words. Read each point and set the mark yourself.'
        : 'The model can misjudge an answer. Change any mark you disagree with.'),
      h('ul', { class: 'points' }, rows), passageBox(concept),
      h('div', { class: 'actions' }, button('Continue', () => onDone(markScore(marks)), 'main')));
    actions.remove();
  }, 'main');
  const hint = button('Give me a hint', async () => {
    hint.disabled = true;
    const x = await app.content.hint(concept, question);
    if (out.isConnected && !box.readOnly) show(out, h('p', {}, h('strong', {}, 'Hint. '), x.text));
    hint.disabled = false;
  }, 'quiet');
  const actions = h('div', { class: 'actions' }, check, hint);
  show(root, head, h('h3', { class: 'question' }, question.q || question.question), box, actions, out);
  box.focus({ preventScroll: true });
}
