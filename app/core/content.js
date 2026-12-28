// Gets the content for each step. For every piece it tries, in order:
//   1. what the pack's author wrote   (origin "pack")
//   2. what was already made and kept (origin "model")
//   3. the model, checked by code     (origin "model")
//   4. the student's own text         (origin "text")

import { clozeQuestions, hintFrom, readingExplanation, roughGrade } from './fallback.js';
import { containsAnswer, findQuote, questionProblems, strayNumbers, support, unsupportedSentences } from './grounding.js';
import { fill } from './harness.js';
import { guessType, keySentences } from './ingest.js';
import { openMisses, pickQuestions } from './learner.js';
import { parseJson, portable, schemaErrors } from './schema.js';
import { contentWords, hash, normalize, seededRandom, shuffle, splitSentences, wordCount } from './text.js';

const STYLES = {
  1: ['Ask what something is or what it does.', 'Ask which part or molecule does a job.', 'Ask what happens directly after something else.'],
  2: ['Ask WHY something happens.', 'Ask HOW one thing causes another.'],
  3: ['Describe a short patient case in 1 or 2 sentences, then ask which mechanism explains it.', 'Say that one part is blocked or fails, then ask what would happen.'],
};

const shorten = (text, max) => {
  let n = 0; const out = [];
  for (const s of splitSentences(text)) { n += wordCount(s); if (out.length && n > max) break; out.push(s); }
  return out.join(' ');
};

export class Content {
  /** llm may be null. It needs complete({ system, user, schema, maxTokens, temperature, priority }). */
  constructor({ harness, llm = null, rng = Math.random, log = () => {} }) {
    Object.assign(this, { harness, llm, rng, log });
    this.pending = new Map();
    this.stats = { asked: 0, kept: 0, rejected: 0, reasons: {} };
  }

  /** Runs one model task and returns checked JSON, or null. */
  async ask(task, vars, { check = () => [], schema = task.schema, priority = 1 } = {}) {
    if (!this.llm) return null;
    const model = this.harness.policy.model;
    let problems = [];
    for (let attempt = 0; attempt <= model.retries; attempt++) {
      this.stats.asked++;
      const fix = problems.length ? `\n\nYour last try was rejected because ${problems.slice(0, 3).join('; ')}. Fix that.` : '';
      let text;
      try {
        text = await this.llm.complete({
          system: this.harness.system, user: fill(task.prompt, vars) + fix, schema: portable(schema),
          maxTokens: task.maxTokens, temperature: (task.temperature ?? model.temperature) + attempt * 0.2, priority,
        });
      } catch (e) {
        this.log(task.id, 'error', e.message);
        return null;
      }
      const value = parseJson(text);
      problems = value ? schemaErrors(schema, value) : ['the reply was not complete JSON'];
      if (!problems.length) problems = check(value);
      if (!problems.length) { this.stats.kept++; return value; }
      this.stats.rejected++;
      for (const p of problems) this.stats.reasons[p] = (this.stats.reasons[p] || 0) + 1;
      this.log(task.id, 'rejected', problems.join('; '));
    }
    return null;
  }

  /** Two callers asking for the same thing share one request. */
  once(key, make) {
    if (!this.pending.has(key)) this.pending.set(key, make().finally(() => this.pending.delete(key)));
    return this.pending.get(key);
  }

  /** Type and key points. Needed before most other pieces. */
  map(concept) {
    if (concept.type && concept.points) return Promise.resolve(concept);
    return this.once(`map:${concept.id}`, async () => {
      const r = await this.ask(this.harness.tasks.map_concept, concept, {
        priority: 2,
        check: (v) => {
          const good = v.points.filter((p) => support(p, concept.passage) >= 0.5 && !strayNumbers(p, concept.passage).length);
          return good.length >= Math.min(3, v.points.length) ? [] : ['some points are not in the passage'];
        },
      });
      concept.type ||= r?.type || guessType(concept.passage);
      concept.points ||= r?.points.filter((p) => support(p, concept.passage) >= 0.5) || keySentences(concept.passage, 4);
      return concept;
    });
  }

