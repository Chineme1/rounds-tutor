// The right panel: today's plan, and the widgets made from the sources.

import { partLeft } from '../core/conductor.js';
import { dayNumber, getConcept } from '../core/learner.js';
import { scopeOf } from '../core/notebook.js';
import { clockText, makeAgenda } from '../core/timeplan.js';
import { hash } from '../core/text.js';
import { button, h, plural, show, toast } from './dom.js';
import { icon } from './icons.js';
import { iconButton, menu } from './parts.js';
import { drawWidget, look } from './widgets.js';

const TILES = ['flashcards', 'quiz', 'mind_map', 'study_guide', 'match_pairs', 'worked_example', 'order_steps', 'compare_table'];
const SHORT = { match_pairs: 'Matching game', order_steps: 'Order the steps', compare_table: 'Compare', worked_example: 'Worked case' };

export function studioPanel(app, root) {
  const nb = app.nb; let opened = null; let about = 'all'; const making = [];

  const hide = () => iconButton('right', 'Hide studio', () => app.collapse('studio', true), 'railbtn');

  function planCard() {
    const s = app.session?.notebookId === nb.id ? app.session : null;
    if (s) {
      const parts = [...s.done.map((d) => ({ ...d, over: true })), ...(s.item ? [{ conceptId: s.item.conceptId, now: true }] : []), ...s.queue];
      return h('div', { class: 'today' }, h('div', { class: 'todayhead' }, h('h3', {}, 'Now studying'), h('span', { class: 'todaytime' })),
        h('ol', { class: 'planlist' }, parts.map((p) => h('li', { class: p.over ? 'over' : p.now ? 'now' : '' }, h('span', { class: 'tick' }, p.over ? icon('check', 14) : null), h('span', {}, getConcept(app.learner, p.conceptId)?.title || ''), p.kind === 'review' ? h('small', {}, 'review') : null))));
    }
    const scope = scopeOf(app.learner, nb);
    if (!scope.concepts.length) return null;
    const a = makeAgenda(scope, app.harness.policy, dayNumber(Date.now()), { wanted: nb.minutes || null });
    const learned = scope.concepts.filter((c) => c.level > 2 || c.mastered).length;
    return h('div', { class: 'today' }, h('div', { class: 'todayhead' }, h('h3', {}, a.parts.length ? 'Today’s plan' : 'All caught up'), a.parts.length ? h('span', { class: 'todaytime' }, `${a.minutes} min`) : null),
      a.parts.length ? h('ol', { class: 'planlist' }, a.parts.map((p) => h('li', {}, h('span', { class: 'tick' }), h('span', {}, p.title, h('small', {}, p.kind === 'review' ? 'Review' : `Level ${p.level}, ${app.harness.policy.levels[p.level].name}`)), h('small', {}, `${p.minutes} min`)))) : h('p', {}, 'Nothing is due today. Coming back later is part of how it sticks.'),
      h('div', { class: 'learned' }, h('progress', { max: scope.concepts.length, value: learned, 'aria-label': 'Sections learned' }), h('small', {}, `${learned} of ${scope.concepts.length} sections learned`)),
      a.parts.length ? button('Start', () => app.startStudy(), 'main full') : null);
  }

  async function make(toolId, target = about) {
    const scope = scopeOf(app.learner, nb).concepts.filter((c) => !c.skip);
    const concepts = target === 'all' ? scope : scope.filter((c) => c.id === target);
    const tool = app.harness.tools[toolId];
    if (!concepts.length) { toast('Add a source first.'); return null; }
    if (making.some((m) => m.tool === toolId)) return null;
    const job = { tool: toolId, name: tool.name }; making.unshift(job); draw();
    try {
      const made = await app.content.widget(toolId, concepts, target === 'all' ? nb.title : concepts[0].title);
      if (!made) throw new Error(app.llm ? `I could not make a good ${tool.name.toLowerCase()} from this material. Try another section.` : `I need Llama to make a ${tool.name.toLowerCase()} for this material. Turn it on in Settings.`);
      const result = await app.mcp.call(toolId, made.args);
      return keep({ tool: toolId, title: `${tool.name}: ${made.title}`, conceptId: made.conceptId, data: result.structuredContent });
    } catch (e) { toast(e.message); return null; } finally { making.splice(making.indexOf(job), 1); app.save(); if (app.nb === nb) draw(); }
  }

  function keep(item) {
    const full = { id: `it-${hash(item.title + Date.now() + Math.random())}`, at: Date.now(), ...item };
    nb.items.unshift(full); app.save(); if (!opened) draw();
    return full;
  }

  /** A tool from another server. The model fills in its arguments from the current section. */
  async function makeExternal(server, tool) {
    const scope = scopeOf(app.learner, nb).concepts; const c = scope.find((x) => x.id === about) || scope[0];
    if (!c) { toast('Add a source first.'); return; }
    if (!app.llm) { toast('Turn on Llama in Settings to use this.'); return; }
    const job = { tool: `${server.url}#${tool.name}`, name: tool.title || tool.name }; making.unshift(job); draw();
    try {
      const args = await app.content.argumentsFor(tool, c);
      if (!args) throw new Error('Llama could not fill in this tool.');
      const result = await server.client.call(tool.name, args); const view = await server.client.view(tool).catch(() => null);
      open(keep({ tool: tool.name, server: server.name, title: `${job.name}: ${c.title}`, data: { args, result, view } }).id);
    } catch (e) { toast(e.message); } finally { making.splice(making.indexOf(job), 1); if (app.nb === nb && !opened) draw(); }
  }

  function open(id) {
    opened = nb.items.find((x) => x.id === id) || null;
    app.collapse('studio', false); app.widen(!!opened);
    if (!opened) { draw(); return; }
    const body = h('div', { class: 'panelbody widget' });
    const back = () => { opened = null; app.openQuestion = null; app.widen(false); draw(); };
    show(root, h('div', { class: 'panelhead' }, iconButton('back', 'Back to studio', back), h('h2', { class: 'clip', title: opened.title }, opened.title), hide()), body);
    drawWidget(app, body, opened, back);
  }

  function draw() {
    if (opened) return;
    const scope = scopeOf(app.learner, nb).concepts;
    if (about !== 'all' && !scope.some((c) => c.id === about)) about = 'all';
    const ready = scope.length > 0;
    const tile = (id) => { const [ic, hue] = look(id); return h('button', { type: 'button', class: `toolbtn ${hue}`, disabled: !ready, onclick: () => make(id) }, icon(ic), h('span', {}, SHORT[id] || app.harness.tools[id].name)); };
    show(root, h('div', { class: 'panelhead' }, h('h2', {}, 'Studio'), hide()),
      h('div', { class: 'panelbody' }, planCard(),
        h('div', { class: 'make' }, h('h3', {}, 'Make something to study with'),
          scope.length > 1 ? h('select', { 'aria-label': 'What it should be about', onchange: (e) => { about = e.target.value; } }, h('option', { value: 'all', selected: about === 'all' }, 'About everything here'), scope.map((c) => h('option', { value: c.id, selected: about === c.id }, c.title))) : null,
          h('div', { class: 'tools' }, TILES.map(tile), app.servers.flatMap((sv) => sv.client.tools.map((t) => h('button', { type: 'button', class: 'toolbtn teal', disabled: !ready, title: `${t.description || ''} (${sv.name})`, onclick: () => makeExternal(sv, t) }, icon('plug'), h('span', {}, t.title || t.name)))))),
        h('ul', { class: 'items' }, making.map((m) => h('li', { class: 'making' }, h('span', { class: 'spinner' }), h('span', {}, `Making ${m.name.toLowerCase()}…`))),
          nb.items.map((x) => { const [ic, hue] = look(x.server ? '' : x.tool); return h('li', {},
            h('button', { type: 'button', class: 'itemopen', onclick: () => open(x.id) }, h('span', { class: `itemicon ${hue}` }, icon(ic, 18)), h('span', {}, x.title, h('small', {}, x.score ? `Score ${x.score}` : new Date(x.at).toLocaleDateString([], { month: 'short', day: 'numeric' })))),
            menu(iconButton('more', `Options for ${x.title}`, () => {}, 'small'), () => [['trash', 'Delete', () => { nb.items = nb.items.filter((y) => y !== x); app.save(); draw(); }]])); }))));
    tick();
  }

  function tick() {
    const el = root.querySelector('.today .todaytime'); const s = app.session;
    if (!el || s?.notebookId !== nb.id) return;
    const left = partLeft(s);
    el.textContent = left === null ? '' : left >= 0 ? clockText(left) : `${clockText(-left)} over`;
    el.classList.toggle('late', left !== null && left < 0);
  }

  draw();
  return { refresh: draw, tick, open, make, keep, note: (title, text) => keep({ tool: 'note', title, data: { text } }), summary: () => plural(nb.items.length, 'item') };
}
