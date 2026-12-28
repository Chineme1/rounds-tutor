// The middle panel. The tutor runs the lesson here: it introduces material,
// proposes a plan with times, teaches step by step, and answers questions.

import { completeStep, minutes, nextStep, partLeft, skipItem } from '../core/conductor.js';
import { fill } from '../core/harness.js';
import { dayNumber, getConcept, openMisses, pickReviewQuestion } from '../core/learner.js';
import { addMessage, scopeOf, sourcesOf } from '../core/notebook.js';
import { search } from '../core/retrieve.js';
import { support, strayNumbers } from '../core/grounding.js';
import { readIntent } from '../core/intent.js';
import { keySentences } from '../core/ingest.js';
import { rankTechniques, recordLesson, statsFor } from '../core/selector.js';
import { contentWords, splitSentences } from '../core/text.js';
import { clockText, learnPace, makeAgenda } from '../core/timeplan.js';
import { ACTIVITIES } from './activities.js';
import { lookUp } from './add.js';
import { button, h, inDays, plural, show, toast, videoUrl } from './dom.js';
import { icon } from './icons.js';
import { citedText, iconButton, menu, pill, ring } from './parts.js';
import { runQuestions } from './questions.js';

const PHASE = { why: 'Why it matters', guess: 'Guess first', explain: 'Learn', practice: 'Practice', quiz: 'Quiz', wrap: 'Wrap up', review: 'Warm-up' };
const today = () => dayNumber(Date.now());
const clean = (t) => t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(https?:\/\/|www\.)\S+/g, '').replace(/[*_`#]{1,3}/g, '').trim();

/** Links each sentence to the source sentence that backs it up. */
export function cite(paragraphs, concepts, flagged = []) {
  const pool = concepts.flatMap((c) => splitSentences(c.passage).map((q) => ({ conceptId: c.id, quote: q })));
  const cites = [];
  const lines = paragraphs.map((p) => splitSentences(p).map((t) => {
    if (flagged.includes(t)) return { t, f: true };
    if (contentWords(t).length < 3 || t.endsWith('?')) return { t };
    let best = null; let top = 0.6;
    for (const x of pool) { const v = support(t, x.quote); if (v >= top && (v > top || !best)) { top = v; best = x; } }
    if (!best || strayNumbers(t, best.quote).length) return { t };
    let i = cites.findIndex((x) => x.quote === best.quote);
    if (i < 0) i = cites.push(best) - 1;
    return { t, c: i + 1 };
  }));
  return { lines, cites };
}

export function chatPanel(app, root) {
  const nb = app.nb; const { harness, learner } = app; const { policy } = harness;
  const head = h('div', { class: 'panelhead chathead' });
  const log = h('div', { class: 'log' }); const live = h('div', { class: 'live' }); const busyLine = h('div', { class: 'busy', role: 'status' });
  const scroller = h('div', { class: 'scroller' }, h('div', { class: 'column' }, log, live, busyLine));
  const banner = h('div', { class: 'banner', role: 'status', hidden: true }); const chips = h('div', { class: 'chips' });
  const input = h('textarea', { rows: 1, 'aria-label': 'Message the tutor' });
  const sendBtn = iconButton('send', 'Send', () => submit(), 'send');
  show(root, head, scroller, h('div', { class: 'composerwrap' }, banner, chips,
    h('div', { class: 'composer' }, iconButton('plus', 'Add sources', () => app.addSources()), input, sendBtn)));

  const mine = () => (app.session?.notebookId === nb.id ? app.session : null);
  const scope = () => { const x = scopeOf(learner, nb); return { ...x, concepts: x.concepts.filter((c) => !c.skip) }; };
  const calm = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  const toEnd = () => requestAnimationFrame(() => scroller.scrollTo({ top: scroller.scrollHeight, behavior: calm() }));
  const toTop = (el) => requestAnimationFrame(() => { const y = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 16; scroller.scrollTo({ top: y, behavior: calm() }); });

  /* Messages */

  const say = (m, keep = true) => {
    const msg = { who: 'tutor', ...(typeof m === 'string' ? { text: m } : m) };
    if (keep) { addMessage(nb, msg); app.save(); }
    const el = render(msg); log.append(el);
    if (!mine()) toEnd(); else toTop(el);
    return el;
  };
  /** Plain lines, with a leading label such as "Where you will use it:" in bold. */
  const para = (p) => { const m = p.match(/^(Where you will use it|One to remember it by|In your words):\s*(.*)$/s); return m ? h('p', {}, h('strong', {}, `${m[1]}. `), m[2]) : h('p', {}, p); };
  const working = (text) => { show(busyLine, text ? [h('span', { class: 'spinner' }), text] : null); if (text && !mine()) toEnd(); };

  function render(m) {
    if (m.who === 'student') return h('div', { class: 'msg student' }, h('p', {}, m.text));
    if (m.kind === 'plan') return h('div', { class: 'msg tutor planmsg' });
    if (m.kind === 'recap') return h('div', { class: 'msg recap' }, icon(m.ok === false ? 'flip' : 'check', 16), h('span', {}, m.text));
    const plain = () => (m.lines ? m.lines.map((l) => l.map((x) => x.t).join(' ')).join('\n\n') : m.text || '');
    return h('div', { class: 'msg tutor' }, m.title ? h('h3', {}, m.title) : null,
      m.lines ? citedText(app, m.lines, m.cites || []) : (m.text || '').split('\n').filter(Boolean).map(para),
      m.remember ? h('p', { class: 'remember' }, m.remember) : null, m.note ? h('p', { class: 'aside' }, m.note) : null,
      m.item ? button('Open it in the Studio', () => app.studio.open(m.item)) : null,
      m.ask?.length ? h('div', { class: 'suggest' }, m.ask.map((q) => h('button', { type: 'button', onclick: () => send(q) }, q))) : null,
      m.lines ? h('div', { class: 'msgtools' }, pill('save', 'Save to notes', (e) => { app.studio.note(m.title || plain().split(/[.!?]/)[0].slice(0, 60), plain()); e.currentTarget.disabled = true; toast('Saved in the Studio.'); }, 'mini'), iconButton('copy', 'Copy', () => app.copy(plain()), 'small')) : null);
  }

  /* The plan */

  function agenda() { return makeAgenda(scope(), policy, today(), { wanted: nb.minutes || null, only: nb.only && getConcept(learner, nb.only) ? nb.only : null }); }

  /** Only the newest plan is shown, and it always matches the current state. */
  function drawPlan() {
    drawChips();
    const all = log.querySelectorAll('.planmsg'); all.forEach((x) => x.replaceChildren());
    const el = all[all.length - 1];
    if (!el || mine()) return;
    const a = agenda();
    if (!a.parts.length) { show(el, h('p', {}, scope().concepts.length ? 'You are up to date here. I will have something for you when the next review is due.' : 'Turn a source back on, or add one, and I will plan your next session.')); return; }
    const parts = a.parts.filter((p) => p.kind === 'lesson').length; const reviews = a.parts.length - parts;
    const setTime = (n) => { nb.minutes = n; app.save(); drawPlan(); app.studio.refresh(); };
    show(el, h('div', { class: 'plan' },
      h('div', { class: 'plantop' }, h('div', { class: 'plantime' }, h('strong', {}, String(a.minutes)), ' minutes'),
        menu(pill('clock', 'Change the time', () => {}, 'mini'), () => [15, 25, 40, 60, 90].map((n) => ['clock', `About ${n} minutes`, () => setTime(n), nb.minutes === n]).concat([['spark', 'You decide', () => setTime(null), !nb.minutes]]))),
      h('ol', { class: 'steps2' }, a.parts.map((p) => h('li', {}, h('span', { class: 'mins' }, `${p.minutes} min`), h('span', {}, h('strong', {}, p.title), h('small', {}, p.kind === 'review' ? 'Quick review from memory' : `${policy.levels[p.level].name}: ${policy.levels[p.level].goal}`))))),
      h('p', { class: 'aside' }, [a.breaks ? `Plus ${plural(a.breaks, 'break')} of ${learner.prefs.breakMinutes} minutes. ` : '', a.later ? `The rest is about ${plural(a.sittings, 'more session')}, spread over the next days. ` : '', reviews && !parts ? 'Reviews only today. ' : '', 'Before you start: phone out of reach, water nearby.']),
      h('div', { class: 'actions' }, pill('play', 'Start studying', () => app.startStudy(), 'main'))));
  }
  function offer({ only = null, text = null } = {}) {
    if (mine()) { toast('Finish or end this session first.'); return; }
    nb.only = only;
    const a = agenda(); const c = only && getConcept(learner, only);
    say(text || (c ? `Let’s work on ${c.title}. I set aside ${a.minutes} minutes.` : `Here is what fits in ${a.minutes} minutes.`));
    say({ kind: 'plan' }); drawPlan(); app.studio.refresh();
  }

  /** New material arrived: read it, say what is in it, and plan the time. */
  async function introduce(source, concepts, { minutes: wanted = null, skipped = 0 } = {}) {
    if (wanted) nb.minutes = wanted;
    nb.only = null; clearEmpty();
    working(`Reading “${source.title}”…`);
    const o = await app.content.overview(source.title, concepts);
    working(null);
    if (app.nb !== nb) { addMessage(nb, { who: 'tutor', title: source.title, text: o.summary, ask: o.questions }); addMessage(nb, { who: 'tutor', kind: 'plan' }); app.save(); return; }
    const { lines, cites } = cite([o.summary], concepts);
    say({ title: source.title, lines, cites, ask: o.questions });
    if (mine()) { say('I will add this to your next session.'); return; }
    const a = agenda();
    say(`I split this into ${plural(concepts.length, 'part')}, starting with the basics.${skipped ? ` I left out ${plural(skipped, 'side section')} to keep you focused.` : ''} ${wanted ? `You have ${wanted} minutes, so here is what fits.` : `Your first session is ${a.minutes} minutes, and I will keep time.`}`);
    say({ kind: 'plan' }); drawPlan();
  }

  /* The lesson */

  const track = h('ol', { class: 'dots' }); const clockRing = ring(); const clock = h('span', { class: 'clock' });
  function drawHead() {
    const s = mine();
    if (!s) { show(head, h('h2', {}, 'Chat'), app.headTools()); return; }
    const c = s.step?.conceptId && getConcept(learner, s.step.conceptId);
    show(track, c && s.step.type !== 'review' ? s.phases.map((p, i) => h('li', { class: i < s.phase ? 'past' : i === s.phase ? 'now' : '', title: PHASE[p] }, i === s.phase ? PHASE[p] : h('span', { class: 'sr' }, PHASE[p]))) : null);
    show(head, h('div', { class: 'lessontitle' }, h('h2', { class: 'clip' }, c ? c.title : 'Study session'), track),
      menu(h('button', { type: 'button', class: 'timer', 'aria-label': 'Timer options' }, clockRing.el, clock), () => [
        ['plus', 'Add 5 minutes', () => { if (s.item?.budgetMs) { s.item.budgetMs += 300000; s.item.nudged = false; banner.hidden = true; tick(); } }],
        [app.paused ? 'play' : 'pause', app.paused ? 'Keep going' : 'Pause the timer', () => { app.paused = !app.paused; tick(); }],
        ['coffee', 'Take a break', () => command('break')], ['stop', 'End the session', () => command('stop')]]), app.headTools());
    tick();
  }

  function tick() {
    const s = mine(); if (!s) return;
    const left = partLeft(s);
    clockRing.set(left === null ? 0 : left / s.item.budgetMs);
    clock.textContent = app.paused ? 'Paused' : left === null ? '' : left >= 0 ? clockText(left) : `${clockText(-left)} over`;
    head.classList.toggle('late', left !== null && left < 0);
    app.studio?.tick();
    if (left !== null && left < 0 && !s.item.nudged && s.step && !['wrap', 'break', 'end'].includes(s.step.type)) {
      s.item.nudged = true;
      const at = s.phases.indexOf('quiz');
      show(banner, h('span', {}, `That was the ${Math.round(s.item.budgetMs / 60000)} minutes I set for this part.`),
        s.phase < at ? button('Go to the quiz', () => { banner.hidden = true; command('quiz'); }, 'main') : null,
        button('5 more minutes', () => { s.item.budgetMs = (s.item.usedMs || 0) + 300000; s.item.nudged = false; banner.hidden = true; tick(); }));
      banner.hidden = false;
    }
  }

  const logSession = (s) => {
    const mins = Math.round(minutes(s.activeMs));
    if (!mins && !s.tries.length) return;
    learner.sessions = [...learner.sessions.filter((x) => x.start !== s.startedAt), {
      start: s.startedAt, day: today(), minutes: mins, breaks: s.breaks, right: s.right || 0, tries: s.count || 0,
      lessons: s.done.filter((d) => d.kind === 'lesson').length, reviews: s.done.filter((d) => d.kind === 'review').length }].slice(-400);
  };

  const advance = (result, message) => {
    const s = mine(); const step = s.step; const item = s.item;
    if (message) { const m = { who: 'tutor', ...message }; addMessage(nb, m); log.append(render(m)); }
    if (step.type === 'wrap') learnPace(learner, minutes(item.usedMs || 0), minutes(item.budgetMs || 0), policy);
    completeStep(s, learner, harness, step, result, today());
    s.step = null; app.openQuestion = null; banner.hidden = true; speechSynthesis?.cancel?.();
    logSession(s); app.save(); draw(); app.studio.refresh(); app.sources.refresh();
  };

  function wait(text) { show(live, h('div', { class: 'step' }, h('p', { class: 'loading' }, h('span', { class: 'spinner' }), text))); toTop(live); }
  const still = (step) => live.isConnected && mine()?.step === step;
  const put = (...x) => { show(live, h('div', { class: 'step' }, x)); toTop(live); };

  async function draw() {
    const s = mine(); drawHead(); drawChips();
    if (!s) { live.replaceChildren(); return; }
    const step = s.step || nextStep(s, learner, policy, today());
    s.step = step; drawHead(); drawChips();
    const c = step.conceptId && getConcept(learner, step.conceptId);
    try { await STEPS[step.type](step, c, s); } catch (e) {
      console.error(e);
      if (live.isConnected) put(h('p', {}, 'Something went wrong with this part. Your progress is saved.'), h('div', { class: 'actions' }, button('Try again', draw, 'main'), button('Skip it', () => { skipItem(s); s.step = null; draw(); })));
    }
  }

  const STEPS = {
    async review(step, c) {
      const q = pickReviewQuestion(c);
      if (!q) { advance({ right: 0, total: 0 }); return; }
      const box = h('div', { class: 'stage' }); put(h('p', {}, `A quick one on ${c.title}, from memory.`), box);
      runQuestions(app, box, { concept: c, items: [q], today: today(), repeatMissed: false, title: 'Warm-up', onDone: (r) => advance(r, { kind: 'recap', ok: r.right > 0, text: `Review of ${c.title}: ${r.right ? 'remembered' : 'missed, so it comes back tomorrow'}` }) });
    },

    async why(step, c) {
      wait('Getting your lesson ready…');
      app.content.prepare(c, step.level);
      const w = await app.content.why(c);
      if (!still(step)) return;
      const lines = w.importance ? [w.importance, `Where you will use it: ${w.application}`, ...(w.tidbit ? [`One to remember it by: ${w.tidbit}`] : [])] : ['When we are done, you should be able to explain this:', ...w.points.map((p) => `• ${p}`)];
      const msg = { title: c.title, text: lines.join('\n') };
      put(h('h3', {}, c.title), lines.map(para), h('div', { class: 'actions' }, button('I’m ready', () => advance(null, msg), 'main')));
    },

    async guess(step, c, s) {
      const q = await app.content.guess(c);
      if (!still(step)) return;
      if (!q) { advance(); return; }
      app.openQuestion = { concept: c, question: q };
      const pick = (text) => { s.item.guess = { q, text }; advance(null, { kind: 'recap', text: text ? `Your guess: ${text}` : 'No guess yet. Watch for the answer.' }); };
      put(h('p', {}, 'Before I teach it, take a guess. This does not count. It helps you notice the answer when it comes.'), h('h4', { class: 'question' }, q.q),
        h('div', { class: 'options' }, [q.correct, ...q.wrong].sort((a, b) => a.localeCompare(b)).map((o) => h('button', { type: 'button', class: 'option', onclick: () => pick(o) }, o))),
        h('div', { class: 'actions' }, button('No idea', () => pick(null))));
    },

    async explain(step, c, s, again = false) {
      wait(again ? 'Finding another way to say it…' : 'Writing the explanation…');
      if (s.phase === 0) app.content.prepare(c, step.level);
      let level = step.level; if (again && level > 1 && !app.llm) level -= 1;
      const reteach = c.needsReteach; if (again) c.needsReteach = true;
      let x; try { x = await app.content.explain(c, level); } finally { c.needsReteach = reteach; }
      if (!still(step)) return;
      const { lines, cites } = cite(x.paragraphs, [c], x.flagged);
      const g = s.item.guess;
      const note = [g ? (g.text === g.q.correct ? `Your guess was right: ${g.q.correct}.` : `The answer to the opening question is “${g.q.correct}”.`) : '', x.flagged?.length ? 'I could not find clear support for the dotted parts in your source, so check them.' : ''].filter(Boolean).join(' ');
      const speech = 'speechSynthesis' in window ? pill('ear', 'Listen', () => {
        if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
        speechSynthesis.speak(new SpeechSynthesisUtterance([...x.paragraphs, x.remember].join(' ')));
      }) : null;
      const pic = app.pictureOf(c);
      put(pic ? h('button', { type: 'button', class: 'lessonpic', 'aria-label': 'Open your picture', onclick: () => app.zoom(pic) }, h('img', { src: pic, alt: `Your picture for ${c.title}` })) : null, h('div', { class: 'reading' }, citedText(app, lines, cites)), x.remember ? h('p', { class: 'remember' }, x.remember) : null, note ? h('p', { class: 'aside' }, note) : null,
        h('div', { class: 'actions' }, button('Got it', () => advance(null, { title: `${c.title}, explained`, lines, cites, remember: x.remember, note }), 'main'),
          button('Explain it another way', () => STEPS.explain(step, c, s, true)), speech));
    },

    async practice(step, c, s) {
      if (!s.item.activity) {
        wait('Choosing a way to practice…');
        await app.content.map(c);
        const ids = rankTechniques({ techniques: harness.techniques, learner, concept: c, level: step.level, policy, usable: (t) => app.content.canBuild(t, c) });
        for (const id of ids.slice(0, 3).concat('teach_back')) {
          const t = harness.techniques[id]; const data = await app.content.activity(c, t.tool);
          if (!data) continue;
          // The built-in MCP server checks the widget's data before it is shown.
          if (harness.tools[t.tool].schema) { const { origin, ...args } = data; try { await app.mcp.call(t.tool, args); } catch { continue; } }
          s.item.activity = { id, data }; break;
        }
        if (!still(step)) return;
        recordLesson(learner, harness.techniques[s.item.activity.id], c, today()); app.save();
      }
      const { id, data } = s.item.activity; const t = harness.techniques[id]; const st = statsFor(learner, t);
      const why = c.needsReteach ? 'The last approach did not stick, so here is a different one.' : st.reviews >= policy.techniques.minDelayedReviewsToReport ? `You remembered ${Math.round(((st.a - t.prior.a) / st.reviews) * 100)}% of reviews after learning this way.` : 'I am still finding out what works best for you.';
      const box = h('div', { class: 'stage' });
      put(h('div', { class: 'widgethead' }, icon('spark', 18), h('strong', {}, t.name)), h('p', { class: 'aside' }, why), box);
      ACTIVITIES[t.tool](app, box, { concept: c, data, today: today(), done: () => advance(null, { kind: 'recap', text: `Practice done: ${t.name}` }) });
    },

    async quiz(step, c, s) {
      if (!s.item.quiz) { wait('Writing your quiz and checking it…'); const items = await app.content.quiz(c, step.level); if (!still(step)) return; s.item.quiz = items; app.save(); }
      if (!s.item.quiz.length) { advance({ right: 0, total: 0 }, { kind: 'recap', ok: false, text: `${c.title} is too short for a quiz, so I set it aside.` }); return; }
      const box = h('div', { class: 'stage' }); put(s.item.place ? null : h('p', {}, 'Now show me what you know.'), box);
      runQuestions(app, box, { concept: c, items: s.item.quiz, state: (s.item.place ||= {}), today: today(), onDone: (r) => { s.item.score = r; advance(r, r.total ? { kind: 'recap', ok: r.right / r.total >= policy.levels[step.level].passRatio, text: `Quiz: ${r.right} of ${r.total} on the first try` } : null); } });
    },

    async wrap(step, c, s) {
      const o = s.item.outcome; const L = policy.levels; const when = o.day ? inDays(o.day - today()) : '';
      const title = { up: `You passed level ${step.level}`, repeat: 'Not there yet', hold: 'Passed. Now let some time go by', mastered: 'You have mastered this' }[o.outcome];
      const next = { up: `Level ${o.level}, ${L[o.level]?.name}, opens ${when}.`, repeat: 'I will teach this again a different way.', hold: `Do it again ${when} and it counts as mastered.`, mastered: 'I will still check on it now and then.' }[o.outcome];
      const misses = openMisses(c); const box = h('textarea', { rows: 2, 'aria-label': 'One sentence to remember', placeholder: 'One sentence, without looking back' });
      put(h('h3', {}, title), h('p', {}, `${next}${misses.length ? ` I will bring back ${plural(misses.length, 'question')} you missed.` : ''}`), h('p', {}, 'What will you remember from this?'), box,
        h('div', { class: 'actions' }, button('Continue', () => {
          const text = box.value.trim(); if (text) c.notes = [...(c.notes || []), { day: today(), text }].slice(-6);
          advance(null, { title, text: text ? `${next}\nIn your words: ${text}` : next });
        }, 'main')));
    },

    async break(step, _, s) {
      const text = { time: `You have worked for ${Math.round(minutes(s.sinceBreakMs))} minutes. Time to rest.`, struggling: 'Those last questions were hard, and you have been at it for a while. A short rest helps more than pushing on.', asked: 'Good idea. Let’s take a break.' }[step.reason];
      const rest = () => {
        app.resting = true; const end = Date.now() + learner.prefs.breakMinutes * 60000;
        const left = h('p', { class: 'countdown', role: 'timer' }); const note = h('p', { role: 'status' }, 'Stand up, drink some water, and look at something far away.');
        const back = () => { clearInterval(timer); app.resting = false; document.title = 'Rounds'; advance({ taken: true }, { kind: 'recap', text: 'Break done' }); };
        const upd = () => {
          if (!left.isConnected) { clearInterval(timer); app.resting = false; document.title = 'Rounds'; return; }
          const ms = end - Date.now(); left.textContent = clockText(ms); document.title = ms > 0 ? `${left.textContent} break` : 'Break is over';
          if (ms <= 0) { clearInterval(timer); note.textContent = 'Break is over. Ready when you are.'; }
        };
        put(h('div', { class: 'restbox' }, left, note, button('Back to studying', back, 'main')));
        const timer = setInterval(upd, 500); upd();
      };
      put(h('p', {}, text), h('div', { class: 'actions' }, pill('coffee', `Rest for ${learner.prefs.breakMinutes} minutes`, rest, 'main'), button('Keep going', () => advance({ taken: false }))));
    },

    async end(step, _, s) {
      logSession(s); const mins = Math.round(minutes(s.activeMs)); const lessons = s.done.filter((d) => d.kind === 'lesson'); const reviews = s.done.filter((d) => d.kind === 'review').length;
      const soon = scope().concepts.flatMap((c) => [c.dueDay, !c.mastered && c.firstDay !== null ? c.lessonDay : null]).filter((d) => d !== null && d > today()).sort((a, b) => a - b)[0];
      const did = [mins ? plural(mins, 'minute') : null, lessons.length ? plural(lessons.length, 'lesson') : null, reviews ? plural(reviews, 'review') : null].filter(Boolean).join(', ');
      const names = [...new Set(lessons.filter((d) => d.outcome !== 'repeat').map((d) => getConcept(learner, d.conceptId)?.title))];
      app.finishStudy(); nb.only = null; const more = agenda();
      say({ title: 'Session done', text: [did ? `You did ${did}.` : 'Nothing to record this time.', names.length ? `You moved up on ${names.join(' and ')}.` : '', soon ? `${more.parts.length ? 'You can keep going now, or come' : 'Come'} back ${inDays(soon - today())}. The gap is part of how it sticks.` : ''].filter(Boolean).join('\n') });
      if (more.parts.length) { say({ kind: 'plan' }); drawPlan(); }
    },
  };

  function command(name) {
    const s = mine(); if (!s) return false; const step = s.step;
    if (name === 'stop') { s.step = { type: 'end', reason: 'stopped' }; draw(); return true; }
    if (name === 'break') { if (step?.type !== 'break') { s.step = { type: 'break', reason: 'asked' }; draw(); } return true; }
    if (name === 'quiz' || name === 'harder') { const i = s.phases.indexOf('quiz'); if (i > s.phase && step?.type !== 'break') { s.phase = i; s.step = null; app.openQuestion = null; draw(); return true; } return false; }
    if (name === 'simpler' && step?.type === 'explain') { STEPS.explain(step, getConcept(learner, step.conceptId), s, true); return true; }
    return false;
  }

  /* What the student types */

  async function answer(text) {
    const s = mine(); const here = s?.step?.conceptId ? getConcept(learner, s.step.conceptId) : null; const pool = scope().concepts;
    const found = search(text, pool, { boostId: here?.id }); const weak = !found.length || found[0].coverage < 0.34;
    const use = weak && here ? [here] : found.slice(0, 3).filter((x) => x.score > found[0].score * 0.45).map((x) => x.concept);
    if (!use.length) { say(`I could not find that in your sources. If you want to learn it, say “teach me ${text.replace(/[?.!]+$/, '').slice(0, 60)}” and I will find material.`); return; }
    if (!app.llm) {
      const best = splitSentences(use[0].passage).map((x) => [support(text, x), x]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 2).map((x) => x[1]);
      const r = cite(best.length ? best : keySentences(use[0].passage, 2), use);
      say({ ...r, note: 'This is the closest part of your source. Turn on Llama in Settings for full answers.' }); return;
    }
    const task = harness.tasks.answer_student; let out = '';
    const p = h('p', {}, h('span', { class: 'spinner' })); const holder = h('div', { class: 'msg tutor' }, p); log.append(holder); if (s) toTop(holder); else toEnd();
    try {
      out = await app.llm.stream({ system: harness.system, maxTokens: task.maxTokens, temperature: 0.3, priority: 5,
        user: fill(task.prompt, { title: use.map((c) => c.title).join('; '), passage: use.map((c) => `${c.title}\n${c.passage}`).join('\n\n'), question: text, level_name: policy.levels[use[0].level].name }) },
      (t) => { out += t; p.textContent = clean(out); });
      holder.remove();
      say({ ...cite(clean(out).split(/\n+/).filter(Boolean), use), note: weak ? 'Your sources may not cover this. Check it in a textbook.' : '' });
    } catch (e) { holder.remove(); say(e.message, false); }
  }

  async function learn(topic, wanted) {
    if (mine()) { say(`Let’s finish this first. Then I can teach you ${topic}.`); return; }
    const words = contentWords(topic);
    const match = scope().concepts.map((c) => [support(topic, c.title), c]).sort((a, b) => b[0] - a[0])[0];
    if (words.length && match && match[0] >= 0.75) { if (wanted) nb.minutes = wanted; offer({ only: match[1].id }); return; }
    working(`Finding good material on ${topic}…`);
    try { await app.addMaterial(await lookUp(topic), { minutes: wanted }); } catch (e) { working(null); say(e.message); }
  }

  async function send(text) {
    clearEmpty(); addMessage(nb, { who: 'student', text }); const el = render({ who: 'student', text }); log.append(el); if (mine()) toTop(el); else toEnd();
    const it = readIntent(text, { empty: !sourcesOf(learner, nb).length });
    if (it.kind === 'learn') { await learn(it.topic, it.minutes); return; }
    if (it.kind === 'start') { if (it.minutes) nb.minutes = it.minutes; if (mine()) { say('We are already going. Your next step is right below.'); return; } if (!scope().concepts.length) { say('Tell me a topic or add your notes first.'); return; } app.startStudy(); return; }
    if (it.kind === 'time') {
      const s = mine();
      if (s?.item?.budgetMs) { s.item.budgetMs = (s.item.usedMs || 0) + it.minutes * 60000; s.item.nudged = false; banner.hidden = true; tick(); say(`Done. ${plural(it.minutes, 'minute')} on the clock for this part.`); return; }
      nb.minutes = it.minutes; offer({ text: `OK, ${plural(it.minutes, 'minute')}. Here is what fits.` }); return;
    }
    if (it.kind === 'tool') {
      const s = mine(); const here = s?.step?.conceptId;
      working(`Making ${harness.tools[it.tool].name.toLowerCase()}…`);
      const about = here || search(text, scope().concepts).find((x) => x.coverage > 0.5)?.concept.id || 'all';
      const item = await app.studio.make(it.tool, about); working(null);
      if (item) say({ text: `Here you go: ${item.title}.`, item: item.id }); else say('I could not make that from this material.');
      return;
    }
    const q = app.openQuestion;
    if (it.kind === 'command') {
      if (it.name === 'video') { const c = mine()?.step?.conceptId ? getConcept(learner, mine().step.conceptId) : search(text, scope().concepts)[0]?.concept || scope().concepts[0]; if (c) window.open(videoUrl(c.title), '_blank', 'noopener'); say(c ? `I opened a video search for ${c.title}. I search instead of picking, because models make up links.` : 'Tell me which topic you want a video about.'); return; }
      if (it.name !== 'hint' && command(it.name)) return;
      if (it.name === 'quiz') { const item = await app.studio.make('quiz'); if (item) app.studio.open(item.id); return; }
      if (it.name === 'break' || it.name === 'stop') { say('We are not in a session right now.'); return; }
      if (it.name === 'hint' && !q) { say('There is no open question right now.'); return; }
    }
    if (q) { working('Thinking of a hint…'); const x = await app.content.hint(q.concept, q.question, text); working(null); say({ title: 'Hint', text: x.text }); return; }
    await answer(text);
  }

  function submit() {
    const text = input.value.trim(); if (!text) return;
    input.value = ''; grow(); send(text).catch((e) => { working(null); say(`That did not work. ${e.message}`, false); });
  }
  const grow = () => { input.style.height = 'auto'; if (input.scrollHeight) input.style.height = `${Math.min(input.scrollHeight, 160)}px`; sendBtn.disabled = !input.value.trim(); };
  input.addEventListener('input', grow);
  // Pictures and files can be pasted or dropped straight into the chat.
  const given = (e, data) => { const list = [...(data?.files || [])]; if (list.length) { e.preventDefault(); app.addSources(list); } };
  input.addEventListener('paste', (e) => given(e, e.clipboardData));
  root.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  root.addEventListener('drop', (e) => given(e, e.dataTransfer));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });

  function drawChips() {
    const s = mine(); const type = s?.step?.type; const has = scope().concepts.length;
    const set = s ? (type === 'explain' ? ['Explain it more simply', 'This is too easy'] : ['quiz', 'review', 'guess'].includes(type) ? ['Give me a hint'] : []).concat(type === 'break' ? [] : ['I need a break']) : has ? ['Quiz me', 'Make flashcards', 'Make a mind map', 'I have 20 minutes'] : [];
    show(chips, set.map((t) => h('button', { type: 'button', onclick: () => send(t) }, t)));
    const small = matchMedia('(max-width: 60rem)').matches;
    input.placeholder = small && (s || has) ? 'Ask me anything' : s ? 'Ask a question about this lesson' : has ? 'Ask about your sources, or tell me what to learn next' : 'What do you want to learn?';
  }

  let empty = null;
  function clearEmpty() { empty?.remove(); empty = null; }
  function welcome() {
    empty = h('div', { class: 'welcome' }, h('h1', {}, 'What do you want to learn?'), h('p', {}, 'Name a topic below, or give me your notes: a PDF, a photo of your notebook, or a screenshot. I will break it down, set the time, teach it, and check that it sticks.'),
      h('div', { class: 'choices' }, pill('upload', 'Upload notes', () => app.addSources(), 'main'), ['How the kidney filters blood', 'Photosynthesis', 'Nuclear fission'].map((t) => pill(null, t, () => send(`Teach me ${t[0].toLowerCase()}${t.slice(1)}`)))));
    log.append(empty);
  }

  nb.thread.forEach((m) => log.append(render(m)));
  const sources = sourcesOf(learner, nb);
  if (!nb.thread.length && !sources.length) welcome();
  else if (!nb.thread.length) introduce(sources[0], scope().concepts);
  else if (!mine() && !nb.thread.slice(-1)[0].kind && scope().concepts.length && agenda().parts.length) { addMessage(nb, { who: 'tutor', kind: 'plan' }); log.append(render({ who: 'tutor', kind: 'plan' })); }
  grow(); drawPlan(); draw(); if (!mine()) toEnd();

  return { send, introduce, offer, draw, tick, command, replan: () => { drawPlan(); drawChips(); }, begin: () => { drawPlan(); draw(); } };
}
