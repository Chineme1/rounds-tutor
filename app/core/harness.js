// Loads the harness folder. Harness files are Markdown: a few "key: value"
// lines between --- marks, then sections that start with "## ".

export function parseHarnessFile(text) {
  const meta = {};
  let body = text.replace(/\r\n/g, '\n');
  const front = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (front) {
    for (const line of front[1].split('\n')) {
      const i = line.indexOf(':');
      if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    body = body.slice(front[0].length);
  }
  const sections = {};
  for (const part of body.split(/^## /m).slice(1)) {
    const nl = part.indexOf('\n');
    sections[part.slice(0, nl).trim()] = part.slice(nl + 1).trim();
  }
  let schema = null;
  const fenced = (sections.Schema || '').match(/```json\n([\s\S]*?)```/);
  if (fenced) schema = JSON.parse(fenced[1]);
  return { meta, sections, schema };
}

const list = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);

export function toTechnique({ meta, sections }) {
  const [a, b] = list(meta.prior || '2, 2').map(Number);
  return {
    id: meta.id, name: meta.name, role: meta.role, tool: meta.tool || null,
    levels: list(meta.levels).map(Number), types: list(meta.types),
    evidence: meta.evidence, prior: { a, b }, source: meta.source || '',
    what: sections['What it is'] || '', watch: sections['What to watch for'] || '',
    how: sections['How the tutor uses it'] || '',
  };
}

export function toWay({ meta, sections }) {
  const how = sections['How to do it'] || ''; const example = sections['Good example'] || '';
  return { id: meta.id, name: meta.name, types: list(meta.types), asks: list(meta.asks), source: meta.source || '', how, example, watch: sections['What to watch for'] || '', guide: `${how}\n\nGOOD EXAMPLE\n${example}` };
}

export function toTask({ meta, sections, schema }) {
  return {
    id: meta.id, name: meta.name, madeBy: meta.made_by || 'model',
    prompt: sections.Prompt || '', schema,
    what: sections['What it does'] || '', when: sections['When to use it'] || '',
    maxTokens: Number(meta.max_tokens) || 400,
    temperature: meta.temperature === undefined ? null : Number(meta.temperature),
  };
}

export function assemble({ policy, manifest, files, packs }) {
  const byId = (ids, dir, map) =>
    Object.fromEntries(ids.map((id) => [id, map(parseHarnessFile(files[`${dir}/${id}.md`]))]));
  return {
    policy, manifest, packs,
    system: parseHarnessFile(files['system/tutor.md']).sections.Prompt,
    tasks: byId(manifest.tasks, 'system/tasks', toTask),
    tools: byId(manifest.tools, 'tools', toTask),
    techniques: byId(manifest.techniques, 'teaching/techniques', toTechnique),
    ways: byId(manifest.ways, 'teaching/ways', toWay),
  };
}

export function harnessPaths(manifest) {
  return [
    'system/tutor.md',
    ...manifest.tasks.map((t) => `system/tasks/${t}.md`),
    ...manifest.tools.map((t) => `tools/${t}.md`),
    ...manifest.techniques.map((t) => `teaching/techniques/${t}.md`),
    ...manifest.ways.map((t) => `teaching/ways/${t}.md`),
  ];
}

/** readText(path) returns the text of a file inside harness/. */
export async function loadHarness(readText) {
  const [policy, manifest] = (await Promise.all([readText('policy.json'), readText('manifest.json')])).map(JSON.parse);
  const paths = harnessPaths(manifest);
  const texts = await Promise.all(paths.map(readText));
  const files = Object.fromEntries(paths.map((p, i) => [p, texts[i]]));
  const packs = (await Promise.all(manifest.packs.map((p) => readText(`concepts/${p}.json`)))).map(JSON.parse);
  return assemble({ policy, manifest, files, packs });
}

export function fill(template, vars) {
  return template
    .replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? '' : String(vars[k])))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
