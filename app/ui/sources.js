// The left panel: the student's sources, and a reader that opens them.

import { dayNumber, removeSource } from '../core/learner.js';
import { sourcesOf } from '../core/notebook.js';
import { h, inDays, plural, show } from './dom.js';
import { icon } from './icons.js';
import { ask, iconButton, menu, pill } from './parts.js';

const today = () => dayNumber(Date.now());

export function describe(c, policy) {
  if (c.skip) return 'Skipped';
  if (c.firstDay === null) return 'Not started';
  const level = c.mastered ? 'Mastered' : `Level ${c.level}, ${policy.levels[c.level].name}`;
  return `${level}. Review ${c.dueDay <= today() ? 'due' : inDays(c.dueDay - today())}`;
}

/** Four short bars, one for each level passed. */
export function levelBars(c) {
  const passed = c.mastered ? 4 : c.level - 1;
  return h('span', { class: `bars${c.dueDay !== null && c.dueDay <= today() ? ' due' : ''}`, 'aria-hidden': 'true' }, [1, 2, 3, 4].map((n) => h('i', { class: n <= passed ? 'on' : '' })));
}

export function sourcesPanel(app, root) {
  const nb = app.nb; const { learner, harness } = app; const { policy } = harness;
  let open = new Set(sourcesOf(learner, nb).length === 1 ? sourcesOf(learner, nb).map((s) => s.id) : []);

  const conceptsOf = (src) => learner.concepts.filter((c) => c.sourceId === src.id);

  function list() {
    const sources = sourcesOf(learner, nb);
    show(root, h('div', { class: 'panelhead' }, h('h2', {}, 'Sources'), iconButton('left', 'Hide sources', () => app.collapse('sources', true), 'railbtn')),
      h('div', { class: 'panelbody' },
        pill('plus', 'Add sources', () => app.addSources(), 'wide'),
        sources.length ? h('ul', { class: 'sources' }, sources.map(row)) : h('div', { class: 'emptypanel' }, icon('file', 28), h('p', {}, 'Your notes and articles will show up here.'))));
  }

  function row(src) {
    const cs = conceptsOf(src); const isOpen = open.has(src.id);
    const started = cs.filter((c) => c.firstDay !== null).length;
    return h('li', {},
      h('div', { class: 'sourcerow' },
        h('button', { type: 'button', class: 'sourcename', 'aria-expanded': String(isOpen), onclick: () => { if (isOpen) open.delete(src.id); else open.add(src.id); list(); } },
          h('span', { class: `srcicon ${src.url ? 'web' : ''}` }, icon(src.url ? 'globe' : 'file', 18)),
          h('span', {}, h('strong', {}, src.title), h('small', {}, `${plural(cs.length, 'section')}${started ? `, ${started} started` : ''}`))),
        menu(iconButton('more', `Options for ${src.title}`, () => {}, 'small'), () => [
          ['book', 'Read it', () => app.openSource(cs[0]?.id)],
          ['trash', 'Remove', () => ask('Remove this source?', `“${src.title}” and your progress on it will be deleted. This cannot be undone.`, 'Remove', () => { app.dropSession(cs.map((c) => c.id)); removeSource(learner, src.id); app.save(); app.refresh(); app.chat.replan(); })],
        ]),
        h('input', { type: 'checkbox', checked: !src.off, 'aria-label': `Use ${src.title}`, title: 'Use this source for chat and lessons', onchange: (e) => { src.off = !e.target.checked; app.save(); app.refresh(); app.chat.replan(); } })),
      isOpen ? h('ol', { class: 'sections' }, cs.map((c) => h('li', { class: c.skip ? 'skipped' : '' },
        h('button', { type: 'button', onclick: () => app.openSource(c.id) }, levelBars(c), h('span', {}, c.title, h('small', {}, describe(c, policy)))),
        menu(iconButton('more', `Options for ${c.title}`, () => {}, 'small'), () => [
          ['play', 'Study this now', () => app.chat.offer({ only: c.id })],
          ['book', 'Read it', () => app.openSource(c.id)],
          [c.skip ? 'plus' : 'x', c.skip ? 'Put it back in the plan' : 'Leave it out of the plan', () => { c.skip = !c.skip; app.save(); app.refresh(); app.chat.replan(); }],
        ])))) : null);
  }

  function reader(conceptId, quote) {
    const at = learner.concepts.find((c) => c.id === conceptId); const src = at && learner.sources.find((s) => s.id === at.sourceId);
    if (!src) return;
    let target = null;
    const text = conceptsOf(src).map((c) => {
      const head = h('h3', {}, c.title); if (c.id === conceptId) target = head;
      return [head, c.passage.split(/\n\n+/).map((p) => {
        const i = c.id === conceptId && quote ? p.indexOf(quote) : -1;
        if (i < 0) return h('p', {}, p);
        const m = h('mark', {}, quote); target = m;
        return h('p', {}, p.slice(0, i), m, p.slice(i + quote.length));
      })];
    });
    show(root, h('div', { class: 'panelhead' }, iconButton('back', 'Back to sources', list), h('h2', { class: 'clip' }, src.title), iconButton('left', 'Hide sources', () => app.collapse('sources', true), 'railbtn')),
      h('div', { class: 'panelbody readertext', tabIndex: 0 },
        src.note ? h('p', { class: 'aside' }, src.note) : null,
        src.pictures?.length ? h('div', { class: 'pictures' }, src.pictures.map((p, i) => h('button', { type: 'button', 'aria-label': `Open picture ${i + 1}`, onclick: () => app.zoom(p) }, h('img', { src: p, alt: `Picture ${i + 1} of ${src.title}`, loading: 'lazy' })))) : null,
        src.url ? h('p', { class: 'aside' }, 'From ', h('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer' }, 'Wikipedia'), ', shared under CC BY-SA 4.0.') : null, text));
    target?.scrollIntoView({ block: quote ? 'center' : 'start' });
  }

  list();
  return { refresh: list, read: reader, expand: (id) => { open = new Set([id]); list(); } };
}
