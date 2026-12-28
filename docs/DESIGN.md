# How Rounds works

## The main idea

The original plan asked the model to run everything: read the folders, choose a method, build tools, teach, test, and write up what worked. The design was made for a 3B model, which cannot do that reliably. The tutor now uses a 70B model on a server, which is far better at writing lessons. The split below is still right. Code is free, instant and the same every time, and even large models state false things fluently. It also means the tutor keeps working when the model is off.

So the work is split:

| Code decides | The model writes |
|---|---|
| What comes next | One explanation at the student's level |
| When to quiz, review or rest | One question at a time |
| When a level is passed | The content for one practice tool |
| Which technique to try | Hints, and answers in the chat |
| Whether the model's work is good enough | Marks for written answers, which the student can change |

To the student it still feels like one teacher in charge.

## From your folders to these

| Your folder | Now | Why |
|---|---|---|
| Teaching | `harness/teaching/` | One short file per technique, with its evidence, so each can be tested, added or retired alone |
| Tools | `harness/tools/`, `app/mcp/` and `app/ui/widgets.js` | The model fills in a tool. It does not write the software. Code written by a model can break and would run on the student's page |
| Summary | The learner record in the browser | A GitHub page cannot save files back to the repository, and student records should not be public. **Download my notes** gives the readable version |
| Concepts | `harness/concepts/` (ready-made packs) and the learner record (what the student knows) | The old Summary and Concepts folders both held learned concepts. Now each fact has one home |
| System | `harness/system/` | One short set of rules, plus one small prompt per task |
| (new) | `harness/policy.json` | Every number the tutor decides by, in one place |
| (new) | `harness/evals/` | A way to tell whether a change made the tutor better or worse |

## The server

The site is public, so the server's address is too. `server/src/relay.js` keeps it narrow:

- Only sites listed in `ALLOWED_ORIGINS` may use it. This stops other websites, but a determined person with a script can get around it. The access code is the real lock.
- It writes the system prompt itself, so it is not a free chatbot for others.
- It limits the size of each request and how many one address can make in a minute.
- It stores nothing and never logs student text.
- On Cloudflare's free plan, the worst a misuser can do is use up that day's allowance.

If the server is busy the site waits and tries again. If the allowance runs out it says so once and carries on without the model.

## How the tutor takes charge

1. The student names a topic or adds notes. A topic is looked up on Wikipedia, side sections such as history are left out, and at most eight are used.
2. Code splits the material into sections and works out the time for each: reading speed, practice, and the number and kind of questions (`time` in `policy.json`).
3. It plans one sitting from whole lessons that fit the time, adds breaks, and says how much is left for later days.
4. When the session starts, the side panels close, each part gets a countdown, and the lesson runs in the chat. At zero the tutor offers the quiz or five more minutes. It never cuts the student off.
5. Finished lessons change the student's pace, so later plans fit them better.

Clear requests ("I have 30 minutes", "make flashcards", "I need a break") are read by code in `app/core/intent.js`, so they always work. Everything else is a question for the model, or a request for a hint while a quiz question is open.

## Widgets through MCP

Every widget is an MCP tool. The model fills in the arguments, code checks them against the source, and the built-in MCP server checks them against the tool's schema before anything is drawn. The tutor can connect to other MCP servers the same way. If their tools have a web view (the MCP Apps extension), it runs in a sandboxed frame with no access to the page and can load only from addresses its server declared.

## A session

1. **Warm-up.** Up to three due reviews from different concepts. Missed questions come first.
2. **Why it matters.** Importance, where it is used, and one memorable fact. The fact is dropped unless its source is found in the passage.
3. **Guess first.** One question that does not count.
4. **Learn.** An explanation for the student's level.
5. **Practice.** One technique, chosen by the selector.
6. **Quiz.** A miss brings a hint and a second try, then the proof in the passage. Only first tries count.
7. **Wrap up.** The result, what will come back, and one sentence in the student's own words.

Steps 2 and 3 appear only the first time. A break is offered after a full work block, or sooner if most of the last four answers were wrong and the student has worked for at least 12 minutes.

## Levels

| Level | Questions | To pass | Opens |
|---|---|---|---|
| 1 Recognize | 5 on facts | 80% | At once |
| 2 Explain | 3 on how and why, 1 in your own words | 75% | At once |
| 3 Apply | 3 on cases | 2 of 3 | The next day |
| 4 Master | 2 open questions | Both | 3 days after starting |
| Mastered | Level 4 again | Both | 7 days after starting |

