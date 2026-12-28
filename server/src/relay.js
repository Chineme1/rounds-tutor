// The tutor's server. It takes one small writing task from the site, runs it on
// a large Llama model at Cloudflare, and sends the text back. It stores nothing
// and logs nothing a student wrote.
//
// The address is public, so it is kept narrow: it sets the system prompt
// itself, limits sizes, and limits how fast one visitor can ask.

export const DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const DEFAULT_VISION = '@cf/meta/llama-4-scout-17b-16e-instruct';
export const LIMITS = { imageChars: 1400000, imageTokens: 2500, bodyChars: 30000, userChars: 16000, schemaChars: 4000, maxTokens: 600 };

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

/** Checks a request to read a picture. Only pictures sent in the request are accepted, never web addresses. */
export function readPicture(text) {
  if (text.length > LIMITS.imageChars + 200) return { problem: 'The picture is too large.' };
  let b;
  try { b = JSON.parse(text); } catch { return { problem: 'The request is not valid JSON.' }; }
  if (typeof b?.image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]{40}/.test(b.image)) return { problem: 'The picture must be a JPEG, PNG or WebP file.' };
  return { image: b.image };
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
  if (/\b(5028|5016|5007|410)\b|deprecated|no such model/i.test(m)) return [502, 'gone', 'This model is no longer offered, or its license has not been accepted.'];
  if (/JSON Mode couldn'?t be met|\b5025\b/i.test(m)) return [422, 'format', 'The model could not write in the format asked for.'];
  if (/capacity|\b3040\b|\b429\b|rate limit/i.test(m)) return [503, 'busy', 'The model is busy.'];
  return [502, 'failed', 'The model did not answer.'];
}

export async function handle(request, env, system, imagePrompt = '') {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin') || '';
  if (!origins(env).includes(origin)) return reply(403, { code: 'origin', message: 'This site is not allowed to use this server.' });
  const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code', 'Access-Control-Max-Age': '86400' } });
  }

  const model = env.MODEL || DEFAULT_MODEL;
  const vision = env.VISION_MODEL || DEFAULT_VISION;
  const known = (request.method === 'GET' && url.pathname === '/health') || (request.method === 'POST' && ['/complete', '/see'].includes(url.pathname));
  if (!known) return reply(404, { code: 'path', message: 'Not found.' }, cors);

  // Limited before the code is checked, so nobody can guess codes quickly.
  const who = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (env.LIMITER && !(await env.LIMITER.limit({ key: who })).success) {
    return reply(429, { code: 'slow', message: 'Too many requests. Wait a minute.' }, { ...cors, 'Retry-After': '30' });
  }
  if (env.ACCESS_CODE && !(await sameText(request.headers.get('X-Access-Code') || '', env.ACCESS_CODE))) {
    return reply(401, { code: 'code', message: 'This server needs an access code.' }, cors);
  }
  if (url.pathname === '/health') return reply(200, { ok: true, model, vision }, cors);

  const failed = (e) => {
    const [status, code, message] = explain(e);
    // Only the kind of error is logged, never what the student sent.
    if (code === 'failed') console.error('model error', String(e?.name || 'Error'));
    return reply(status, { code, message }, cors);
  };

  if (url.pathname === '/see') {
    const { image, problem } = readPicture(await request.text());
    if (problem) return reply(400, { code: 'picture', message: problem }, cors);
    try {
      const result = await env.AI.run(vision, {
        messages: [{ role: 'user', content: [{ type: 'text', text: imagePrompt }, { type: 'image_url', image_url: { url: image } }] }],
        max_tokens: LIMITS.imageTokens, temperature: 0,
      });
      // A full page can be longer than the reply may be. Say so, so the end is not lost in silence.
      const cut = result?.usage?.completion_tokens >= LIMITS.imageTokens || result?.choices?.[0]?.finish_reason === 'length';
      return reply(200, { text: textOf(result), cut }, cors);
    } catch (e) { return failed(e); }
  }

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
  } catch (e) { return failed(e); }
}
