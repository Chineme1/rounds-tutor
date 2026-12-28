// Copies the tutor's rules into the server. Run it after editing harness/system/tutor.md or read_image.md,
// then deploy the server again. npm test fails if the two differ.
import { writeFile } from 'node:fs/promises';
import { readHarness } from './lib.mjs';

const { system, tasks } = await readHarness();
await writeFile(new URL('../server/src/prompt.js', import.meta.url),
  `// Made by "npm run sync" from harness/system/. Do not edit here.\nexport const SYSTEM_PROMPT = ${JSON.stringify(system)};\nexport const IMAGE_PROMPT = ${JSON.stringify(tasks.read_image.prompt)};\n`);
console.log('server/src/prompt.js is up to date.');
