// Which models the tutor can use. Change versions and model names here.

// Pinned on purpose. A new WebLLM version can change which model files it needs,
// so test on your own computer before raising this number.
export const WEBLLM_URL = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm';

export const DEFAULT_BROWSER = '8b';
export const DEFAULT_OLLAMA = 'llama3.1:8b';

// There is no Llama 3.2 8B. The 8B model is from the 3.1 release.
export const BROWSER_MODELS = {
  '8b': {
    label: 'Llama 3.1 8B', size: 'about 4.5 GB', memory: 'about 5 GB of graphics memory (6 GB on some graphics chips)',
    f16: 'Llama-3.1-8B-Instruct-q4f16_1-MLC', f32: 'Llama-3.1-8B-Instruct-q4f32_1-MLC',
  },
  '3b': {
    label: 'Llama 3.2 3B', size: 'about 1.7 GB', memory: 'about 2.3 GB of graphics memory',
    f16: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', f32: 'Llama-3.2-3B-Instruct-q4f32_1-MLC',
  },
  '1b': {
    label: 'Llama 3.2 1B', size: 'about 0.7 GB', memory: 'about 1 GB of graphics memory',
    f16: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', f32: 'Llama-3.2-1B-Instruct-q4f32_1-MLC',
  },
};
