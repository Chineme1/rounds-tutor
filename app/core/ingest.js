// Turns raw material into sections a student can learn one at a time.
// Splitting is done by code, because a long document does not fit in the
// model's memory (about 4,000 tokens, prompt included).

import { contentWords, hash, splitSentences, wordCount } from './text.js';

const SKIP = /^(references|bibliography|further reading|see also|external links|notes|sources|citations|acknowledg|index|table of contents|contents|footnotes)\b/i;

export function headingOf(line, prev, next) {
  const t = line.trim();
  let m;
  if ((m = t.match(/^#{1,6}\s+(.+?)#*$/))) return m[1].trim();
  if ((m = t.match(/^={2,6}\s*(.+?)\s*={2,6}$/))) return m[1].trim();
  if (!t || t.length > 80 || /[.;,:!?]$/.test(t) || /^[-*•]/.test(t)) return null;
  if ((m = t.match(/^(?:chapter|section|unit)?\s*\d+(?:\.\d+)*[.)]?\s+([A-Z].+)$/i)) && wordCount(t) <= 10) return m[1].trim();
  const alone = !(prev || '').trim() && (next !== undefined);
  if (alone && wordCount(t) <= 8 && /^[A-Z]/.test(t) && !(next || '').trim()) return t;
  if (wordCount(t) <= 8 && t.length > 3 && t === t.toUpperCase() && /[A-Z]{3}/.test(t)) return t[0] + t.slice(1).toLowerCase();
  return null;
}

export function cleanText(raw) {
  return String(raw)
    .replace(/\r\n?/g, '\n')
    .replace(/\u00ad/g, '')
    .replace(/([a-z])-\n([a-z])/g, '$1$2')
    .replace(/[ \t\u00a0]+/g, ' ')
    .split('\n').map((l) => l.trim())
    .filter((l) => !/^(page\s*)?\d{1,4}(\s*(of|\/)\s*\d+)?$/i.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function toParagraphs(lines) {
  return lines.join('\n').split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*(?=[-*•])/g, '\n').replace(/\n(?![-*•])/g, ' ').trim()).filter(Boolean);
}

/** Splits one paragraph that is too long to be a section by itself. */
function splitLong(p, target) {
  const out = []; let cur = '';
  for (const s of splitSentences(p)) {
    if (cur && wordCount(cur) + wordCount(s) > target) { out.push(cur); cur = ''; }
    cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) out.push(cur);
  // One "sentence" can still be huge (tables, no punctuation). Cut by words.
  return out.flatMap((x) => {
    const w = x.split(' ');
    if (w.length <= target * 1.5) return [x];
    return Array.from({ length: Math.ceil(w.length / target) }, (_, i) => w.slice(i * target, (i + 1) * target).join(' '));
  });
}

export function sectionize(raw, { title = 'My notes', size }) {
  const lines = cleanText(raw).split('\n');
  const blocks = [{ title: null, lines: [] }];
  lines.forEach((line, i) => {
    const h = headingOf(line, lines[i - 1], lines[i + 1]);
    if (h) blocks.push({ title: h, lines: [] });
    else blocks[blocks.length - 1].lines.push(line);
  });

  // Text before the first heading introduces the whole document, so it takes the document's title.
  if (blocks.length > 1) blocks[0].title = title;

  const sections = [];
  for (const b of blocks) {
    if (b.title && SKIP.test(b.title)) continue;
    const paras = toParagraphs(b.lines).flatMap((p) => (wordCount(p) > size.max ? splitLong(p, size.target) : [p]));
    let cur = [];
    const flush = () => {
      if (cur.length) sections.push({ title: b.title, passage: cur.join('\n\n') });
      cur = [];
    };
    for (const p of paras) {
      const n = wordCount(cur.join(' '));
      if (cur.length && (n + wordCount(p) > size.max || n >= size.target)) flush();
      cur.push(p);
    }
    flush();
  }

  // Join sections too short to teach from with the one before, or the one after if there is none.
  const merged = [];
  for (const s of sections) {
    const prev = merged[merged.length - 1];
    const short = wordCount(s.passage) < size.min || (prev && wordCount(prev.passage) < size.min);
    if (prev && short && wordCount(prev.passage) + wordCount(s.passage) <= size.max) {
      prev.passage += `\n\n${s.title && s.title !== prev.title ? `${s.title}. ` : ''}${s.passage}`;
      prev.title ||= s.title;
    } else merged.push({ ...s });
  }

  const kept = merged.filter((s) => wordCount(s.passage) >= Math.min(25, size.min));
  const count = {}; const total = {};
  kept.forEach((s) => { s.title ||= guessTitle(s.passage, title, kept.length); total[s.title] = (total[s.title] || 0) + 1; });
  return kept.map((s) => {
    count[s.title] = (count[s.title] || 0) + 1;
    const t = total[s.title] > 1 ? `${s.title} (part ${count[s.title]})` : s.title;
    return { id: `${hash(t)}-${hash(s.passage)}`, title: t, passage: s.passage };
  });
}

/**
 * Sections from a set of pictures. Each section remembers its picture, so the
 * lesson can show it. A page with only a few words joins the one before it.
 */
export function sectionizePages(pages, { title, size }) {
  const joined = [];
  for (const p of pages) {
    const last = joined[joined.length - 1];
    if (last && (wordCount(p.text) < size.min || wordCount(last.text) < size.min)) last.text += `\n\n${p.text}`;
    else joined.push({ ...p });
  }
  return joined.flatMap((p, i) => sectionize(p.text, { title: joined.length > 1 ? `${title}, page ${i + 1}` : title, size })
    .map((s) => ({ ...s, pictureIndex: pages.findIndex((x) => x.picture === p.picture) })));
}

function guessTitle(passage, fallback, count) {
  if (count === 1) return fallback;
  const words = splitSentences(passage)[0].split(' ');
  return words.length <= 9 ? words.join(' ').replace(/[.:]$/, '') : `${words.slice(0, 8).join(' ').replace(/[,;:]$/, '')}…`;
}

/** Best guess at the kind of material when no model is running. */
export function guessType(passage) {
  const t = passage.toLowerCase();
  const n = (re) => (t.match(re) || []).length;
  const score = {
    process: n(/\b(then|next|after|when|leads? to|triggers?|converts?|causes?|releases?|follows?|begins?|finally)\b/g),
    comparison: n(/\b(whereas|unlike|compared|in contrast|differs?|versus|vs|however|than)\b/g) * 1.8,
    structure: n(/\b(consists?|composed|located|layers?|contains?|lies|surrounds?|divided|parts?)\b/g) * 1.4,
    quantity: n(/[=×÷]|\b(equals?|divided by|multiplied|ratio|formula)\b/g) * 1.8,
  };
  const [type, v] = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return v >= 3 ? type : 'idea';
}

/** The sentences that carry the most of the passage's own vocabulary. */
export function keySentences(passage, n = 4) {
  const freq = {};
  for (const w of contentWords(passage)) freq[w] = (freq[w] || 0) + 1;
  return splitSentences(passage)
    .map((s, i) => {
      const w = [...new Set(contentWords(s))]; const len = wordCount(s);
      const base = w.reduce((a, x) => a + Math.min(freq[x], 4), 0) / Math.sqrt(w.length || 1);
      const penalty = (len < 7 || len > 38 ? 0.4 : 1) * (/^(This|These|It|They|Such|However)\b/.test(s) ? 0.6 : 1);
      return { s, i, v: base * penalty };
    })
    .sort((a, b) => b.v - a.v).slice(0, n).sort((a, b) => a.i - b.i).map((x) => x.s);
}

/** Lines of a PDF page, with bigger type marked as a heading. */
export function pdfItemsToText(pages) {
  const heights = pages.flat().filter((i) => i.str.trim()).map((i) => Math.round(i.height * 10) / 10).sort((a, b) => a - b);
  const body = heights[Math.floor(heights.length / 2)] || 10;
  return pages.map((items) => {
    const lines = []; let cur = null;
    for (const it of items) {
      if (!it.str) continue;
      if (!cur || Math.abs(it.y - cur.y) > Math.max(2, it.height * 0.5)) {
        cur = { y: it.y, h: it.height, text: '' , end: null };
        lines.push(cur);
      }
      const gap = cur.end !== null && it.x - cur.end > it.height * 0.15 && !/\s$/.test(cur.text) && !/^\s/.test(it.str);
      cur.text += (gap ? ' ' : '') + it.str;
      cur.end = it.x + it.width;
      if (it.str.trim()) cur.h = Math.max(cur.h, it.height);
    }
    const out = [];
    lines.filter((l) => l.text.trim()).forEach((l, i, all) => {
      const prev = all[i - 1];
      const big = l.h > body * 1.15 && wordCount(l.text) <= 14;
      if (prev && (Math.abs(prev.y - l.y) > body * 1.9 || big)) out.push('');
      out.push(big ? `# ${l.text.trim()}` : l.text.trim());
      if (big) out.push('');
    });
    return out.join('\n');
  }).join('\n\n');
}
