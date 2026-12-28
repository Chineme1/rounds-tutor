// A small MCP client. It talks to the built-in widget server directly, and to
// other people's servers over the web (the "Streamable HTTP" transport).

import { PROTOCOL } from './widgets.js';

export const UI_EXTENSION = 'io.modelcontextprotocol/ui';
export const UI_MIME = 'text/html;profile=mcp-app';

/** Reads the answer to one request from a server that replies with a stream. */
async function fromStream(res, id) {
  const text = await res.text();
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
    if (!data) continue;
    let m; try { m = JSON.parse(data); } catch { continue; }
    for (const x of [m].flat()) if (x.id === id && ('result' in x || 'error' in x)) return x;
  }
  throw new Error('The server ended its reply early.');
}

export function httpTransport(url, { fetcher = (...a) => fetch(...a), timeoutMs = 30000 } = {}) {
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('Use an address that starts with https://');
  let session = null; let version = null;
  return {
    set version(v) { version = v; },
    async send(message) {
      let res;
      try {
        res = await fetcher(u.href, {
          method: 'POST', body: JSON.stringify(message), signal: AbortSignal.timeout(timeoutMs), credentials: 'omit',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(session ? { 'Mcp-Session-Id': session } : {}), ...(version ? { 'MCP-Protocol-Version': version } : {}) },
        });
      } catch { throw new Error('Could not reach that server. It may be down, or it may not allow websites to use it.'); }
      session = res.headers.get('Mcp-Session-Id') || session;
      if (res.status === 401 || res.status === 403) throw new Error('That server needs a sign-in, which this tutor does not support.');
      if (message.id === undefined) return null;
      if (!res.ok) throw new Error(`That server answered with an error (${res.status}).`);
      return (res.headers.get('Content-Type') || '').includes('text/event-stream') ? fromStream(res, message.id) : res.json();
    },
  };
}

export const localTransport = (handle) => ({ send: (m) => handle(structuredClone(m)) });

export async function connect(transport) {
  let n = 0;
  const request = async (method, params) => {
    const r = await transport.send({ jsonrpc: '2.0', id: ++n, method, ...(params ? { params } : {}) });
    if (!r) throw new Error('The server did not answer.');
    if (r.error) throw new Error(r.error.message || 'The server refused the request.');
    return r.result;
  };
  const hello = await request('initialize', {
    protocolVersion: PROTOCOL, clientInfo: { name: 'rounds-tutor', version: '2.0.0' },
    capabilities: { extensions: { [UI_EXTENSION]: { mimeTypes: [UI_MIME] } } },
  });
  transport.version = hello.protocolVersion;
  await transport.send({ jsonrpc: '2.0', method: 'notifications/initialized' });

  const tools = []; let cursor;
  for (let page = 0; page < 10; page++) {
    const r = await request('tools/list', cursor ? { cursor } : undefined);
    tools.push(...(r.tools || [])); cursor = r.nextCursor;
    if (!cursor) break;
  }
  return {
    name: hello.serverInfo?.title || hello.serverInfo?.name || 'MCP server', tools, request,
    async call(name, args) {
      const r = await request('tools/call', { name, arguments: args });
      if (r.isError) throw new Error(r.content?.find((c) => c.type === 'text')?.text || 'The tool did not work.');
      return r;
    },
    /** The web page a tool wants shown, if it has one (MCP Apps). */
    async view(tool) {
      const uri = tool._meta?.ui?.resourceUri;
      if (!uri?.startsWith('ui://')) return null;
      const c = (await request('resources/read', { uri })).contents?.[0];
      if (!c || c.mimeType !== UI_MIME) return null;
      const html = c.text ?? new TextDecoder().decode(Uint8Array.from(atob(c.blob || ''), (x) => x.charCodeAt(0)));
      return { html, csp: c._meta?.ui?.csp || {} };
    },
  };
}
