// Shows a widget page from someone else's MCP server (the MCP Apps extension).
// The page is a stranger's code, so it runs in a sealed frame: it cannot read
// this site, the student's record, or cookies, and it can only load from
// addresses its server declared.

const PROTOCOL = '2026-01-26';
const origins = (list) => (Array.isArray(list) ? list : []).filter((x) => /^https:\/\/[a-z0-9*.-]+(:\d+)?$/i.test(x)).slice(0, 10).join(' ');

export function sealed(html, csp = {}) {
  const res = origins(csp.resourceDomains); const net = origins(csp.connectDomains);
  const policy = [`default-src 'none'`, `script-src 'unsafe-inline' ${res}`, `style-src 'unsafe-inline' ${res}`, `img-src data: blob: ${res}`,
    `font-src data: ${res}`, `media-src data: blob: ${res}`, `connect-src ${net || "'none'"}`, `form-action 'none'`, `base-uri 'none'`].join('; ');
  // First thing in the file, so it applies before any of the page's own code.
  return `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${policy}">${html.replace(/^\s*<!doctype[^>]*>/i, '')}`;
}

export function viewFrame({ html, csp }, { args, result, title }) {
  const frame = document.createElement('iframe');
  frame.title = title; frame.className = 'mcpview'; frame.setAttribute('sandbox', 'allow-scripts'); frame.referrerPolicy = 'no-referrer';
  frame.srcdoc = sealed(html, csp);
  const post = (m) => frame.contentWindow?.postMessage({ jsonrpc: '2.0', ...m }, '*');
  const listen = (e) => {
    if (e.source !== frame.contentWindow) { if (!frame.isConnected && frame.dataset.shown) removeEventListener('message', listen); return; }
    frame.dataset.shown = '1';
    const m = e.data;
    if (!m || m.jsonrpc !== '2.0') return;
    if (m.method === 'ui/initialize') {
      post({ id: m.id, result: {
        protocolVersion: PROTOCOL, hostInfo: { name: 'rounds-tutor', version: '2.0.0' }, hostCapabilities: {},
        hostContext: { theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', displayMode: 'inline', locale: navigator.language },
      } });
    } else if (m.method === 'ui/notifications/initialized') {
      post({ method: 'ui/notifications/tool-input', params: { arguments: args } });
      post({ method: 'ui/notifications/tool-result', params: result });
    } else if (m.method === 'ui/notifications/size-changed') {
      const y = Number(m.params?.height);
      if (y > 0) frame.style.height = `${Math.min(900, Math.max(120, y))}px`;
    } else if (m.id !== undefined && m.method) {
      // Opening links, sending messages and calling more tools are not offered.
      post({ id: m.id, error: { code: -32601, message: 'Not supported here' } });
    }
  };
  addEventListener('message', listen);
  return frame;
}
