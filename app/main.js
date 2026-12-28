// Starts the app and connects the pieces.

import { addTime, startSession } from './core/conductor.js';
import { Content } from './core/content.js';
import { loadHarness } from './core/harness.js';
import { sectionize, sectionizePages } from './core/ingest.js';
import { addSource, createLearner, dayNumber, updateModelDefaults } from './core/learner.js';
import { createNotebook, ensureNotebooks, getNotebook, scopeOf } from './core/notebook.js';
import * as store from './core/store.js';
import { hash } from './core/text.js';
import { makeAgenda } from './core/timeplan.js';
import { deleteBrowserModel, startBrowserModel } from './llm/browser.js';
import { startOllama } from './llm/ollama.js';
import { startServer } from './llm/server.js';
import { connect, httpTransport, localTransport } from './mcp/client.js';
import { createWidgetServer } from './mcp/widgets.js';
import { SERVER_URL } from './site.js';
import { addDialog } from './ui/add.js';
import { chatPanel } from './ui/chat.js';
import { progressDialog, settingsDialog } from './ui/dialogs.js';
import { h, s as svg, show, toast } from './ui/dom.js';
import { homePage } from './ui/home.js';
import { icon } from './ui/icons.js';
import { dialog, iconButton, menu } from './ui/parts.js';
import { playSound, SOUNDS } from './ui/sound.js';
import { sourcesPanel } from './ui/sources.js';
import { studioPanel } from './ui/studio.js';

const root = document.getElementById('app');
const MAX_SECTIONS = 80;
// Parts of an encyclopedia article that rarely help someone learn the idea itself.
const SIDE = /\b(history|etymology|society|culture|popular|notable|economics|epidemiology|research|terminology|other animals|gallery|awards|legacy)\b/i;

