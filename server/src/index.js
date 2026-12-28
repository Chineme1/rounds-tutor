import { SYSTEM_PROMPT } from './prompt.js';
import { handle } from './relay.js';

export default { fetch: (request, env) => handle(request, env, SYSTEM_PROMPT) };
