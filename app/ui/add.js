// Adding material: drop or choose a file, paste notes, or name a topic.

import { pdfItemsToText } from '../core/ingest.js';
import { wordCount } from '../core/text.js';
import { button, h, show } from './dom.js';
import { icon } from './icons.js';
import { dialog, field, pill } from './parts.js';
import { checkPages, isPicture, MAX_PICTURES, openPicture, prepare, readPictures } from './pictures.js';

/** Camera and screenshot names say nothing useful. */
const niceName = (n) => { const t = (n || '').replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim(); return !t || /^(img|image|dsc|pxl|photo|screenshot|screen shot|unnamed)?[\s\d().apm:at]*$/i.test(t) || /^(screenshot|screen shot|img|pxl|dsc)\b/i.test(t) ? 'Notes from pictures' : t; };

const MAX_BYTES = 60 * 1024 * 1024;

async function readPdf(file) {
  const pdf = await import('../../vendor/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const task = pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
  const doc = await task.promise; const pages = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const { items } = await (await doc.getPage(i)).getTextContent();
      pages.push(items.filter((x) => 'str' in x).map((x) => ({ str: x.str, x: x.transform[4], y: x.transform[5], width: x.width, height: x.height || Math.abs(x.transform[3]) })));
    }
    const text = pdfItemsToText(pages);
    if (wordCount(text) >= 30 && wordCount(text) >= doc.numPages * 8) return { text };
    // Hardly any text means the pages are pictures of text, so treat them as pictures.
    const pictures = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PICTURES); i++) {
      const page = await doc.getPage(i); const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 1600 / Math.max(base.width, base.height) });
      const canvas = document.createElement('canvas'); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
      pictures.push(prepare(canvas, canvas.width, canvas.height));
    }
    return { pictures, left: doc.numPages - pictures.length };
  } finally { await task.destroy(); }
}

export async function readFile(file) {
  if (file.size > MAX_BYTES) throw new Error('That file is over 60 MB. Split it into chapters and add them one at a time.');
  const title = file.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ');
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return { title, ...await readPdf(file) };
  if (/\.(txt|md|markdown)$/i.test(file.name) || file.type.startsWith('text/')) return { title, text: await file.text() };
  throw new Error('Use a picture, PDF, .txt or .md file. For Word or slides, save a copy as PDF first.');
}

/** Finds an encyclopedia article, so a named topic still has a source to teach from. */
export async function lookUp(topic) {
  const api = async (p) => {
    const r = await fetch(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ format: 'json', origin: '*', action: 'query', ...p })}`).catch(() => null);
    if (!r?.ok) throw new Error('I could not reach Wikipedia. Try again in a moment, or upload your notes.');
    return r.json();
  };
  const hit = (await api({ list: 'search', srsearch: topic, srlimit: 1 })).query?.search?.[0];
  if (!hit) throw new Error(`I could not find an article about “${topic}”. Try a more common name, or upload your notes.`);
  const page = Object.values((await api({ prop: 'extracts', explaintext: 1, exsectionformat: 'wiki', pageids: hit.pageid })).query.pages)[0];
  if (!page?.extract) throw new Error('That article could not be read. Upload your notes instead.');
  return { title: page.title, text: page.extract, url: `https://en.wikipedia.org/?curid=${hit.pageid}`, topic: true };
}

/** Opens the "Add sources" window. onSource gets { title, text, url }. `first` is files dropped or pasted into the chat. */
export function addDialog(app, onSource, first = null) {
  dialog('Add sources', (body, close) => {
    const status = h('p', { class: 'aside', role: 'status' });
    const take = async (get) => {
      status.textContent = 'Reading…';
      try { await onSource(await get()); close(); } catch (e) { status.textContent = e.message; }
    };
    /** Reads pictures, then shows them beside the text for the student to check. */
    const pictures = async (list, title, problems) => {
      const { pages, problems: more } = await readPictures(app, list, (n, all) => { status.textContent = `Reading ${all === 1 ? 'your picture' : `picture ${Math.min(n + 1, all)} of ${all}`}…`; });
      problems.push(...more);
      if (!pages.length) throw new Error(problems.splice(0).join(' ') || 'I could not read anything in this picture.');
      checkPages(body, { title, pages, problems, onBack: home, zoom: (p) => app.zoom(p), onAdd: async (src) => { await onSource(src); close(); } });
    };
    const files = async (list) => {
      if (!list.length) return;
      status.textContent = 'Reading…';
      const problems = []; const shots = []; let title = '';
      for (const f of list) {
        try {
          if (isPicture(f)) { if (shots.length < MAX_PICTURES) { shots.push(await openPicture(f)); title ||= niceName(f.name); } else problems.push(`Only the first ${MAX_PICTURES} pictures were used.`); continue; }
          const src = await readFile(f);
          if (src.pictures) { shots.push(...src.pictures.slice(0, MAX_PICTURES - shots.length)); title ||= src.title; if (src.left > 0) problems.push(`${f.name} is a scan, so only its first ${MAX_PICTURES} pages were read.`); } else await onSource(src);
        } catch (e) { problems.push(`${f.name}: ${e.message}`); }
      }
      if (shots.length) { try { await pictures(shots, title, problems); return; } catch (e) { problems.push(e.message); } }
      if (problems.length) status.textContent = problems.join(' '); else close();
    };
    const picker = h('input', { type: 'file', multiple: true, accept: 'image/*,.pdf,.txt,.md,.markdown', class: 'hiddenfile', id: 'files', onchange: (e) => files([...e.target.files]) });
    const drop = h('label', { class: 'drop', htmlFor: 'files' }, icon('upload', 28), h('strong', {}, 'Choose files or drop them here'), h('span', { class: 'aside' }, 'Photos, screenshots, PDF, .txt or .md'));
    for (const n of ['dragover', 'dragenter']) drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.add('over'); });
    for (const n of ['dragleave', 'drop']) drop.addEventListener(n, () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); files([...e.dataTransfer.files]); });

    const home = () => show(body, picker, drop,
      h('div', { class: 'choices' }, pill('paste', 'Paste notes', paste), pill('globe', 'Look up a topic', topic)), status,
      app.usesServer() ? h('p', { class: 'aside' }, 'The sections you study, and any pictures you add, are sent to the tutor server. Do not add anything that shows patient information.') : null);
    const paste = () => {
      const name = h('input', { type: 'text', id: 'p-name', maxLength: 120, placeholder: 'For example, Renal lecture 3' }); const text = h('textarea', { id: 'p-text', rows: 10 });
      show(body, field('p-name', 'Title', name), field('p-text', 'Notes', text), status, h('div', { class: 'actions end' }, button('Back', home), button('Add', () => take(async () => ({ title: name.value.trim() || 'My notes', text: text.value })), 'main')));
      name.focus();
    };
    const topic = () => {
      const t = h('input', { type: 'text', id: 't-name', maxLength: 120, placeholder: 'For example, Acid–base homeostasis' });
      const go = () => { if (t.value.trim()) take(() => lookUp(t.value.trim())); };
      t.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      show(body, field('t-name', 'Topic', t, 'I look it up on Wikipedia and teach from the article. Your own course material is better when you have it.'), status, h('div', { class: 'actions end' }, button('Back', home), button('Add', go, 'main')));
      t.focus();
    };
    home();
    if (first?.length) files(first);
  }, { wide: true });
}