const app = {
  harness: null, learner: null, llm: null, content: null, mcp: null, servers: [], serverUrl: SERVER_URL,
  nb: null, chat: null, studio: null, sources: null, session: null, openQuestion: null, resting: false, paused: false, sound: 'off',
  engineState: { kind: 'off', text: 'Llama is off.' }, onEngine: null,

  saving: Promise.resolve(), saveFailed: false,
  save() {
    this.saving = this.saving.then(() => store.save(this.learner)).catch((e) => {
      console.error(e);
      if (!this.saveFailed) toast('Your progress cannot be saved in this browser. Private windows often block it. Download a backup from Settings before you leave.');
      this.saveFailed = true;
    });
    return this.saving;
  },
  async copy(text) { try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch { toast('Your browser did not allow copying.'); } },

  /* The model */
  usesServer() { return !!SERVER_URL && this.learner.prefs.engine === 'server'; },
  setEngine(kind, text, fraction) {
    this.engineState = { kind, text, fraction };
    for (const el of document.querySelectorAll('.engine')) this.drawEngine(el);
    this.onEngine?.();
  },
  drawEngine(el) {
    const { kind, fraction, text } = this.engineState;
    el.className = `engine ${kind}`; el.title = text;
    el.textContent = { off: 'Llama is off', busy: fraction ? `Loading ${Math.round(fraction * 100)}%` : 'Connecting', on: 'Llama is on', bad: 'Llama is not available' }[kind];
    return el;
  },
  async startEngine() {
    if (this.engineState.kind === 'busy') return;
    const p = this.learner.prefs; const m = this.harness.policy.model;
    if (p.engine === 'none' || (p.engine === 'server' && !SERVER_URL)) return;
    this.stopEngine(true);
    this.setEngine('busy', { browser: 'Starting. The first time, this downloads the model, so stay on this page.', server: 'Connecting to the tutor server…', ollama: 'Connecting to Ollama…' }[p.engine]);
    try {
      const common = { contextTokens: m.contextTokens, timeoutSeconds: m.timeoutSeconds };
      const lost = (text) => { this.stopEngine(true); this.setEngine('bad', text); toast(text); };
      this.llm = p.engine === 'server' ? await startServer({ ...common, url: SERVER_URL, code: p.serverCode, onTrouble: lost })
        : p.engine === 'browser' ? await startBrowserModel(p.browserModel, { ...common, onProgress: (x) => this.setEngine('busy', x.text, x.fraction) })
          : await startOllama({ ...common, url: p.ollamaUrl, model: p.ollamaModel });
      this.content.llm = this.llm;
      this.setEngine('on', `${this.llm.name} is running ${this.llm.where}.`);
    } catch (e) { console.error(e); this.setEngine('bad', e.message || 'The model could not start.'); }
  },
  stopEngine(quiet = false) {
    this.llm?.stop(); this.llm = null;
    if (this.content) this.content.llm = null;
    if (!quiet) this.setEngine('off', 'Llama is off. Lessons use your own text.');
  },
  async deleteModel() {
    if (this.learner.prefs.engine === 'browser') this.stopEngine();
    try { await deleteBrowserModel(this.learner.prefs.browserModel); toast('Deleted from this computer.'); } catch { toast('Could not delete it. Clear this site’s data in your browser settings instead.'); }
  },

  /* Widget servers */
  async addServer(url) {
    if (this.servers.some((x) => x.url === url)) return this.servers.find((x) => x.url === url);
    const client = await connect(httpTransport(url)); const server = { url, name: client.name, client };
    this.servers.push(server); const p = this.learner.prefs;
    p.mcpServers = [...new Set([...(p.mcpServers || []), url])]; this.save(); this.studio?.refresh();
    return server;
  },
  removeServer(url) { this.servers = this.servers.filter((x) => x.url !== url); this.learner.prefs.mcpServers = this.learner.prefs.mcpServers.filter((x) => x !== url); this.save(); this.studio?.refresh(); },

  /* Notebooks and material */
  newNotebook() { const nb = createNotebook(this.learner, { title: 'Untitled notebook', now: Date.now() }); this.save(); location.hash = `#/n/${nb.id}`; },
  addSources(files = null) { const nb = this.nb; addDialog(this, (src) => this.addMaterial(src, { nb }), files); },
  zoom(picture) { dialog('Your picture', (body) => show(body, h('img', { src: picture, alt: 'Your picture', class: 'zoomed' })), { wide: true }); },
  pictureOf(concept) { return this.learner.sources.find((s) => s.id === concept.sourceId)?.pictures?.[concept.pictureIndex] || null; },
  /** Splits material into sections and hands it to the tutor. */
  async addMaterial(src, { minutes = null, nb = this.nb } = {}) {
    const size = this.harness.policy.model.sectionWords;
    let sections = src.pages ? sectionizePages(src.pages, { title: src.title, size }) : sectionize(src.text, { title: src.title, size });
    let skipped = 0;
    if (src.topic) {
      const core = sections.filter((x, i) => i === 0 || !SIDE.test(x.title)).slice(0, this.harness.policy.topicSections);
      skipped = sections.length - core.length; sections = core;
    } else if (sections.length > MAX_SECTIONS) { skipped = sections.length - MAX_SECTIONS; sections = sections.slice(0, MAX_SECTIONS); }
    if (!sections.length) throw new Error('There is not enough text to teach from. Add at least a full paragraph.');
    const taken = new Set(this.learner.concepts.map((c) => c.id));
    const fresh = sections.map((x) => ({ ...x, id: `${nb.id}-${x.id}`, origin: 'upload' })).filter((x) => !taken.has(x.id));
    if (!fresh.length) throw new Error('This material is already here.');
    const source = { id: `src-${hash(src.title + Date.now())}`, title: src.title, url: src.url || null, addedAt: Date.now(), notebookId: nb.id,
      ...(src.pages ? { pictures: src.pages.map((p) => p.picture), note: 'Read from your pictures by AI. If something looks wrong, trust the picture.' } : {}) };
    addSource(this.learner, source, fresh);
    if (!nb.named) { nb.title = src.title; nb.named = true; }
    this.save();
    if (this.nb === nb) { this.titleBox.value = nb.title; this.sources.expand(source.id); this.studio.refresh(); }
    // The window can close now. The introduction carries on in the chat.
    this.chat.introduce(source, this.learner.concepts.filter((c) => c.sourceId === source.id), { minutes, skipped }).catch((e) => console.error(e));
  },
  openSource(conceptId, quote) { this.collapse('sources', false); this.showTab('sources'); this.sources.read(conceptId, quote); },

  /* Studying */
  startStudy() {
    const nb = this.nb;
    if (this.session && this.session.notebookId !== nb.id) { this.session = null; toast('Ended the session in your other notebook. Its progress is saved.'); }
    if (this.session) { this.showTab('chat'); return; }
    if (!this.llm && this.engineState.kind === 'off') this.startEngine();
    const scope = scopeOf(this.learner, nb); scope.concepts = scope.concepts.filter((c) => !c.skip);
    const agenda = makeAgenda(scope, this.harness.policy, dayNumber(Date.now()), { wanted: nb.minutes || null, only: scope.concepts.some((c) => c.id === nb.only) ? nb.only : null });
    if (!agenda.parts.length) { toast('Nothing to study right now.'); return; }
    this.session = Object.assign(startSession(this.learner, this.harness.policy, { now: Date.now(), today: dayNumber(Date.now()), agenda }), { notebookId: nb.id });
    this.paused = false; navigator.storage?.persist?.().catch(() => {});
    if (this.learner.prefs.autoFocus !== false) this.focus(true);
    this.showTab('chat'); this.chat.begin(); this.studio.refresh();
  },
  finishStudy() { this.session = null; this.openQuestion = null; this.resting = false; this.paused = false; this.focus(false); this.save(); this.chat.draw(); this.studio.refresh(); },
  dropSession(conceptIds) { const s = this.session; if (s && [s.item, ...s.queue].some((x) => x && conceptIds.includes(x.conceptId))) { this.session = null; this.openQuestion = null; this.chat.draw(); } },
  focus(on) { document.body.classList.toggle('focus', on); this.collapse('sources', on); this.collapse('studio', on); },

  /* Layout */
  collapse(side, on) { root.querySelector('.panels')?.classList.toggle(`no-${side}`, on); },
  widen(on) { root.querySelector('.panels')?.classList.toggle('wide-studio', on); if (on) this.showTab('studio'); },
  showTab(name) { const p = root.querySelector('.panels'); if (!p) return; p.dataset.tab = name; for (const b of root.querySelectorAll('.tabs button')) b.setAttribute('aria-pressed', String(b.dataset.tab === name)); },
  refresh() { if (this.nb && this.studio) { this.studio.refresh(); this.sources.refresh(); } },
  logo: () => svg('svg', { viewBox: '0 0 32 32', width: 28, height: 28, 'aria-hidden': 'true', class: 'logo' }, svg('path', { d: 'M16 2c8 0 14 5 14 14s-7 14-15 14S2 24 2 15 8 2 16 2z' }), svg('circle', { cx: 17, cy: 16, r: 6.5 })),
  headTools({ home = false } = {}) {
    const soundBtn = iconButton(this.sound === 'off' ? 'mute' : 'sound', 'Background sound', () => {});
    if (!home) return h('div', { class: 'headtools' }, menu(soundBtn, () => Object.entries(SOUNDS).map(([k, label]) => [k === 'off' ? 'mute' : 'sound', label, () => { this.sound = k; playSound(k); show(soundBtn, icon(k === 'off' ? 'mute' : 'sound')); }, this.sound === k])),
      iconButton('focus', 'Focus mode', () => this.focus(!document.body.classList.contains('focus'))));
    return h('div', { class: 'headtools' }, this.drawEngine(h('button', { type: 'button', onclick: () => settingsDialog(this) })), iconButton('chart', 'Your progress', () => progressDialog(this)), iconButton('settings', 'Settings', () => settingsDialog(this)));
  },

  async replace(data) { document.querySelectorAll('dialog').forEach((d) => d.close()); this.session = null; this.learner = data; prepare(this.learner, this.harness); await this.save(); if (location.hash && location.hash !== '#/') location.hash = '#/'; else this.show(); },
  async reset() { await this.replace(createLearner(this.harness.policy, Date.now())); },

  show() {
    const id = location.hash.match(/^#\/n\/(.+)$/)?.[1]; const nb = id && getNotebook(this.learner, id);
    this.openQuestion = null; this.resting = false; this.chat = this.studio = this.sources = null; document.body.classList.remove('focus');
    this.nb = nb || null;
    if (!nb) { homePage(this, root); return; }
    nb.openedAt = Date.now(); this.save();
    this.titleBox = h('input', { type: 'text', class: 'nbtitle', value: nb.title, 'aria-label': 'Notebook title', maxLength: 120, onchange: (e) => { nb.title = e.target.value.trim() || nb.title; e.target.value = nb.title; nb.named = true; this.save(); }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
    const panel = (name, label, ic) => {
      const body = h('div', { class: 'inner' });
      return [body, h('section', { class: `panel ${name}`, 'aria-label': label }, body, h('button', { type: 'button', class: 'rail', 'aria-label': `Show ${label.toLowerCase()}`, title: `Show ${label.toLowerCase()}`, onclick: () => this.collapse(name, false) }, icon(ic)))];
    };
    const [a, A] = panel('sources', 'Sources', 'left'); const [c, C] = panel('chat', 'Chat', 'talk'); const [b, B] = panel('studio', 'Studio', 'right');
    show(root, h('header', { class: 'topbar' }, h('a', { class: 'brand', href: '#/', 'aria-label': 'All notebooks' }, this.logo()), this.titleBox, h('span', { class: 'grow' }), this.headTools({ home: true })),
      h('div', { class: 'tabs', role: 'group', 'aria-label': 'Panels' }, [['sources', 'Sources'], ['chat', 'Chat'], ['studio', 'Studio']].map(([k, label]) => h('button', { type: 'button', 'data-tab': k, onclick: () => this.showTab(k) }, label))),
      h('main', { class: 'panels' }, A, C, B));
    this.sources = sourcesPanel(this, a); this.studio = studioPanel(this, b); this.chat = chatPanel(this, c);
    this.showTab('chat');
    if (this.session?.notebookId === nb.id && this.learner.prefs.autoFocus !== false) this.focus(true);
  },
};

/** Brings a saved record up to date and adds packs this student has not had. */
function prepare(l, harness) {
  l.packs ||= l.sources.filter((x) => x.id.startsWith('pack-')).map((x) => x.id.slice(5));
  for (const pack of harness.packs) {
    if (l.packs.includes(pack.id)) continue;
    l.packs.push(pack.id);
    addSource(l, { id: `pack-${pack.id}`, title: pack.title, note: pack.note, addedAt: Date.now() }, pack.concepts.map((c) => ({ ...structuredClone(c), origin: 'pack' })));
  }
  l.pace ||= 1; updateModelDefaults(l); ensureNotebooks(l, Date.now());
}

// Study time counts only while the tab is visible, the student is not on a
// break, and something has happened in the last few minutes.
let lastActive = Date.now(); let lastTick = Date.now();
for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(e, () => { lastActive = Date.now(); }, { passive: true });
setInterval(() => {
  const now = Date.now(); const dt = Math.min(now - lastTick, 5000); lastTick = now;
  const s = app.session;
  if (!s || app.nb?.id !== s.notebookId || app.resting || app.paused || document.hidden || ['end', 'break'].includes(s.step?.type)) return;
  if (now - lastActive > app.harness.policy.focus.idleAfterMinutes * 60000) return;
  addTime(s, dt); app.chat?.tick();
}, 1000);

async function boot() {
  try {
    app.harness = await loadHarness(async (path) => {
      const r = await fetch(new URL(`../harness/${path}`, import.meta.url));
      if (!r.ok) throw new Error(`Missing file: harness/${path}`);
      return r.text();
    });
    let saved = null;
    try { saved = await store.load(); } catch (e) { console.error(e); }
    app.learner = saved || createLearner(app.harness.policy, Date.now());
    prepare(app.learner, app.harness);
    app.content = new Content({ harness: app.harness, log: (...a) => console.debug('[tutor]', ...a) });
    app.mcp = await connect(localTransport(createWidgetServer(app.harness.tools)));
    addEventListener('hashchange', () => app.show());
    // Nothing to download and no permission to ask for, so connect right away.
    if (app.learner.prefs.engine === 'server') await Promise.race([app.startEngine(), new Promise((ok) => setTimeout(ok, 2500))]);
    app.show();
    for (const url of app.learner.prefs.mcpServers || []) app.addServer(url).catch((e) => console.warn('[mcp]', url, e.message));
  } catch (e) {
    console.error(e);
    show(root, h('main', { class: 'home' }, h('h1', {}, 'The tutor could not start'), h('p', {}, location.protocol === 'file:'
      ? 'Browsers do not let this page run straight from a folder. In a terminal, go to the project folder, run “npm start”, and open the address it prints.' : e.message)));
  }
}
boot();
