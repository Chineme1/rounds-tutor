# Rounds

A study tutor that runs in the browser with Llama 3.3 70B. Tell it what you want to learn, or give it your notes. It takes charge from there: it splits the material into parts, decides how long each should take, teaches them, keeps time, tests you and plans your reviews.

Each subject is a notebook with three panels:

- **Sources**: your notes, PDFs and articles, split into sections.
- **Chat**: where the tutor teaches. You can ask questions at any time, and the small numbers link to your source.
- **Studio**: today's plan, plus flashcards, quizzes, mind maps, study guides and other widgets.

Things you can type: "teach me photosynthesis", "I have 30 minutes", "let's start", "make flashcards", "explain it more simply", "this is too easy", "give me a hint", "I need a break", "stop".

Students download nothing and need no account. There are two parts:

- **The site**, on GitHub Pages. It runs the lessons and keeps each student's material and progress in their own browser.
- **The server**, a small Cloudflare Worker that runs the model. It sees only the section being studied, what the student types and any pictures they add, and it stores nothing.

## Put it on GitHub Pages

1. Create a new **public** repository on GitHub, for example `rounds-tutor`. Pages is free only for public repositories.
2. In a terminal, from this folder:

   ```bash
   git init -b main
   git add .
   git commit -m "Rounds tutor"
   git remote add origin https://github.com/YOUR-NAME/rounds-tutor.git
   git push -u origin main
   ```

3. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
4. Open the **Actions** tab, choose **Test and publish**, and press **Run workflow**. The first push may have failed because Pages was not on yet.
5. Your tutor is at `https://YOUR-NAME.github.io/rounds-tutor/`.

Anything you commit is public. Do not commit textbooks, class notes or a backup of your progress. Add them inside the app instead, where they stay in your browser.

## Other sources

When the student's sources do not answer a question, or they ask for "another way" or "a different source", the tutor looks on Simple English Wikipedia, Wikipedia and Wikibooks. It explains from what it finds and links to the pages it used. Each time it follows a different guide from `harness/teaching/ways/`. An analogy is the one part that does not come from a source, so it is shown apart from the facts and marked as the tutor's own.

Lessons still start from the student's own material, and quizzes are written only from it. Students can turn off automatic lookups in **Settings**. Only a short search phrase is sent to these sites. The code is in `app/core/research.js`.

## Pictures

Students can add photos of notes, screenshots, diagrams and scanned PDFs, by choosing, dropping or pasting them. Up to 20 pictures or scanned pages can be read at once.

1. The browser shrinks each picture and removes hidden data such as where a photo was taken.
2. The server sends it to a second model that can see (`VISION_MODEL` in `server/wrangler.jsonc`), because the main model reads only text.
3. The student checks the text beside the picture and fixes mistakes. Sentences still marked `[unclear]` are left out.
4. From there the tutor works as it does with any other notes. The picture is saved in the student's browser and shown during the lesson.

Picture reading works only with the server. A server deployed before this feature existed has to be deployed again. If Cloudflare withdraws the vision model, put another one that accepts pictures in `VISION_MODEL` and deploy.

Pictures use the same daily allowance as everything else. Do not add pictures that show patient information.

## Set up the server

You need a free Cloudflare account and Node 20 or later. No credit card and no AI key.

1. Create an account at cloudflare.com.
2. Open `server/wrangler.jsonc` and set `ALLOWED_ORIGINS` to your site, for example `https://YOUR-NAME.github.io`. Leave out the folder name and the last slash.
3. In a terminal:

   ```bash
   cd server
   npx wrangler login
   npx wrangler deploy
   ```

   The first time, it asks you to choose a `workers.dev` name. It then prints an address such as `https://rounds-tutor.YOUR-NAME.workers.dev`.
4. Put that address in `app/site.js`:

   ```js
   export const SERVER_URL = 'https://rounds-tutor.YOUR-NAME.workers.dev';
   ```

5. Commit and push. When the site has published, the top corner should say **Llama is on**.

**To limit it to your own students**, run `npx wrangler secret put ACCESS_CODE` in the `server` folder and type a code. Students enter it once in **Settings**. Without a code, anyone who finds your site can use the day's allowance.

### What it costs

Cloudflare's free plan gives 10,000 units ("neurons") a day, shared by everyone who uses your tutor. One new lesson from a student's own material uses roughly 450 to 600, so that is **about 15 to 20 new lessons a day in total**. This is an estimate from the size of the prompts, so check the real use in the Cloudflare dashboard. The starter pack uses very little, because its lessons are already written.

On the free plan the model simply stops for the day when the allowance runs out, and students can keep studying without it. It cannot run up a bill. On Cloudflare's paid plan, extra use is charged, at roughly half a US cent for each new lesson.

