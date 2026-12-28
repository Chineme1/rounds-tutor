// Llama running on the tutor's server. Nothing is downloaded.

import { Queue } from './queue.js';

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** When the free allowance starts again (midnight UTC), in the student's own time. */
export function resetTime(now = new Date()) {
  const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

const MESSAGES = {
  origin: () => 'The tutor server does not recognize this site. Its owner needs to add this address to ALLOWED_ORIGINS.',
  code: () => 'The tutor server needs an access code. Enter it in Setup.',
  quota: () => `Llama has used up today’s shared allowance. It starts again at ${resetTime()}. Until then you can keep studying without it.`,
  gone: () => 'Cloudflare no longer offers the model this needs. The owner of this tutor needs to choose another one in server/wrangler.jsonc.',
  picture: () => 'The server could not accept this picture. Try a smaller one, or save it as a JPG.',
  slow: () => 'Too many requests in a short time. Wait a minute and try again.',
};

function failure(code) { return Object.assign(new Error((MESSAGES[code] || (() => 'The tutor server did not answer.'))()), { code }); }

async function readError(res) {
  const body = await res.json().catch(() => ({}));
  return failure(body.code || 'failed');
}

/** Reads a streamed reply, one "data:" line at a time. */
async function readStream(body, onToken) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let text = ''; let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    rest += value || '';
    const lines = rest.split('\n'); rest = done ? '' : lines.pop();
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (!data || data === '[DONE]') continue;
      let j; try { j = JSON.parse(data); } catch { continue; }
      const t = j.response ?? j.choices?.[0]?.delta?.content ?? '';
      if (t) { text += t; onToken?.(String(t)); }
    }
    if (done) return text;
  }
}

/** onTrouble is called once if the server stops being usable during a session. */
export async function startServer({ url, code = '', timeoutSeconds, onTrouble, headers = {}, retryMs = 8000 }) {
  const base = url.replace(/\/+$/, '');
  const auth = { ...headers, ...(code ? { 'X-Access-Code': code } : {}) };
  const res = await fetch(`${base}/health`, { headers: auth, signal: AbortSignal.timeout(20000) }).catch(() => { throw failure('failed'); });
  if (!res.ok) throw await readError(res);
  const { model, vision } = await res.json();

  const queue = new Queue(3); const stopper = new AbortController();
  let dead = null;

  const send = async (r, onToken) => {
    const res2 = await fetch(`${base}/${r.image ? 'see' : 'complete'}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...auth },
      signal: AbortSignal.any([stopper.signal, AbortSignal.timeout(timeoutSeconds * 1000)]),
      // The server adds the tutor's rules itself, so they are not sent.
      body: JSON.stringify(r.image ? { image: r.image } : { user: r.user, schema: r.schema, maxTokens: r.maxTokens, temperature: r.temperature, stream: !!onToken }),
    });
    if (!res2.ok) throw await readError(res2);
    if ((res2.headers.get('Content-Type') || '').includes('text/event-stream')) return readStream(res2.body, onToken);
    const { text, cut } = await res2.json();
    if (r.image) return { text: text || '', cut: !!cut };
    if (text) onToken?.(text);
    return text;
  };

  const call = (r, onToken) => queue.add(async () => {
    for (let attempt = 0; ; attempt++) {
      if (dead) throw dead;
      try { return await send(r, onToken); } catch (e) {
        if (e.code === 'format') return ''; // counts as a bad reply, so the caller tries again
        if (e.code === 'quota' || e.code === 'code' || e.code === 'origin') {
          if (!dead) { dead = e; onTrouble?.(e.message); }
          throw e;
        }
        if ((e.code === 'slow' || e.code === 'busy') && attempt < 2) { await pause(retryMs * (attempt + 1)); continue; }
        throw e.code ? e : failure('failed');
      }
    }
  }, r.priority);

  const label = /llama-(\d\.\d)-(\d+b)/i.exec(model || '');
  return {
    name: label ? `Llama ${label[1]} ${label[2].toUpperCase()}` : 'Llama', where: 'on the tutor server',
    complete: (r) => call(r), stream: (r, onToken) => call(r, onToken),
    // Older servers do not say they can read pictures, so the site does not offer it.
    see: vision ? (r) => call({ image: r.image, priority: r.priority }) : null,
    stop() { queue.clear(); stopper.abort(); },
  };
}
