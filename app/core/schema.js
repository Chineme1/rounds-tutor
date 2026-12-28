// A small JSON Schema checker covering only the keywords the harness uses.

export function schemaErrors(schema, value, path = 'reply') {
  const errs = [];
  const t = schema.type;
  if (t === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [`${path} is not an object`];
    for (const k of schema.required || []) if (!(k in value)) errs.push(`"${k}" is missing`);
    for (const [k, s] of Object.entries(schema.properties || {})) if (k in value) errs.push(...schemaErrors(s, value[k], k));
  } else if (t === 'array') {
    if (!Array.isArray(value)) return [`"${path}" is not a list`];
    if (schema.minItems && value.length < schema.minItems) errs.push(`"${path}" needs at least ${schema.minItems} items`);
    if (schema.maxItems && value.length > schema.maxItems) errs.push(`"${path}" has more than ${schema.maxItems} items`);
    value.forEach((v) => errs.push(...schemaErrors(schema.items || {}, v, `item in ${path}`)));
  } else if (t === 'number' || t === 'integer') {
    if (typeof value !== 'number') return [`"${path}" is not a number`];
  } else if (t === 'boolean') {
    if (typeof value !== 'boolean') return [`"${path}" is not true or false`];
  } else if (t === 'string') {
    if (typeof value !== 'string') return [`"${path}" is not text`];
    const n = value.trim().length;
    if (schema.enum && !schema.enum.includes(value)) errs.push(`"${path}" must be one of ${schema.enum.join(', ')}`);
    if (schema.minLength && n < schema.minLength) errs.push(`"${path}" is too short`);
    if (schema.maxLength && n > schema.maxLength) errs.push(`"${path}" is too long`);
  }
  return errs;
}

/** Keeps only the keywords every runtime can turn into a grammar. Lengths and counts are checked afterwards. */
export function portable(schema) {
  const out = { type: schema.type };
  if (schema.enum) out.enum = schema.enum;
  if (schema.properties) out.properties = Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, portable(v)]));
  if (schema.required) out.required = schema.required;
  if (schema.items) out.items = portable(schema.items);
  return out;
}

export function parseJson(text) {
  const s = String(text).replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '');
  const i = s.indexOf('{'); const j = s.lastIndexOf('}');
  if (i < 0 || j <= i) return null;
  try { return JSON.parse(s.slice(i, j + 1)); } catch { return null; }
}
