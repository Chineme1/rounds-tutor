import { readFile } from 'node:fs/promises';
import { loadHarness } from '../app/core/harness.js';

const root = new URL('../harness/', import.meta.url);
export const readHarness = () => loadHarness((path) => readFile(new URL(path, root), 'utf8'));
