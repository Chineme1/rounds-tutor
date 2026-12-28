// The built-in widget server. It speaks the Model Context Protocol (MCP), the
// same language Claude and other assistants use for tools. Each file in
// harness/tools that has a schema becomes one MCP tool. The tutor fills in the
// arguments and calls the tool, and this server checks them and returns a widget.

import { schemaErrors } from '../core/schema.js';

export const PROTOCOL = '2025-11-25';

const summary = (tool, a) => `${tool.name}: ${a.title || a.center || 'ready'}`;

export function createWidgetServer(tools) {
  const list = Object.values(tools).filter((t) => t.schema).map((t) => ({
    name: t.id, title: t.name, description: [t.what, t.when].filter(Boolean).join(' '),
    inputSchema: { ...t.schema, properties: { title: { type: 'string' }, ...t.schema.properties } },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }));

  const methods = {
    initialize: () => ({ protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'rounds-widgets', version: '2.0.0' } }),
    ping: () => ({}),
    'tools/list': () => ({ tools: list }),
    'tools/call': ({ name, arguments: args = {} }) => {
      const tool = tools[name];
      if (!tool?.schema) throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
      const problems = schemaErrors(tool.schema, args);
      if (problems.length) return { isError: true, content: [{ type: 'text', text: `Not usable: ${problems.slice(0, 3).join('; ')}` }] };
      return { content: [{ type: 'text', text: summary(tool, args) }], structuredContent: args };
    },
  };

  return async function handle(message) {
    if (message.id === undefined) return null; // a notification
    const run = methods[message.method];
    if (!run) return { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `Unknown method: ${message.method}` } };
    try { return { jsonrpc: '2.0', id: message.id, result: run(message.params || {}) }; } catch (e) {
      return { jsonrpc: '2.0', id: message.id, error: { code: e.code || -32603, message: e.message } };
    }
  };
}