  why(concept) {
    if (concept.why) return Promise.resolve({ origin: concept.origin === 'pack' ? 'pack' : 'model', ...concept.why });
    return this.once(`why:${concept.id}`, async () => {
      const r = await this.ask(this.harness.tasks.why_it_matters, concept, {
        priority: 3, check: (v) => (strayNumbers(`${v.importance} ${v.application}`, concept.passage).length ? ['it uses a number that is not in the passage'] : []),
      });
      if (!r) return { origin: 'text', points: concept.points || keySentences(concept.passage, 3) };
      // A surprising "fact" is where a small model is most likely to invent. No proof, no tidbit.
      const proven = findQuote(r.tidbit_quote, concept.passage) && support(r.tidbit, concept.passage) >= 0.5 && !strayNumbers(r.tidbit, concept.passage).length;
      concept.why = { importance: r.importance, application: r.application, tidbit: proven ? r.tidbit : null };
      return { origin: 'model', ...concept.why };
    });
  }

  explain(concept, level) {
    const saved = concept.explain[level];
    if (saved && !concept.needsReteach) return Promise.resolve({ origin: concept.origin === 'pack' ? 'pack' : 'model', ...saved });
    return this.once(`explain:${concept.id}:${level}`, async () => {
      const L = this.harness.policy.levels[level];
      const missed = openMisses(concept).slice(0, 3).map((m) => `- ${m.q}`).join('\n');
      // Sentences with almost nothing in common with the passage are cut. Doubtful ones stay, marked.
      const foreign = (x) => contentWords(x).length >= 4 && support(x, concept.passage) < 0.25;
      const trim = (list) => list.map((p) => splitSentences(p).filter((x) => !foreign(x)).join(' ')).filter(Boolean);
      const r = await this.ask(this.harness.tasks.explain, {
        ...concept, level_name: L.name, level_teach: L.teach,
        missed: missed ? `The student got these wrong, so make them clear without repeating the questions:\n${missed}\n` : '',
      }, {
        priority: 3,
        check: (v) => {
          const text = trim(v.paragraphs).join(' ');
          const out = [];
          if (strayNumbers(text, concept.passage).length) out.push('it uses a number that is not in the passage');
          if (wordCount(text) > 260) out.push('it is too long');
          if (!text || support(text, concept.passage) < 0.4) out.push('it strays from the passage');
          return out;
        },
      });
      if (!r) return saved ? { origin: concept.origin === 'pack' ? 'pack' : 'model', ...saved } : readingExplanation(concept);
      const paragraphs = trim(r.paragraphs);
      const made = { paragraphs, remember: foreign(r.remember) ? '' : r.remember, flagged: unsupportedSentences(paragraphs.join(' '), concept.passage) };
      if (!saved || concept.origin !== 'pack') concept.explain[level] = made;
      return { origin: 'model', ...made };
    });
  }

  /** Article names to look up, best first. */
  async terms(question, concept) {
    const r = await this.ask(this.harness.tasks.find_terms, { question, title: concept?.title || 'a new topic', passage: concept ? shorten(concept.passage, 200) : '(nothing yet)' }, { priority: 5 });
    return [r?.article, r?.broader].filter(Boolean);
  }