This keeps the plan's rule of more tests at low levels and fewer, harder ones at high levels. The waiting days are new. Passing everything in one evening shows short-term memory, not mastery.

## How it learns about the student

Each technique has a score. After a lesson, the next review **on a later day** decides whether the technique gets credit. The selector (Thompson sampling, in `selector.js`) then favors techniques that worked and still tries the others.

- Quiz scores right after a lesson are not used, because methods that feel easy often do well at first and fade.
- Results stay hidden until a technique has five delayed reviews. Before that they are mostly luck. Even then, treat them as a hint, since some concepts are simply harder than others.
- After a failed lesson the tutor switches technique.

The plan spoke of the student's **learning style**. Reviews have not found that matching teaching to a preferred style (visual, auditory and so on) improves learning. Tracking what a student actually remembers keeps the useful part of that idea.

## Checks on the model

Nothing the model writes is shown until code has checked it.

- **Form.** Every reply must match a schema. The runtime enforces the format, and code checks lengths and counts.
- **Proof.** Each question must quote the passage. Code looks for the quote.
- **Numbers.** Numbers that are not in the passage cause a retry.
- **Reversed facts.** Pairs such as raises and lowers, or afferent and efferent, are compared with the closest source sentence.
- **A second opinion.** The model answers each new question again with the key hidden. If the answers differ, the question is dropped.
- **Leaks.** Hints that contain the answer are replaced.
- **Explanations.** Sentences unrelated to the passage are cut. Doubtful ones are marked for the student.

If the model fails twice, the tutor uses the student's own text: the passage, key sentences and fill-in-the-blank questions. That is also how it works with no model at all.

These checks compare words. They cannot tell that a well-worded sentence is false, and the second opinion comes from the same model, so it can repeat its own mistake. A person still has to read a sample of the output, which is what `eval-report.md` is for.

## Evidence behind the design

Looked up while building this (December 2026):

- Dunlosky et al. 2013, *Psychological Science in the Public Interest*. Practice testing and spaced practice rated highest of ten techniques.
- Pashler et al. 2008, same journal, and Hattie & O'Leary 2025, *Educational Psychology Review*. No good evidence for matching teaching to learning styles.
- Bastani et al. 2025, *PNAS*. Students with an unrestricted chatbot scored 17% lower on a later exam than students without one. A version that gave hints largely removed the harm. This is why the chat switches to hints during a quiz.
- Kestin et al. 2025, *Scientific Reports*. Students learned more in less time with a carefully designed AI tutor than in an active-learning class. That tutor was given correct solutions in advance, as the packs here do.

The other sources named in the technique files were cited from general knowledge and not looked up. Check them before quoting them.

## Good next steps

1. Run `npm run eval` on the real model and fix the weakest score first.
2. Make packs for your real courses. Have a stronger model draft the questions, review them yourself, and save them in the format of `starter.json`. Reviewed questions beat anything a model writes live.
3. Have a few students use it for two weeks. Compare what they remember on material studied with and without it.
4. Try other models. Change `MODEL` in `server/wrangler.jsonc` to another Cloudflare model that supports JSON Mode, or change the Ollama model name, and run the eval again.

## Pictures become text first

The model that teaches cannot see. A second model turns each picture into text once, and the student checks that text beside the picture. After that every existing check (quotes, stray numbers, blind answers) works as it does for typed notes. Those checks compare against the text, so they cannot catch a misread label. That is why the student's check comes before anything is taught.

Pictures are stored apart from the student's record, because the record is saved after almost every click.

## Looking past the student's sources

At first the tutor used only the student's sources. That kept it from inventing, but when a source was thin or its wording did not click, the tutor had nothing else to offer. It now looks up other pages and gives the model both. The rule is still "say only what a passage backs up"; there are just more passages. Each page part has to share enough words with the topic, or it is dropped.

The model is shown its earlier explanation and given one guide from `harness/teaching/ways/` with steps and a good example. Without that it repeats itself. The guide is chosen by the kind of material, what has already been tried on it, and how this student did on quizzes after each way.

Quizzes still come only from the student's material, because that is what their course will test.
