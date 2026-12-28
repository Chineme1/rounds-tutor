// Runs the model off the main thread so the page stays responsive.
import { WEBLLM_URL } from './config.js';

const handler = import(WEBLLM_URL).then((lib) => new lib.WebWorkerMLCEngineHandler());
// Messages can arrive before the library has loaded, so each one waits for it.
self.onmessage = (msg) => { handler.then((h) => h.onmessage(msg)); };
handler.catch((e) => { setTimeout(() => { throw e; }); });