  /**
   * Explains again, following one of the guides in harness/teaching/ways/.
   * found comes from research() and may be empty. Returns null if the model could not do it.
   */
  async explainNew({ question = null, concept = null, found = [], previous = '', way = 'example', level = 1 }) {
    const guide = this.harness.ways[way]; const analogy = way === 'analogy';
    const own = concept ? shorten(concept.passage, found.length ? 200 : 400) : '';
    const all = [own, ...found.map((f) => f.text)].join('\n');
    // Words the student used are theirs, so repeating them is not a sign of invention.
    const base = `${concept?.title || ''} ${question || ''} ${all}`;
    const foreign = (x) => contentWords(x).length >= 4 && support(x, base) < 0.25;
    const trim = (list) => list.map((p) => splitSentences(p).filter((x) => !foreign(x)).join(' ')).filter(Boolean);
    const sound = (p) => support(p.real, base) >= 0.5;
    let repeats = 0; // worth one more try, but a similar explanation is better than none
    const r = await this.ask(this.harness.tasks[analogy ? 'explain_analogy' : 'explain_new'], {
      request: question ? `Answer the student.\nSTUDENT SAYS: ${question}` : `The student wants "${concept.title}" explained again in a new way.`,
      way_name: guide.name, guide: guide.guide, level_name: this.harness.policy.levels[level].name,
      previous: previous ? `\nEARLIER EXPLANATION, which did not work for them:\n${shorten(previous, 110)}\n` : '',
      passages: [own && `[The student's notes]\n${own}`, ...found.map((f) => `[${f.site}: ${f.title}]\n${f.text}`)].filter(Boolean).join('\n\n'),
    }, { priority: 5, check: (v) => {
      if (v.found === 'no') return [];
      const text = trim(v.paragraphs).join(' '); const out = [];
      if (strayNumbers(text, base).length) out.push('it uses a number that is not in the passage');
      if (wordCount(text) > 280) out.push('it is too long');
      if (!text || support(text, base) < 0.4) out.push('it strays from the passage');
      if (analogy && v.pairs.filter(sound).length < 2) out.push('the "real" parts must be named in the passage');
      if (analogy && support(v.analogy, guide.example) > 0.6) out.push('it reuses the example from the instructions, so choose a different familiar thing');
      if (!analogy && previous && support(text, previous) > 0.92 && !repeats++) out.push('it repeats the earlier explanation');
      return out;
    } });
    if (!r) return null;
    if (r.found === 'no') return { found: false };
    const paragraphs = trim(r.paragraphs);
    return { found: true, way, paragraphs, remember: foreign(r.remember) || strayNumbers(r.remember, base).length ? '' : r.remember,
      analogy: analogy ? { text: r.analogy, pairs: r.pairs.filter(sound), breaks: r.breaks } : null,
      flagged: unsupportedSentences(paragraphs.join(' '), base) };
  }

  /** True if the tool behind a technique can be filled for this concept right now. */
  canBuild(technique, concept) {
    if (technique.tool === 'explain_back') return true;
    if (concept.activities[technique.tool]) return true;
    return !!this.llm;
  }

  activity(concept, toolId) {
    const origin = concept.origin === 'pack' ? 'pack' : 'model';
    if (toolId === 'explain_back') return Promise.resolve({ origin: 'text', question: `Explain “${concept.title}” to a classmate who missed the lecture.`, points: concept.points });
    if (concept.activities[toolId]) return Promise.resolve({ origin, ...concept.activities[toolId] });
    return this.once(`act:${concept.id}:${toolId}`, async () => {
      const passage = concept.passage;
      const near = (s, min = 0.4) => support(s, passage) >= min && !strayNumbers(s, passage).length;
      const checks = {
        order_steps: (v) => [
          ...(new Set(v.steps.map(normalize)).size !== v.steps.length ? ['two steps are the same'] : []),
          ...(v.steps.filter((s) => near(s)).length < v.steps.length ? ['a step is not in the passage'] : []),
        ],
        compare_table: (v) => [
          ...(normalize(v.a) === normalize(v.b) ? ['the two things are the same'] : []),
          ...(v.rows.some((r) => normalize(r.a) === normalize(r.b)) ? ['a row says the same thing on both sides'] : []),
          ...(v.rows.filter((r) => near(`${r.a} ${r.b}`)).length < v.rows.length - 1 ? ['some rows are not in the passage'] : []),
        ],
        why_chain: (v) => (v.links.every((l) => near(l.fact) && near(l.why)) ? [] : ['a fact or reason is not in the passage']),
        analogy_card: (v) => (v.pairs.filter((p) => support(p.real, passage) >= 0.5).length < 2 ? ['the "real" parts must be named in the passage'] : []),
        worked_example: (v) => (v.steps.filter((s) => support(s, passage) >= 0.35).length < v.steps.length - 1 ? ['the steps must use facts from the passage'] : []),
      };
      const r = await this.ask(this.harness.tools[toolId], { ...concept, guide: this.harness.ways.analogy.guide }, { priority: 2, check: checks[toolId] });
      if (!r) return null;
      concept.activities[toolId] = r;
      return { origin: 'model', ...r };
    });
  }

