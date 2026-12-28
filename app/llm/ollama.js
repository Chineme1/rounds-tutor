// Llama running in Ollama on the student's own computer.

import { Queue } from './queue.js';

// Chrome asks the student before a public site may talk to their computer, and
// wants the request labeled. Browsers without the label reject it, so try without.
async function localFetch(url, init) {
  let last;
  for (const targetAddressSpace of ['loopback', 'local', undefined]) {
    try { return await fetch(url, targetAddressSpace ? { ...init, targetAddressSpace } : init); } catch (e) {
      if (e.name === 'AbortError' || e.name === 'TimeoutError') throw e;
      last = e;
    }
  }
  throw last;
}

const isNode = typeof window === 'undefined';
const request = isNode ? fetch : localFetch;

export async function startOllama({ url, model, contextTokens, timeoutSeconds }) {
  const base = url.replace(/\/+$/, '');
  if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(base)) throw new Error('The address must be on this computer, for example http://localhost:11434');
  let tags;
  try {
    const r = await request(`${base}/api/tags`, {});
    if (r.status === 403) throw Object.assign(new Error('origin'), { origin: true });
    if (!r.ok) throw new Error(`status ${r.status}`);
    tags = await r.json();
  } catch (e) {
    const origin = isNode ? '' : window.location.origin;
    throw new Error(e.origin || !isNode
      ? `Could not reach Ollama. Check that it is running, that OLLAMA_ORIGINS includes ${origin}, and that you allowed this site to connect to your computer.`
      : `Could not reach Ollama at ${base}.`);
  }
  const names = (tags.models || []).map((m) => m.name);
  if (!names.some((n) => n === model || n === `${model}:latest`)) throw new Error(`Ollama is running but does not have ${model}. In a terminal, run: ollama pull ${model}`);

  const queue = new Queue(); const stopper = new AbortController();
  const call = (r, onToken) => queue.add(async () => {
    const signal = AbortSignal.any([stopper.signal, AbortSignal.timeout(timeoutSeconds * 1000)]);
    const res = await request(`${base}/api/chat`, {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, stream: true, ...(r.schema ? { format: r.schema } : {}),
        messages: [{ role: 'system', content: r.system }, { role: 'user', content: r.user }],
        options: { temperature: r.temperature ?? 0.3, num_predict: r.maxTokens, num_ctx: contextTokens },
      }),
    });
    if (!res.ok) throw new Error(`Ollama answered with an error (${res.status}).`);
    let text = ''; let rest = '';
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      rest += value || '';
      const lines = rest.split('\n'); rest = done ? '' : lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const j = JSON.parse(line);
        if (j.error) throw new Error(j.error);
        const t = j.message?.content || '';
        text += t; if (t) onToken?.(t);
      }
      if (done) return text;
    }
  }, r.priority);

  return {
    name: model, where: 'in Ollama on this computer',
    complete: (r) => call(r), stream: (r, onToken) => call(r, onToken),
    stop() { queue.clear(); stopper.abort(); },
  };
}
