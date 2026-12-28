// One screen for each practice tool. The data comes from harness/tools (made by
// the model or a pack author). The behavior is here, so a model can never
// produce a broken tool, only fill one in.

import { shuffle } from '../core/text.js';
import { button, h, show } from './dom.js';
import { openAnswer } from './questions.js';

const think = (label) => h('textarea', { rows: 3, 'aria-label': label, placeholder: label });

function orderSteps(app, root, { data, done }) {
  let order = shuffle(data.steps.map((_, i) => i));
  if (order.every((v, i) => v === i)) order.reverse();
  const list = h('ol', { class: 'steps' });
  const status = h('p', { class: 'aside', role: 'status' });
  const draw = (focus) => {
    show(list, order.map((id, i) => h('li', {}, h('span', {}, data.steps[id]), h('div', { class: 'move' },
      h('button', { type: 'button', disabled: i === 0, 'aria-label': `Move up: ${data.steps[id]}`, onclick: () => swap(i, -1) }, '↑'),
      h('button', { type: 'button', disabled: i === order.length - 1, 'aria-label': `Move down: ${data.steps[id]}`, onclick: () => swap(i, 1) }, '↓')))));
    if (focus) {
      const b = list.children[focus.i].querySelectorAll('button');
      (b[focus.d < 0 ? 0 : 1].disabled ? b[focus.d < 0 ? 1 : 0] : b[focus.d < 0 ? 0 : 1]).focus();
    }
  };
  const swap = (i, d) => { [order[i], order[i + d]] = [order[i + d], order[i]]; draw({ i: i + d, d }); };
  let tries = 0;
  const check = button('Check the order', () => {
    tries++;
    const right = order.filter((v, i) => v === i).length;
    if (right === order.length || tries >= 3) {
      order = data.steps.map((_, i) => i);
      show(list, order.map((id) => h('li', { class: 'fixed' }, h('span', {}, data.steps[id]))));
      status.textContent = right === order.length ? 'That is the right order.' : 'Here is the right order. Say why each step leads to the next.';
      show(actions, button('Continue', () => done(), 'main'));
    } else {
      [...list.children].forEach((li, i) => li.classList.toggle('ok', order[i] === i));
      status.textContent = `${right} of ${order.length} are in the right place. Move the others.`;
    }
  }, 'main');
  const actions = h('div', { class: 'actions' }, check);
  draw();
  show(root, h('p', {}, 'Put these in the order they happen.'), list, status, actions);
}

function compareTable(app, root, { data, done }) {
  let hidden = data.rows.length;
  const go = button('Continue', () => done(), 'main', { disabled: true });
  const cell = (text, hide) => {
    const td = h('td', {});
    if (!hide) { td.append(text); return td; }
    td.append(h('button', { type: 'button', class: 'reveal', onclick: () => { show(td, text); td.className = 'shown'; if (--hidden === 0) go.disabled = false; } }, 'Say it, then show'));
    return td;
  };
  show(root, h('p', {}, 'Fill each gap in your head or out loud before you uncover it.'),
    h('div', { class: 'scroll' }, h('table', { class: 'compare' },
      h('thead', {}, h('tr', {}, h('td', {}), h('th', { scope: 'col' }, data.a), h('th', { scope: 'col' }, data.b))),
      h('tbody', {}, data.rows.map((r, i) => h('tr', {}, h('th', { scope: 'row' }, r.feature), cell(r.a, i % 2 === 1), cell(r.b, i % 2 === 0)))))),
    h('div', { class: 'actions' }, go));
}

function analogyCard(app, root, { data, done }) {
  const box = think('Where does this comparison stop working?');
  const out = h('div', { class: 'feedback', role: 'status' });
  const actions = h('div', { class: 'actions' }, button('Show the answer', () => {
    show(out, h('p', {}, data.breaks)); show(actions, button('Continue', () => done(), 'main'));
  }, 'main'));
  show(root, h('p', { class: 'lead' }, data.analogy),
    h('dl', { class: 'pairs' }, data.pairs.map((p) => h('div', {}, h('dt', {}, p.real), h('dd', {}, p.like)))),
    h('p', {}, 'Every comparison breaks somewhere. Where does this one?'), box, out, actions);
}

function workedExample(app, root, { data, done }) {
  let shown = 0;
  const steps = h('ol', { class: 'worked' });
  const area = h('div', {});
  const draw = () => {
    if (shown < data.steps.length) {
      show(area, h('div', { class: 'actions' }, button(shown ? 'Show the next step' : 'Show the first step', () => { steps.append(h('li', {}, data.steps[shown++])); draw(); }, 'main')));
      return;
    }
    const box = think('What do you conclude?');
    const out = h('div', { class: 'feedback', role: 'status' });
    const actions = h('div', { class: 'actions' }, button('Compare with the answer', () => {
      show(out, h('p', {}, data.answer)); show(actions, button('Continue', () => done(), 'main'));
    }, 'main'));
    show(area, h('p', {}, 'The last step is yours.'), box, out, actions);
  };
  show(root, h('p', { class: 'lead' }, data.problem), h('p', { class: 'aside' }, 'Before each step, try to say what comes next.'), steps, area);
  draw();
}

function whyChain(app, root, { data, done }) {
  let i = 0;
  const past = h('ol', { class: 'worked' }); const area = h('div', {});
  const draw = () => {
    const link = data.links[i];
    const box = think('Because…');
    const out = h('div', { class: 'feedback', role: 'status' });
    const actions = h('div', { class: 'actions' }, button('Show the reason', () => {
      show(out, h('p', {}, link.why));
      const last = i === data.links.length - 1;
      show(actions, button(last ? 'Continue' : 'Next one', () => {
        if (last) { done(); return; }
        past.append(h('li', {}, link.fact, ' ', h('span', { class: 'reason' }, link.why))); i++; draw();
      }, 'main'));
    }, 'main'));
    show(area, h('h3', { class: 'question' }, link.fact), h('p', {}, 'Why is that true?'), box, out, actions);
  };
  show(root, past, area);
  draw();
}

function explainBack(app, root, { concept, data, today, done }) {
  openAnswer(app, root, { concept, question: { ...data, q: data.question, kind: 'open' }, today, head: null, onDone: () => done() });
}

export const ACTIVITIES = {
  order_steps: orderSteps, compare_table: compareTable, analogy_card: analogyCard,
  worked_example: workedExample, why_chain: whyChain, explain_back: explainBack,
};