  /** A short introduction to new material, and questions to start from. */
  async overview(title, concepts) {
    const points = concepts.slice(0, 10).flatMap((c) => (c.points || keySentences(c.passage, 2)).slice(0, concepts.length > 4 ? 1 : 3));
    const base = points.join(' ');
    const r = await this.ask(this.harness.tasks.source_overview, { title, points: points.map((p) => `- ${p}`).join('\n') }, {
      priority: 4, check: (v) => (support(v.summary, `${title} ${base}`) < 0.4 || strayNumbers(v.summary, base).length ? ['the summary is not based on the points'] : []),
    });
    return r ? { summary: r.summary, questions: [r.question1, r.question2, r.question3], origin: 'model' }
      : { summary: concepts.length > 1 ? `This covers ${concepts.length} things: ${concepts.slice(0, 6).map((c) => c.title.replace(/^The /, 'the ')).join('; ')}${concepts.length > 6 ? '; and more' : ''}.` : keySentences(concepts[0].passage, 2).join(' '), questions: [], origin: 'text' };
  }

  /**
   * Arguments for a Studio widget about one or more sections.
   * Returns { title, args, conceptId } or null if there is nothing good to show.
   */
  async widget(toolId, concepts, title) {
    const one = concepts[0]; if (!one) return null;
    const near = (s, c, min = 0.4) => support(s, c.passage) >= min && !strayNumbers(s, c.passage).length;
    const choice = (c) => c.bank.filter((q) => q.kind !== 'open' && !q.retired);

    if (toolId === 'study_guide') {
      return { title, args: { sections: concepts.slice(0, 80).map((c) => ({
        title: c.title, points: (c.points || keySentences(c.passage, 4)).slice(0, 8), remember: c.explain[1]?.remember || '',
        questions: c.bank.filter((q) => !q.retired && q.kind !== 'cloze' && q.level >= 2).slice(0, 2).map((q) => q.q),
      })) } };
    }
    if (toolId === 'mind_map' && concepts.length > 1) {
      return { title, args: { center: title.slice(0, 90), branches: concepts.slice(0, 12).map((c) => ({ label: c.title.slice(0, 120), items: (c.points || keySentences(c.passage, 3)).slice(0, 4).map((p) => p.slice(0, 280)) })) } };
    }
    if (toolId === 'mind_map') {
      const r = await this.ask(this.harness.tools.mind_map, one, { priority: 3, check: (v) => (v.branches.flatMap((b) => b.items).filter((x) => !near(x, one)).length > 1 ? ['some facts are not in the passage'] : []) });
      if (r) return { title: one.title, args: r, conceptId: one.id };
      await this.map(one);
      return { title: one.title, conceptId: one.id, args: { center: one.title.slice(0, 90), branches: one.points.slice(0, 6).map((p, i) => ({ label: `Key point ${i + 1}`, items: [p.slice(0, 280)] })).concat(one.points.length < 2 ? [{ label: 'Passage', items: keySentences(one.passage, 2) }] : []) } };
    }
    if (toolId === 'flashcards') {
      const cards = [];
      for (const c of concepts.slice(0, 4)) {
        const ready = choice(c).filter((q) => q.kind === 'mc' && q.level <= 2).map((q) => ({ front: q.q, back: q.correct }));
        if (ready.length >= 5) { cards.push(...ready); continue; }
        const r = await this.ask(this.harness.tools.flashcards, c, { priority: 3, check: (v) => {
          const bad = v.cards.filter((x) => !near(x.back, c) || containsAnswer(x.front, x.back));
          return bad.length > 1 ? ['some answers are not in the passage, or are given away by the question'] : [];
        } });
        if (r) cards.push(...r.cards.filter((x) => near(x.back, c) && !containsAnswer(x.front, x.back)));
        else cards.push(...ready, ...clozeQuestions(c, 1, 6 - ready.length, { rng: this.rng }).map((q) => ({ front: q.q, back: q.correct })));
      }
      return cards.length >= 3 ? { title, args: { cards: cards.slice(0, 40) }, conceptId: concepts.length === 1 ? one.id : null } : null;
    }
    if (toolId === 'match_pairs') {
      const pairs = [];
      for (const c of concepts.slice(0, 3)) {
        if (pairs.length >= 6) break;
        const ready = choice(c).filter((q) => q.kind === 'mc' && q.level === 1 && wordCount(q.correct) <= 4 && !/^(it|by|to)\b/i.test(q.correct)).map((q) => ({ term: q.correct, meaning: q.q }));
        const r = ready.length >= 4 ? null : await this.ask(this.harness.tools.match_pairs, c, { priority: 3, check: (v) => [
          ...(new Set(v.pairs.map((p) => normalize(p.term))).size < v.pairs.length ? ['a term is used twice'] : []),
          ...(v.pairs.some((p) => !near(p.meaning, c) || support(p.term, c.passage) < 0.5) ? ['a pair is not in the passage'] : []),
          ...(v.pairs.some((p) => containsAnswer(p.meaning, p.term)) ? ['a meaning gives its term away'] : [])] });
        pairs.push(...(r ? r.pairs : ready));
      }
      const seen = new Set();
      const unique = pairs.filter((p) => !seen.has(normalize(p.term)) && seen.add(normalize(p.term))).slice(0, 6);
      return unique.length >= 3 ? { title, args: { pairs: unique }, conceptId: concepts.length === 1 ? one.id : null } : null;
    }
    if (toolId === 'quiz') {
      const per = concepts.length === 1 ? 5 : Math.max(1, Math.floor(6 / Math.min(concepts.length, 6)));
      const questions = [];
      for (const c of concepts.slice(0, 6)) {
        for (const q of await this.questions(c, Math.min(c.level, 3), per)) questions.push({ question: q.q, correct: q.correct, wrong: q.wrong, ref: q.id, conceptId: c.id });
      }
      return questions.length ? { title, args: { questions } } : null;
    }
    // The practice tools work on one section, so choose the one that suits the tool best.
    const suits = { order_steps: 'process', compare_table: 'comparison' }[toolId];
    const best = concepts.find((c) => c.activities[toolId]) || concepts.find((c) => suits && (c.type || guessType(c.passage)) === suits) || one;
    const made = await this.activity(best, toolId);
    if (!made) return null;
    const { origin, ...args } = made;
    return { title: best.title, args, conceptId: best.id };
  }

