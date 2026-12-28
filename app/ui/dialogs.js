// The Settings and Progress windows.

import { openMisses, dayNumber } from '../core/learner.js';
import { techniqueReport } from '../core/selector.js';
import { checkImport, toNotes } from '../core/store.js';
import { BROWSER_MODELS } from '../llm/config.js';
import { button, download, h, plural, show, toast } from './dom.js';
import { ask, dialog, field, iconButton } from './parts.js';
import { describe, levelBars } from './sources.js';

export function progressDialog(app) {
  const { learner, harness } = app; const t = dayNumber(Date.now());
  const week = learner.sessions.filter((x) => x.day > t - 7); const sum = (k) => week.reduce((n, x) => n + x[k], 0);
  const misses = learner.concepts.flatMap((c) => openMisses(c).map((m) => ({ ...m, title: c.title }))).sort((a, b) => b.count - a.count);
  const started = learner.concepts.filter((c) => c.firstDay !== null); const report = techniqueReport(learner, harness.techniques, harness.policy);
  const pace = learner.pace || 1;
  dialog('Your progress', (body) => show(body,
    h('div', { class: 'stats' }, [[sum('minutes'), 'minutes this week'], [week.length, 'sessions this week'], [sum('tries') ? `${Math.round((sum('right') / sum('tries')) * 100)}%` : '0', sum('tries') ? 'right on the first try' : 'questions answered'], [started.length, 'sections started']].map(([n, l]) => h('div', {}, h('strong', {}, String(n)), h('span', {}, l)))),
    Math.abs(pace - 1) >= 0.1 ? h('p', {}, `You usually take ${pace > 1 ? 'more' : 'less'} time than average, so I plan about ${Math.round(Math.abs(pace - 1) * 100)}% ${pace > 1 ? 'more' : 'less'} for each part.`) : null,
    h('h3', {}, 'Sections'), started.length ? h('ul', { class: 'progresslist' }, started.map((c) => h('li', {}, levelBars(c), h('span', {}, c.title, h('small', {}, describe(c, harness.policy)))))) : h('p', {}, 'Nothing started yet.'),
    h('h3', {}, 'Still missing'), misses.length ? h('ul', { class: 'plain' }, misses.slice(0, 15).map((m) => h('li', {}, m.q, h('small', {}, ` ${m.title}`)))) : h('p', {}, 'Nothing right now.'),
    h('h3', {}, 'What works for you'), h('p', {}, 'I try different ways to practice and check what you still remember on a later day. The ones that work come up more. A few results are mostly luck, so I wait before showing a number.'),
    h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Way to practice', 'Used', 'Remembered later'].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, report.map((r) => h('tr', {}, h('th', { scope: 'row' }, r.name), h('td', {}, String(r.lessons)), h('td', {}, r.enough ? `${Math.round(r.remembered * 100)}% of ${r.reviews}` : `Needs ${plural(r.needed, 'more review')}`)))))),
    h('div', { class: 'actions' }, button('Download my notes', () => download('rounds-notes.md', toNotes(learner, harness, report, t), 'text/markdown')))), { wide: true });
}

