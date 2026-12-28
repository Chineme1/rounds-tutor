// Shared interface pieces: icon buttons, menus, dialogs, the timer ring, cited text.

import { button, h, s, show } from './dom.js';
import { icon } from './icons.js';

export const iconButton = (name, label, onclick, kind = '', props = {}) =>
  h('button', { type: 'button', class: `iconbtn ${kind}`.trim(), 'aria-label': label, title: label, onclick, ...props }, icon(name));

export const pill = (name, label, onclick, kind = '', props = {}) =>
  h('button', { type: 'button', class: `btn ${kind}`.trim(), onclick, ...props }, name ? icon(name, 18) : null, h('span', {}, label));

/** A button that opens a short list. items() returns [icon, label, action] rows, made fresh each time. */
export function menu(trigger, items) {
  const list = h('div', { class: 'menulist', role: 'menu', hidden: true });
  const wrap = h('div', { class: 'menu' }, trigger, list);
  const close = () => { list.hidden = true; trigger.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', outside, true); };
  const outside = (e) => { if (!wrap.contains(e.target)) close(); };
  trigger.setAttribute('aria-haspopup', 'menu'); trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!list.hidden) { close(); return; }
    show(list, items().filter(Boolean).map(([name, label, act, on]) => h('button', { type: 'button', role: 'menuitem', class: on ? 'on' : '', onclick: () => { close(); trigger.focus(); act(); } }, icon(name, 18), label)));
    list.hidden = false; trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    list.querySelector('button')?.focus({ preventScroll: true }); list.scrollIntoView({ block: 'nearest' });
  });
  wrap.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    const all = [...list.querySelectorAll('button')]; const i = all.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.stopPropagation(); close(); trigger.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus(); }
  });
  return wrap;
}

export function dialog(title, fillIn, { wide = false } = {}) {
  const box = h('dialog', { class: wide ? 'wide' : '' }); const body = h('div', { class: 'dialogbody' });
  const close = () => box.close();
  box.append(h('div', { class: 'dialoghead' }, h('h2', {}, title), iconButton('x', 'Close', close)), body);
  box.addEventListener('close', () => box.remove());
  box.addEventListener('pointerdown', (e) => { if (e.target === box) close(); });
  document.body.append(box); fillIn(body, close); box.showModal();
  return { close, body };
}

export function ask(title, text, yes, act) {
  dialog(title, (body, close) => show(body, h('p', {}, text), h('div', { class: 'actions end' }, button('Cancel', close), button(yes, () => { close(); act(); }, 'main'))));
}

/** A ring that empties as time passes. share is 0 to 1 of the time left. */
export function ring(size = 22) {
  const r = 9; const around = 2 * Math.PI * r;
  const arc = s('circle', { cx: 12, cy: 12, r, class: 'arc', 'stroke-dasharray': around, transform: 'rotate(-90 12 12)' });
  const el = s('svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'ring', 'aria-hidden': 'true' }, s('circle', { cx: 12, cy: 12, r, class: 'track' }), arc);
  return { el, set: (share) => arc.setAttribute('stroke-dashoffset', around * (1 - Math.min(1, Math.max(0, share)))) };
}

/** Links can come from a restored backup, so only web addresses are followed. */
const safeLink = (u) => (/^https:\/\//.test(u) ? u : '#');

/** Says which outside pages were used. */
export const outside = (from) => (from?.length ? h('p', { class: 'aside from' }, 'I also used ', from.map((f, i) => [i ? (i === from.length - 1 ? ' and ' : ', ') : '', h('a', { href: safeLink(f.url), target: '_blank', rel: 'noopener noreferrer' }, `“${f.title}” on ${f.site}`)]), ' (CC BY-SA). These are not your course material, so if they differ, go with your course.') : null);

/** Lines of [{ t, c, f }]: text, citation number, and whether it is doubtful. */
export function citedText(app, lines, cites) {
  return lines.map((line) => h('p', {}, line.map(({ t, c, f }) => [
    f ? h('span', { class: 'unsure', title: 'Not clearly in your source' }, t) : t,
    c && cites[c - 1].url ? h('a', { class: 'cite', href: safeLink(cites[c - 1].url), target: '_blank', rel: 'noopener noreferrer', title: `${cites[c - 1].site}: ${cites[c - 1].quote}`, 'aria-label': `Source ${c}, ${cites[c - 1].site}` }, String(c))
      : c ? h('button', { type: 'button', class: 'cite', title: cites[c - 1].quote, 'aria-label': `Source ${c}`, onclick: () => app.openSource(cites[c - 1].conceptId, cites[c - 1].quote) }, String(c)) : null, ' ',
  ])));
}

export const field = (id, label, el, note) => h('div', { class: 'field' }, h('label', { htmlFor: id }, label), el, note ? h('p', { class: 'aside' }, note) : null);