  /** Fills in a tool from another MCP server, using one section. Its result is not checked. */
  async argumentsFor(tool, concept) {
    const full = tool.inputSchema || { type: 'object' };
    const wanted = Object.entries(full.properties || {}).filter(([k, v]) => ['string', 'array', 'object', 'number', 'integer', 'boolean'].includes(v.type) && ((full.required || []).includes(k) || (full.required || []).length === 0));
    const schema = { type: 'object', properties: Object.fromEntries(wanted), required: wanted.map(([k]) => k) };
    if (!wanted.length) return {};
    return this.ask({
      id: 'external_tool', maxTokens: 600, temperature: null, schema,
      prompt: 'Fill in the inputs for a study tool, using only the PASSAGE.\n\nTOOL: {{name}}. {{about}}\nINPUTS:\n{{inputs}}\n\nPASSAGE titled "{{title}}":\n{{passage}}',
    }, { name: tool.title || tool.name, about: String(tool.description || '').slice(0, 600), title: concept.title, passage: concept.passage,
      inputs: wanted.map(([k, v]) => `- ${k} (${v.type}): ${String(v.description || '').slice(0, 200)}`).join('\n') }, { priority: 3 });
  }

  /** Makes sure there are n questions at this level that the student can be asked. */
  async questions(concept, level, n, { open = false } = {}) {
    const have = () => pickQuestions(concept, level, n, { kind: open ? 'open' : 'choice', rng: this.rng });
    const fresh = () => have().filter((q) => !concept.seen[q.id] || concept.misses[q.id]?.open).length;
    // Reuse is fine for authored questions. For made ones, prefer new ones while there is a model.
    if (have().length < n || (this.llm && fresh() < Math.ceil(n / 2))) {
      await this.once(`q:${concept.id}:${level}:${open}`, () => (open ? this.makeOpen(concept, n) : this.makeQuestions(concept, level, n)));
    }
    if (!open && have().length < n) {
      concept.bank.push(...clozeQuestions(concept, level, n - have().length, { exclude: concept.bank.map((q) => q.id), rng: this.rng }));
    }
    return have();
  }

