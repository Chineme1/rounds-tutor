// Llama running inside the browser through WebGPU (WebLLM).

import { BROWSER_MODELS, WEBLLM_URL } from './config.js';
import { Queue } from './queue.js';

export async function checkGpu() {
  if (!('gpu' in navigator)) return { ok: false, why: 'This browser has no WebGPU. Use a current version of Chrome or Edge on a computer, or use Ollama.' };
  const adapter = await navigator.gpu.requestAdapter().catch(() => null);
  if (!adapter) return { ok: false, why: 'WebGPU is on, but the browser could not reach a graphics chip. Update your graphics driver, or use Ollama.' };
  return { ok: true, f16: adapter.features.has('shader-f16') };
}

export async function startBrowserModel(size, { contextTokens, timeoutSeconds, onProgress }) {
  const gpu = await checkGpu();
  if (!gpu.ok) throw new Error(gpu.why);
  const model = BROWSER_MODELS[size];
  const id = gpu.f16 ? model.f16 : model.f32;
  let lib;
  try { lib = await import(WEBLLM_URL); } catch { throw new Error('Could not load the model runner. Check your internet connection. The first start needs it.'); }

  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  const broken = new Promise((_, no) => { worker.onerror = () => no(new Error('The model runner stopped. Reload the page and try again.')); });
  broken.catch(() => {});
  let engine;
  try {
    engine = await Promise.race([broken, lib.CreateWebWorkerMLCEngine(worker, id,
      { initProgressCallback: (p) => onProgress?.({ fraction: p.progress, text: p.text }) }, { context_window_size: contextTokens })]);
  } catch (e) {
    worker.terminate();
    throw size === '1b' ? e : new Error(`${model.label} did not start. It needs ${model.memory}. Try a smaller model, or use Ollama. (${e.message})`);
  }

  const queue = new Queue();
  const call = (r, onToken) => queue.add(async () => {
    const request = {
      messages: [{ role: 'system', content: r.system }, { role: 'user', content: r.user }],
      temperature: r.temperature ?? 0.3, max_tokens: r.maxTokens, stream: true,
      ...(r.schema ? { response_format: { type: 'json_object', schema: JSON.stringify(r.schema) } } : {}),
    };
    let text = ''; let late = false;
    const timer = setTimeout(() => { late = true; engine.interruptGenerate(); }, timeoutSeconds * 1000);
    try {
      for await (const chunk of await engine.chat.completions.create(request)) {
        const t = chunk.choices[0]?.delta?.content || '';
        text += t; if (t) onToken?.(t);
      }
    } finally { clearTimeout(timer); }
    if (late) throw new Error('The model took too long.');
    return text;
  }, r.priority);

  return {
    name: model.label, where: 'in this browser',
    complete: (r) => call(r), stream: (r, onToken) => call(r, onToken),
    stop() { queue.clear(); worker.terminate(); },
  };
}

export async function deleteBrowserModel(size) {
  const lib = await import(WEBLLM_URL);
  for (const id of [BROWSER_MODELS[size].f16, BROWSER_MODELS[size].f32]) await lib.deleteModelAllInfoInCache(id);
}
