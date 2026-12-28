// The first page: one card for each notebook.

import { dayNumber, dueReviews } from '../core/learner.js';
import { removeNotebook, scopeOf, signFor } from '../core/notebook.js';
import { h, plural, show } from './dom.js';
import { icon } from './icons.js';
import { ask, iconButton, menu } from './parts.js';

export function homePage(app, root) {
  const { learner } = app; const today = dayNumber(Date.now());
  const list = [...learner.notebooks].sort((a, b) => b.openedAt - a.openedAt);
  const due = list.reduce((n, nb) => n + dueReviews(scopeOf(learner, nb), today).length, 0);
  const card = (nb, i) => {
    const cs = scopeOf(learner, nb, { all: true }).concepts; const waiting = dueReviews(scopeOf(learner, nb), today).length;
    const done = cs.filter((c) => c.level > 2 || c.mastered).length;
    return h('li', { class: `nbcard hue${i % 5}` },
      h('a', { href: `#/n/${nb.id}` }, h('span', { class: 'sign', 'aria-hidden': 'true' }, signFor(nb.title)), h('strong', {}, nb.title),
        h('small', {}, cs.length ? `${plural(cs.length, 'section')}, ${done} learned` : 'Empty'), waiting ? h('span', { class: 'duetag' }, plural(waiting, 'review')) : null),
      menu(iconButton('more', `Options for ${nb.title}`, () => {}, 'small'), () => [['trash', 'Delete', () => ask('Delete this notebook?', `“${nb.title}”, its sources and your progress on them will be deleted. This cannot be undone.`, 'Delete', () => { if (app.session?.notebookId === nb.id) app.session = null; removeNotebook(learner, nb.id); app.save(); homePage(app, root); })]]));
  };
  show(root, h('header', { class: 'topbar' }, h('span', { class: 'brand' }, app.logo(), 'Rounds'), h('span', { class: 'grow' }), app.headTools({ home: true })),
    h('main', { class: 'home' }, h('h1', {}, learner.sessions.length ? 'Welcome back' : 'Learn anything, one step at a time'),
      h('p', { class: 'lead' }, due ? `You have ${plural(due, 'review')} waiting. A few minutes now saves you relearning later.` : 'Tell me what you want to learn or give me your notes. I plan the time, teach it and test you.'),
      h('ul', { class: 'nbgrid' }, h('li', { class: 'nbcard new' }, h('button', { type: 'button', onclick: () => app.newNotebook() }, h('span', { class: 'plusdot' }, icon('plus', 26)), h('strong', {}, 'New notebook'))), list.map(card))),
    h('footer', { class: 'foot' }, 'For studying only, not medical advice. The tutor can be wrong, so check it against your course material. Built with Llama.'));
}