export function settingsDialog(app) {
  const { learner } = app; const p = learner.prefs;
  dialog('Settings', (body) => {
    const status = h('p', { class: 'enginestatus', role: 'status' }); const bar = h('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Download progress' });
    app.onEngine = () => {
      if (!body.isConnected) { app.onEngine = null; return; }
      const e = app.engineState; status.textContent = e.text; status.className = `enginestatus ${e.kind}`;
      bar.hidden = e.kind !== 'busy' || e.fraction === undefined; if (e.fraction !== undefined) bar.value = e.fraction;
      for (const b of body.querySelectorAll('[data-engine]')) b.disabled = e.kind === 'busy';
    };
    const start = (engine) => { p.engine = engine; app.save(); app.startEngine(); };
    const text = (id, key, extra = {}) => h('input', { type: 'text', id, value: p[key] || '', autocomplete: 'off', ...extra, onchange: (e) => { p[key] = e.target.value.trim(); app.save(); } });
    const number = (id, label, key, min, max) => field(id, label, h('input', { type: 'number', id, min, max, value: p[key], onchange: (e) => { const v = Math.min(max, Math.max(min, Math.round(Number(e.target.value)) || p[key])); p[key] = v; e.target.value = v; app.save(); app.refresh(); } }));
    const needs = h('p', { class: 'aside' }); const showNeeds = () => { needs.textContent = `Needs ${BROWSER_MODELS[p.browserModel].memory}.`; }; showNeeds();
    const check = (label, key) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p[key] !== false, onchange: (e) => { p[key] = e.target.checked; app.save(); } }), label);

    const servers = h('div', {});
    const drawServers = (note = '') => {
      const url = h('input', { type: 'url', id: 'mcp', placeholder: 'https://example.com/mcp' }); const msg = h('p', { class: 'aside', role: 'status' }, note);
      show(servers, h('ul', { class: 'serverlist' }, h('li', {}, h('span', {}, 'Built-in widgets', h('small', {}, plural(app.mcp.tools.length, 'tool')))),
        (p.mcpServers || []).map((u) => { const on = app.servers.find((s) => s.url === u); return h('li', {}, h('span', {}, on ? on.name : u, h('small', {}, on ? plural(on.client.tools.length, 'tool') : 'Not connected')), iconButton('trash', `Remove ${on?.name || u}`, () => { app.removeServer(u); drawServers(); }, 'small')); })),
      field('mcp', 'Add a server', url, 'Its tools show up as buttons in the Studio. When you use one, text from the section you are studying is sent to that server, so only add servers you trust.'), msg,
      h('div', { class: 'actions' }, button('Connect', async () => { if (!url.value.trim()) return; msg.textContent = 'Connecting…'; try { const s = await app.addServer(url.value.trim()); drawServers(`Connected to ${s.name}.`); } catch (e) { msg.textContent = e.message; } })));
    };
    drawServers();

    show(body, h('section', {}, h('h3', {}, 'Llama'), status, bar,
      app.serverUrl ? [h('p', { class: 'aside' }, 'Runs on the tutor server, so nothing is downloaded. The section you are studying, what you type and any pictures you add are sent there. This tutor does not store them there.'), field('code', 'Access code (only if you were given one)', text('code', 'serverCode', { maxLength: 100 })), h('div', { class: 'actions' }, button('Connect', () => start('server'), 'main', { 'data-engine': true }), button('Turn off', () => { p.engine = 'none'; app.save(); app.stopEngine(); }))]
        : h('p', {}, 'No server is set up for this site yet. The README shows how to add one.'),
      h('details', { open: p.engine === 'browser' || p.engine === 'ollama' }, h('summary', {}, 'Run a model on this computer instead'),
        field('size', 'In this browser', h('select', { id: 'size', onchange: (e) => { p.browserModel = e.target.value; showNeeds(); app.save(); } }, Object.entries(BROWSER_MODELS).map(([k, m]) => h('option', { value: k, selected: p.browserModel === k }, `${m.label} (${m.size})`)))), needs,
        h('div', { class: 'actions' }, button('Download and start', () => start('browser'), '', { 'data-engine': true }), button('Delete the download', () => app.deleteModel(), '', { 'data-engine': true })),
        field('ourl', 'In Ollama: address', text('ourl', 'ollamaUrl')), field('omodel', 'Model name', text('omodel', 'ollamaModel'), `Allow this site first: set OLLAMA_ORIGINS=${location.origin} and restart Ollama.`), h('div', { class: 'actions' }, button('Connect to Ollama', () => start('ollama'), '', { 'data-engine': true })))),
    h('section', {}, h('h3', {}, 'Study sessions'), h('div', { class: 'row' }, number('goal', 'Usual session (minutes)', 'goalMinutes', 10, 180), number('work', 'Work before a break', 'workMinutes', 10, 90), number('rest', 'Break length', 'breakMinutes', 1, 30)), check('Hide the side panels when a session starts', 'autoFocus'), check('Look on Wikipedia and Wikibooks when my sources do not answer my question', 'lookOutside')),
    h('section', {}, h('h3', {}, 'Widget servers (MCP)'), servers),
    h('section', {}, h('h3', {}, 'Your record'), h('p', {}, 'Your notebooks and progress are stored in this browser only. Download a backup now and then.'), h('div', { class: 'actions' },
      button('Download backup', () => download('rounds-backup.json', JSON.stringify(learner, null, 1), 'application/json')),
      button('Restore a backup', () => {
        const pick = h('input', { type: 'file', accept: '.json,application/json' });
        pick.onchange = async () => { try { const data = checkImport(JSON.parse(await pick.files[0].text())); const go = async () => { await app.replace(data); toast('Backup restored.'); }; if (learner.sessions.length) ask('Replace your current record?', 'Everything in this browser will be replaced by the backup.', 'Replace', go); else await go(); } catch (e) { toast(e instanceof SyntaxError ? 'This file is not a Rounds backup.' : e.message); } };
        pick.click();
      }), button('Erase everything', () => ask('Erase everything?', 'All notebooks and progress in this browser will be deleted. This cannot be undone.', 'Erase', async () => { await app.reset(); toast('Erased.'); })))));
    app.onEngine();
  }, { wide: true });
}