If you need more lessons, make packs for your course (`harness/concepts/`). Everyone can then study them at almost no cost.

## Or run a model on your own computer

This is under **Run a model on this computer instead** in **Settings**. It needs no server, but the model has to be downloaded.

**In the browser.** Use a current Chrome or Edge. Pick a model, then press **Download and start**. It downloads once and then loads from your computer.

| Model | Download | Graphics memory | Use it when |
|---|---|---|---|
| Llama 3.1 8B | about 4.5 GB | about 5 GB, or 6 GB on some chips | You have a good graphics card or a Mac with 16 GB or more |
| Llama 3.2 3B | about 1.7 GB | about 2.3 GB | The 8B model does not start or is too slow |
| Llama 3.2 1B | about 0.7 GB | about 1 GB | Nothing else fits. More of its work is rejected |

**In Ollama.** Often faster, and it does not depend on the browser's graphics support.

1. Install Ollama from ollama.com and run `ollama pull llama3.1:8b` (about 4.9 GB).
2. Let your site use it. Give only your site's address, not `*`, which would let any website use your model.
   - **Mac:** `launchctl setenv OLLAMA_ORIGINS "https://YOUR-NAME.github.io"`, then quit and reopen Ollama. Repeat after a restart.
   - **Windows:** `setx OLLAMA_ORIGINS "https://YOUR-NAME.github.io"`, then quit Ollama from the taskbar and reopen it.
   - **Linux:** run `sudo systemctl edit ollama`, add `[Service]` and `Environment="OLLAMA_ORIGINS=https://YOUR-NAME.github.io"`, then `sudo systemctl restart ollama`.
3. In **Settings**, press **Connect to Ollama**. Chrome asks whether the site may reach your computer. Choose **Allow**. Safari may block this. If so, run the site locally.

## Run it locally

You need Node 20 or later. There is nothing to install.

```bash
npm start        # opens on http://localhost:8080
npm test         # checks the engine and every harness file
npm run eval     # tries the prompts on a real model in Ollama
```

**Run `npm run eval` before you rely on the tutor**, then read `eval-report.md`. Use `npm run eval -- --save` to keep the result. Later runs fail if a change makes the tutor worse.

To test your server instead of Ollama, run `npm run eval -- --server https://YOUR-SERVER`. This can use most of a day's free allowance. If you set an access code, put `ACCESS_CODE=yourcode` in front.

To compare two models, run `npm run eval -- --save`, then `npm run eval -- --model llama3.2:3b`.

## Change how it teaches

| To change | Edit |
|---|---|
| How it explains something another way (analogies, examples, what goes wrong and so on) | `harness/teaching/ways/`. Its README shows how to add one |
| Levels, pass marks, review gaps, break rules, lesson times | `harness/policy.json` |
| What the model is told | `harness/system/` |
| Teaching techniques | `harness/teaching/techniques/` |
| Widgets, and what they ask the model for | `harness/tools/` |
| Ready-made concepts | `harness/concepts/` |

New files also go in `harness/manifest.json`. After editing `harness/system/tutor.md` or `harness/system/tasks/read_image.md`, run `npm run sync` and deploy the server again. Run `npm test` after each change. It says in plain words what is missing.

A new built-in widget needs two parts: a file in `harness/tools/` with a schema, and a screen in `app/ui/widgets.js`.

## Widgets and MCP

The widgets are tools on a small MCP server inside the page (`app/mcp/widgets.js`). MCP (Model Context Protocol) is the common way for AI apps to use tools. Because the tutor speaks it, you can add other people's widgets without changing the code: open **Settings → Widget servers (MCP)** and enter the server's address. Its tools appear as buttons in the Studio.

An outside server must be reachable by websites (it must allow CORS) and must not need a sign-in. Text from the section you are studying is sent to it, so add only servers you trust. Its widgets run in a sealed frame that cannot read the tutor or your record.

`docs/DESIGN.md` explains how it works and why.

## The weekly update

Every Monday a GitHub Action searches Europe PMC for new reviews about how people learn and opens an issue that lists them. You decide what to add. The steps are in `harness/teaching/inbox/README.md`.

GitHub turns off scheduled actions in a public repository after 60 days without activity. You can turn it back on in the **Actions** tab.

## Know its limits

- The model can be wrong. The checks catch invented quotes, stray numbers and some reversed facts, but not everything. Use **This question is wrong** when you see a bad one.
- The starter pack was written by Claude and has not been reviewed by a clinician.
- Progress lives in one browser. Download a backup from **Settings** to move it or keep it safe.
- PDFs must contain real text. Scans need text recognition first. Figures and tables are not read.
- The section being studied goes to Cloudflare. Never add patient information.
- The daily allowance is shared, so one very busy student can use it up.
- This is for studying, not medical advice.

Built with Llama. See `NOTICE.txt`.
