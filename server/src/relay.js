// The tutor's server. It takes one small writing task from the site, runs it on
// a large Llama model at Cloudflare, and sends the text back. It stores nothing
// and logs nothing a student wrote.
//
// The address is public, so it is kept narrow: it sets the system prompt
// itself, limits sizes, and limits how fast one visitor can ask.

export const DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const LIMITS = { bodyChars: 30000, userChars: 16000, schemaChars: 4000, maxTokens: 600 };

const reply = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

const origins = (env) => String(env.ALLOWED_ORIGINS || '').split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean);

async function sameText(a, b) {
  const digest = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Checks a request body. Returns { task } or { problem }. */
export function readTask(text) {
  if (text.length > LIMITS.bodyChars) return { problem: 'The request is too long.' };
  let b;
  try { b = JSON.parse(text); } catch { return { problem: 'The request is not valid JSON.' }; }
  if (!b || typeof b.user !== 'string' || !b.user.trim()) return { problem: 'The request has no text.' };
  if (b.user.length > LIMITS.userChars) return { problem: 'The text is too long.' };
  if (b.schema !== undefined) {
    if (!b.schema || b.schema.type !== 'object' || JSON.stringify(b.schema).length > LIMITS.schemaChars) return { problem: 'The schema is not usable.' };
  }
  const tokens = Number(b.maxTokens); const temperature = Number(b.temperature);
  return { task: {
    user: b.user, schema: b.schema, stream: b.stream === true && !b.schema,
    maxTokens: Number.isFinite(tokens) ? Math.min(LIMITS.maxTokens, Math.max(16, Math.round(tokens))) : 400,
    temperature: Number.isFinite(temperature) ? Math.min(1, Math.max(0, temperature)) : 0.3,
  } };
}

/** The model's text, whichever of Cloudflare's reply shapes it came in. */
export function textOf(result) {
  const r = result?.response ?? result?.choices?.[0]?.message?.content ?? '';
  return typeof r === 'string' ? r : JSON.stringify(r);
}

/** Turns a Cloudflare error into one the site knows how to handle. */
export function explain(error) {
  const m = String(error?.message || error);
  if (/\b4006\b|daily free allocation|neurons/i.test(m)) return [429, 'quota', 'The free allowance for today is used up.'];
  if (/JSON Mode couldn'?t be met|\b5025\b/i.test(m)) return [422, 'format', 'The model could not write in the format asked for.'];
  if (/capacity|\b3040\b|\b429\b|rate limit/i.test(m)) return [503, 'busy', 'The model is busy.'];
  return [502, 'failed', 'The model did not answer.'];
}

export async function handle(request, env, system) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin') || '';
  if (!origins(env).includes(origin)) return reply(403, { code: 'origin', message: 'This site is not allowed to use this server.' });
  const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code', 'Access-Control-Max-Age': '86400' } });
  }

  const model = env.MODEL || DEFAULT_MODEL;
  const known = (request.method === 'GET' && url.pathname === '/health') || (request.method === 'POST' && url.pathname === '/complete');
  if (!known) return reply(404, { code: 'path', message: 'Not found.' }, cors);

  // Limited before the code is checked, so nobody can guess codes quickly.
  const who = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (env.LIMITER && !(await env.LIMITER.limit({ key: who })).success) {
    return reply(429, { code: 'slow', message: 'Too many requests. Wait a minute.' }, { ...cors, 'Retry-After': '30' });
  }
  if (env.ACCESS_CODE && !(await sameText(request.headers.get('X-Access-Code') || '', env.ACCESS_CODE))) {
    return reply(401, { code: 'code', message: 'This server needs an access code.' }, cors);
  }
  if (url.pathname === '/health') return reply(200, { ok: true, model }, cors);

  const { task, problem } = readTask(await request.text());
  if (problem) return reply(400, { code: 'request', message: problem }, cors);
  try {
    const result = await env.AI.run(model, {
      messages: [{ role: 'system', content: system }, { role: 'user', content: task.user }],
      max_tokens: task.maxTokens, temperature: task.temperature,
      ...(task.schema ? { response_format: { type: 'json_schema', json_schema: task.schema } } : {}),
      ...(task.stream ? { stream: true } : {}),
    });
    if (task.stream && result instanceof ReadableStream) {
      return new Response(result, { headers: { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });
    }
    return reply(200, { text: textOf(result) }, cors);
  } catch (e) {
    const [status, code, message] = explain(e);
    // The message can hold no student text, so it is safe to log for the owner.
    if (code === 'failed') console.error('model error', String(e?.name || 'Error'));
    return reply(status, { code, message }, cors);
  }
}