  async makeQuestions(concept, level, n) {
    if (!this.llm) return;
    await this.map(concept);
    const styles = STYLES[Math.min(level, 3)];
    const facts = shuffle(concept.points.length ? concept.points : keySentences(concept.passage, 5), this.rng);
    let made = 0;
    for (let i = 0; i < n + 1 && made < n; i++) {
      const asked = concept.bank.filter((q) => q.level === level).slice(-4).map((q) => `- ${q.q}`).join('\n');
      const q = await this.makeOne(concept, level, facts[i % facts.length], styles[i % styles.length], asked);
      if (q) { concept.bank.push(q); made++; }
    }
  }

  async makeOne(concept, level, focus, style, asked) {
    const shape = (v) => ({ q: v.question, correct: v.correct, wrong: [v.wrong1, v.wrong2, v.wrong3], evidence: v.quote, why: v.why });
    const known = new Set(concept.bank.map((q) => q.id));
    const r = await this.ask(this.harness.tasks.write_question, {
      ...concept, focus, style, avoid: asked ? `\nDo not repeat these questions:\n${asked}\n` : '',
    }, { check: (v) => [...questionProblems(shape(v), concept.passage, level), ...(known.has(hash(v.question)) ? ['it repeats an earlier question'] : [])] });
    if (!r) return null;
    const item = { id: hash(r.question), level, kind: 'mc', origin: 'model', ...shape(r) };
    item.evidence = findQuote(item.evidence, concept.passage);
    return (await this.agrees(concept, item)) ? item : null;
  }

  /** The model answers its own question with the key hidden. No match, no question. */
  async agrees(concept, item) {
    const options = shuffle([item.correct, ...item.wrong], this.rng);
    const r = await this.ask(this.harness.tasks.check_question, {
      ...concept, question: item.q, options: options.map((o, i) => `${'ABCD'[i]}. ${o}`).join('\n'),
    });
    const ok = !!r && options['ABCD'.indexOf(r.choice)] === item.correct;
    if (!ok) this.log('check_question', 'rejected', 'the model chose a different answer the second time');
    return ok;
  }

