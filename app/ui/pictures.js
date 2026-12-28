// Reading pictures: shrink them, send them to the vision model, and let the
// student check the result against the picture before it becomes a source.

import { button, h, plural, show } from './dom.js';
import { field } from './parts.js';

export const MAX_PICTURES = 20;
const SEND = { edge: 1600, chars: 1_200_000 }; const KEEP = { edge: 1100, quality: 0.72 };

export const isPicture = (file) => file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name || '');

function shrink(source, width, height, edge, quality) {
  const k = Math.min(1, edge / Math.max(width, height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(width * k)); c.height = Math.max(1, Math.round(height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

/** Two copies: one to read, one smaller to keep. Redrawing also drops hidden data such as where a photo was taken. */
export function prepare(source, width, height) {
  let send; for (const q of [0.85, 0.7, 0.5, 0.35]) { send = shrink(source, width, height, SEND.edge, q); if (send.length <= SEND.chars) break; }
  return { send, keep: shrink(source, width, height, KEEP.edge, KEEP.quality) };
}

export async function openPicture(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error(/\.hei[cf]$/i.test(file.name) ? 'Your browser cannot open HEIC photos. Save it as a JPG first, or take a screenshot of it.' : 'This picture could not be opened. Try saving it as a PNG or JPG.');
  try { return prepare(bmp, bmp.width, bmp.height); } finally { bmp.close(); }
}

/** Reads each picture. Returns { pages: [{ text, picture }], problems }. */
export async function readPictures(app, pictures, onProgress) {
  const see = app.llm?.see;
  if (!see) {
    throw new Error(app.llm?.where === 'on the tutor server' ? 'Your tutor server cannot read pictures yet. Its owner needs to deploy the new version. The README shows how.'
      : 'Reading pictures needs Llama on the tutor server. Turn it on in Settings, or type the notes in.');
  }
  const pages = []; const problems = []; let done = 0;
  onProgress(0, pictures.length);
  await Promise.all(pictures.map(async (p, i) => {
    try {
      const r = await see({ image: p.send, priority: 4 }); const text = r.text.trim();
      if (r.cut) problems.push(`Picture ${i + 1} has too much text to read at once, so the end is missing. Take two closer photos of it.`);
      if (!text || /^NOTHING\.?$/i.test(text)) problems.push(`I found nothing to study in picture ${i + 1}.`);
      else pages[i] = { text, picture: p.keep };
    } catch (e) { problems.push(`Picture ${i + 1}: ${e.message}`); }
    onProgress(++done, pictures.length);
  }));
  return { pages: pages.filter(Boolean), problems };
}

/** A sentence with a hole in it must not be taught or turned into a question. */
export const withoutUnclear = (t) => t.replace(/(?:[^.!?\n]|[.!?](?!\s))*\[unclear\](?:[^.!?\n]|[.!?](?!\s))*[.!?]?/gi, '').replace(/^#+\s*$/gm, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

/** The student compares each picture with what was read, and can fix it. */
export function checkPages(root, { title, pages, problems = [], onAdd, onBack, zoom }) {
  const name = h('input', { type: 'text', id: 'pic-name', value: title, maxLength: 120 });
  const status = h('p', { class: 'aside', role: 'status' }, problems.join(' '));
  const boxes = pages.map((p, i) => h('textarea', { rows: 12, value: p.text, 'aria-label': `Text from picture ${i + 1}` }));
  const unclear = pages.reduce((n, p) => n + (p.text.match(/\[unclear\]/gi) || []).length, 0);
  const add = button('Looks right, add it', async () => {
    const kept = pages.map((p, i) => ({ ...p, text: withoutUnclear(boxes[i].value) })).filter((p) => p.text);
    if (!kept.length) { status.textContent = 'There is no text left to add.'; return; }
    add.disabled = true;
    try { await onAdd({ title: name.value.trim() || title, pages: kept }); } catch (e) { status.textContent = e.message; add.disabled = false; }
  }, 'main');
  show(root,
    h('p', {}, 'Here is what I read. Compare it with your picture and fix any mistakes, especially numbers, names and arrows. I will teach from this text.', unclear ? ` I could not read ${plural(unclear, 'spot')}, marked [unclear]. Type in what belongs there, or I will leave those sentences out.` : ''),
    field('pic-name', 'Title', name),
    pages.map((p, i) => h('div', { class: 'checkpage' }, h('button', { type: 'button', class: 'lessonpic', 'aria-label': `Open picture ${i + 1} larger`, onclick: () => zoom(p.picture) }, h('img', { src: p.picture, alt: `Your picture ${i + 1}` })), boxes[i])),
    status, h('div', { class: 'actions end' }, button('Back', onBack), add));
}
