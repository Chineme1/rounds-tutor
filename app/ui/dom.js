// Builds page elements. Text always goes in as text, never as HTML, so nothing
// in a student's file or in the model's reply can run as code.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list' && k !== 'form') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, children);
  return el;
}

export function add(el, children) {
  for (const c of [children].flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== undefined && v !== null) el.setAttribute(k, v);
  }
  return add(el, children);
}

export const show = (el, ...children) => { el.replaceChildren(); return add(el, children); };

let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text; el.className = 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, 5000);
}

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const button = (label, onclick, kind = '', props = {}) => h('button', { type: 'button', class: `btn ${kind}`.trim(), onclick, ...props }, label);

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function inDays(n) {
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
}

export const videoUrl = (title) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title.replace(/\(part \d+\)/, '')} explained`)}`;
