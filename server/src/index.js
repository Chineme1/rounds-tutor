import { IMAGE_PROMPT, SYSTEM_PROMPT } from './prompt.js';
import { handle } from './relay.js';

export default { fetch: (request, env) => handle(request, env, SYSTEM_PROMPT, IMAGE_PROMPT) };