  async makeOpen(concept, n) {
    if (!this.llm) return;
    for (let i = 0; i < n; i++) {
      const asked = concept.bank.filter((q) => q.kind === 'open').map((q) => `- ${q.q}`).join('\n');
      const r = await this.ask(this.harness.tasks.write_open_question, { ...concept, avoid: asked ? `\nDo not repeat these:\n${asked}\n` : '' }, {
        check: (v) => (v.points.every((p) => support(p, concept.passage) >= 0.5) ? [] : ['a point is not in the passage']),
      });
      if (r) concept.bank.push({ id: hash(r.question), level: 4, kind: 'open', origin: 'model', q: r.question, points: r.points });
    }
  }

  /** The full quiz for a lesson, including the explain-back that ends level 2. */
  async quiz(concept, level) {
    await this.map(concept);
    const n = this.harness.policy.levels[level].questions;
    const explainBack = { id: `explain-${concept.id}`, level: 2, kind: 'open', origin: 'text', q: `In your own words, explain “${concept.title}”. What happens, and why?`, points: concept.points };
    if (level === 2) return [...await this.questions(concept, 2, n - 1), explainBack];
    if (level === 4) {
      const open = await this.questions(concept, 4, n, { open: true });
      // No model and no authored level 4 questions: explain it all from memory.
      return open.length ? open : [{ ...explainBack, level: 4, q: `Without looking: explain “${concept.title}” from start to finish.` }];
    }
    return this.questions(concept, level, n);
  }

  /** One easy question asked before teaching. Not saved as an answer. */
  async guess(concept) {
    const authored = pickQuestions(concept, 1, 1, { kind: 'choice', rng: this.rng })[0];
    if (authored) return authored;
    return clozeQuestions(concept, 1, 1, { rng: seededRandom(concept.id) })[0] || null;
  }

  /** Marks an open answer against its key points. */
  async grade(question, answer) {
    const points = question.points;
    if (wordCount(answer) < 4) return { marks: points.map(() => 'no'), feedback: 'Write a few sentences, even if you are unsure. Trying to recall it is what makes it stick.', by: 'rule' };
    if (this.llm) {
      const keys = points.map((_, i) => `p${i + 1}`);
      const schema = {
        type: 'object', required: [...keys, 'feedback'],
        properties: { ...Object.fromEntries(keys.map((k) => [k, { type: 'string', enum: ['yes', 'partly', 'no'] }])), feedback: { type: 'string', minLength: 5, maxLength: 500 } },
      };
      const r = await this.ask(this.harness.tasks.grade_explanation, {
        question: question.q, answer, points: points.map((p, i) => `p${i + 1}. ${p}`).join('\n'),
      }, { schema, priority: 4 });
      if (r) return { marks: keys.map((k) => r[k]), feedback: r.feedback, by: 'model' };
    }
    return { marks: roughGrade(points, answer), feedback: null, by: 'words' };
  }

  /** A hint that never contains the answer. */
  async hint(concept, question, message = 'Can I have a hint?') {
    const task = this.harness.tasks.give_hint;
    if (this.llm) {
      try {
        const text = (await this.llm.complete({
          system: this.harness.system, user: fill(task.prompt, { ...concept, question: question.q, message }),
          maxTokens: task.maxTokens, temperature: 0.3, priority: 5,
        })).trim();
        const answers = question.kind === 'open' ? question.points : [question.correct];
        if (text && !answers.some((a) => containsAnswer(text, a))) return { text, origin: 'model' };
        this.log('give_hint', 'rejected', 'the hint gave the answer away');
      } catch (e) { this.log('give_hint', 'error', e.message); }
    }
    return { text: hintFrom(question), origin: 'text' };
  }

  /** Starts slow work early, while the student is still reading. */
  prepare(concept, level) {
    return this.quiz(concept, level).catch((e) => this.log('prepare', 'error', e.message));
  }
}

export const markScore = (marks) =>
  marks.reduce((n, m) => n + (m === 'yes' ? 1 : m === 'partly' ? 0.5 : 0), 0) / (marks.length || 1);
