# Patrika IAS

*Made by **Anurag Verma**, BPSC 70th (LEO).*

A daily UPSC current-affairs desk: every morning it ingests **The Hindu**, **Indian Express** and **PIB**, keeps what matters for the Civil Services exam, and marks each report with desk highlights, an *In short*, the GS paper, syllabus tags, Mains links, quotable case laws, data, committees and best practices, plus quiz questions.

- **Web app:** React 18 + Vite + React Router, plain CSS with dark, light and system themes, a PWA service worker for offline use. Newspaper PDFs, scans and photos are read in the browser (pdf.js, pdf-lib, Tesseract OCR).
- **API:** Node 22 + Express, run as a Netlify Function. Postgres (Netlify Database) with full-text search; files in Netlify Blobs.
- **Long jobs:** the news run, AI reading of pages, answer marking and Telegram checks run in a Netlify background function; two scheduled functions start the news run (05:45 and 09:45 IST) and the Telegram checks (every 30 minutes).
- **Ingestion:** RSS → Readability extraction → LLM enrichment (Anthropic or any OpenAI-compatible model) with a rule-based fallback.
- **Runs anywhere else too:** locally (and in Docker) the same code uses an embedded Postgres (PGlite) and the file system, with no setup.

## Prelims and Mains

Every report is prepared for both stages, by the AI when a key is set and by a rule-based fallback otherwise (the sample reports carry hand-written angles):

- **Prelims angle:** what is *in the news* (places, species, schemes, institutions, reports and indices, constitution and law, science terms) with a one-line note on each, plus facts to remember and the report's practice questions. A Prelims score (0–10) ranks reports in the Prelims lens.
- **Mains angle:** the issue in one line, background, points in favour, concerns, way forward, words worth using, the linked previous-year question, and a probable question with its marks. A Mains score ranks reports in the Mains lens.

Where it shows:

| Place | What it does |
|---|---|
| Home lens: All / Prelims / Mains | Re-orders the day's reports; Prelims shows the in-the-news names on each card, Mains shows the issue |
| Report side panel | Four tabs: Key points, Prelims, Mains, My notes. Any fact or point can be saved to My notes, filed under Prelims or Mains |
| Prelims desk (`/prelims`) | The day's in-the-news items grouped by category, facts to remember, practice links, and an archive searchable by category |
| Mains desk (`/mains`) | Today's answer question, the day's issues with their points, your recent answers, links to GS topics and quotable material |
| Answer writing (`/mains/write`) | Answer-booklet editor with word count and exam timer (7 min for 10 marks, 11 for 15). Feedback scores the answer and comments on structure, the directive word, points made and missed, terms and evidence, length, and a stronger opening and ending. With an AI key it is a UPSC-style examiner review and handwritten pages can be photographed and read; without one, a transparent quick check is used |

## Design

The look is built from the UPSC world rather than a generic news app: pale green noting-sheet paper, a buff file-cover sidebar, **green ink** for the desk's marks and **blue pen** for your own (marked paragraphs are side-lined in the margin, as officers mark files), **OMR rose** for everything Prelims (quiz options are OMR bubbles) and **answer-booklet blue** for Mains (answers are written on ruled booklet paper). Type is Martel for reading and Mukta for the interface, both Indian-designed families with Devanagari, so Hindi editions can follow. Light, dark and system themes.

## Deploy on Netlify

Everything runs on Netlify: the site, the API, the database, file storage and the schedules.

1. **Put the code on GitHub** (or GitLab or Bitbucket): create an empty repository, then in this folder:
   ```bash
   git init && git add . && git commit -m "Patrika IAS"
   git remote add origin https://github.com/<you>/patrika-ias.git && git push -u origin main
   ```
2. **Import it on Netlify:** *Add new project → Import an existing project*, pick the repository. The build settings come from `netlify.toml` (build `npm run build`, publish `web/dist`, functions in `netlify/functions`), so leave them as they are and deploy.
   - The database is created for the project on the first deploy (the code uses `@netlify/database`), and `netlify/database/migrations` sets up the tables. The first visit fills it with the syllabus, sample reports and sample questions.
   - Uploaded pages and handwritten answers go to Netlify Blobs; nothing to set up.
3. **Set environment variables** (*Project configuration → Environment variables*), then redeploy:

   | Variable | Why |
   |---|---|
   | `LLM_API_KEY` (+ `LLM_PROVIDER`, `LLM_MODEL`) | AI marking of reports, reading of scans and photos, handwritten answers and examiner-style feedback. Without it the site works with rule-based marking and OCR in the browser |
   | `ADMIN_EMAILS` | Who runs the desk. If empty, the first account registered becomes the admin, so register yours first |
   | `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, `TELEGRAM_SESSION` | Only for private Telegram channels and PDF downloads (see below). Public channels need nothing |

4. **Open the site, register, and go to Desk → Run the news** to fill today's edition without waiting for 05:45. Remove the sample reports there once real ones arrive.

Things to know:

- The news run, AI page reading, answer marking and Telegram checks use a **background function** (up to 15 minutes; long runs continue in a fresh one). Scheduled functions run only on published deploys, not deploy previews.
- Requests to the API are limited to 6 MB, so the browser reads big PDFs itself and sends only the text it found, or one page at a time when the AI has to read a scan.
- Live quiz rooms refresh about once a second (Netlify Functions have no WebSockets).
- A drag-and-drop deploy will not work: functions and the database need a Git deploy or the Netlify CLI.

**Without GitHub, from your computer** (Node 22+):

```bash
npm install
npx netlify-cli@latest login
npx netlify-cli@latest deploy --build          # first a preview: creates the project and its database
npx netlify-cli@latest deploy --build --prod   # then the live site
```

The first command asks you to create a new project; pick your team and a name. If the first deploy stops at `createSiteDatabase` with "Access Denied", run the preview command again before `--prod`.

## Run it on your computer

```bash
# Node 22+
npm install
npm run dev            # API on :8787 with reload, web on :5173
```

Or `npm run build && npm start` and open http://localhost:8787. The local database (PGlite, a real Postgres in a file) lives in `server/data` and is set up and seeded on first start. Copy `.env.example` to `.env` to add an AI key. `npm run seed -- --reset` starts over. `docker build -t patrika . && docker run -p 8787:8787 -v patrika:/data patrika` runs it in a container.

## Ingesting real news

```bash
npm run ingest                          # locally: today's edition (IST), items from the last 30 h
node server/src/ingest/run.js --edition 2026-11-28 --since-hours 36
```

On the site, admins use **Desk → Run the news now**. It also runs on its own at 05:45 and 09:45 IST. A run is in three steps that survive being cut short: new feed items go into a queue, each is read and marked, then the best are placed in the edition. The desk shows the queue and each run's problems.

Pipeline (`server/src/ingest/`):

| Step | File | What it does |
|---|---|---|
| Sources | `sources.js` | RSS feeds per paper, URL skip rules (sport, cities, entertainment…), edition size, Do-not-miss count |
| Fetch | `fetch.js` | Parses the feeds, de-duplicates, downloads each page, extracts paragraphs, byline and image with Mozilla Readability |
| Enrich | `enrich.js` | LLM returns relevance, type, short title, kicker, summary, subject → GS paper/topic, In short bullets with **bold** terms, desk marks (verbatim sentences), keywords, case laws, key data, committees, best practices, 1–2 Prelims MCQs. Without a key, a heuristic does TF-scored extractive In short/marks, a keyword classifier, regex case-law/committee extraction and a numeric cloze MCQ |
| Save | `pipeline.js` | Writes the report, links it to the best matching Mains PYQ of its topic, upserts entities with citations, stores quiz questions, tops up Do-not-miss |
| Run | `run.js` | Queues new items, reads and marks them in batches, then ranks by relevance, keeps the best `MAX_PER_EDITION`, orders News → Explained → Editorials, logs to `ingest_log` |

Taxonomy (GS papers, subjects, keywords, syllabus points and tags) lives in `server/src/taxonomy.js`.

> Republishing full newspaper text needs permission from the publishers. Each report links to the original, and the reader shows a source credit line; check the papers' terms before going live.

## Uploading a paper (for papers the feeds do not cover)

**Upload paper** in the nav (`/upload`) takes an e-paper PDF, photos of the pages (JPG, PNG, WebP; several at once are read as pages in name order), a `.txt` or a saved `.html` page.

1. **Read.** Most of the reading happens in your browser (`web/src/lib/reader.js`), so a 60 MB e-paper never has to be uploaded:
   - *PDF with a text layer:* `segment.js` reads every text item's position and font size, finds the body size and the column gutters, treats clearly larger lines as headlines, and gives each body line to the nearest headline above it whose columns cover it. So a three-column lead, a single-column side story and a full-width story below come out as separate reports. Running heads and feet are dropped, bylines and datelines are picked out, hyphenated line breaks are rejoined, and text at the top of a page with no headline is joined to the last report of the previous page.
   - *Scanned PDF or photos:* with an AI key each page is prepared in the browser (one page per request, photos shrunk to fit) and the server's AI reader (`vision.js`) returns the articles verbatim. Without a key, the browser reads them with Tesseract OCR (the English model downloads on first use).
   - *.txt / .html:* short title-like lines (or `h1`/`h2`) start a new report.
2. **Check (optional).** By default (*Add to the edition*) the pieces that look like reports are added straight away; mastheads, adverts and very short pieces are left out. Choose *Let me check first* to see the review screen before anything is added: tick or untick each piece, rename it, set its kind, edit the text, fix the byline, remove it, or **join it to the one above** when a report was split (for example "continued on page 7"). Changes save as you go.
3. **Add.** The kept pieces go through the same enrichment as the feeds (In short, marks, GS paper, tags, quiz, entities) and join the chosen edition under the paper's own name and a short code (e.g. *The Tribune* → `TRIB`), with their own source chip on the home page. The home page shows each upload while it is being added and refreshes every few seconds, so the reports appear one by one; uploads waiting for a check are listed there too. Real reports are listed before the demo's sample reports.

Who sees them: uploads are **private to the uploader** (a guest or signed-in user). Accounts listed in `ADMIN_EMAILS` can choose **Everyone** to put them in the shared edition. Pages sent to the AI reader are kept in Netlify Blobs (locally `server/data/blobs`); deleting an upload removes them and can also delete the reports made from it.

## Telegram channels

**Telegram channels** (`/telegram`) are read every 30 minutes, or on **Check now** (the check runs in the background and the page updates when it ends).

| Post | What happens |
|---|---|
| Long text post (≥ the channel's word limit, default 120) | Becomes a report filed under the channel's name or the paper name you give. The first line becomes the title; emoji bullets and “join/follow” lines are dropped |
| Link to an article | The page is fetched and becomes a report under its own paper (thehindu.com → TH, indianexpress.com → IE, pib.gov.in → PIB, other sites by name). Social links are ignored |
| E-paper PDF / photos of pages | Downloaded and sent through the upload pipeline, then either held for your check at `/upload/:id` or added straight away (a per-channel setting). An album of page photos is one paper. Without an AI key, photos wait on the Upload page for **Read the photos here**, which runs OCR in your browser |

Two ways to read a channel:

- **Public preview** needs no setup. It reads `t.me/s/<channel>` and gets text, links and photos of public channels. PDFs show by name only.
- **Telegram account** reads any channel the account has joined, including private ones, and downloads PDFs (up to `TELEGRAM_MAX_FILE_MB`). Setup: create an app at https://my.telegram.org, put `TELEGRAM_API_ID` and `TELEGRAM_API_HASH` in `.env`, run `npm run telegram:login` once on your computer, and copy the `TELEGRAM_SESSION=…` line it prints into Netlify's environment variables. Use a separate account: the session is a login to it, so keep it secret.

On a channel's first read only posts from the last `TELEGRAM_BACKFILL_HOURS` (36) are taken. After that it remembers the last post it saw. Each post and its outcome (added, waiting for your check, skipped and why, failed) is listed under **What came in**. Channels are private to whoever added them; admins can make one feed everyone's edition. Run every channel from the command line with `npm run telegram:run`.

> Many Telegram channels repost e-papers without the publishers' permission. Pick channels that have the right to share what they post (the papers' and PIB's own channels, or your own), especially for channels that feed everyone.

## Question banks

The seed includes **sample** Prelims and Mains questions (flagged and shown as "Sample"). Load the real papers:

```bash
node server/src/import-pyq.js prelims.json           # [{year, subject, topic, qtype, question, options[4], answer 0-3, explanation}]
node server/src/import-pyq.js mains.json --mains     # [{year, paper, topic (gs_topics slug), question, marks}]
```

To load them into the Netlify database, run the same command with `NETLIFY_DB_URL` set to the project's connection string (from the Netlify UI or `netlify env:get NETLIFY_DB_URL`).

## Feature map

| Area | Features |
|---|---|
| Shell | File-cover sidebar grouped as Read, Prelims, Mains and Bring in news; top bar with search, streak, another day's edition, offline save, focus, theme, shortcuts, account |
| Home | Week strip, Prelims/Mains lens, daily quiz and digest links, GS paper filter, source chips, tabs All / Must read / Explained / Editorials, report cards (source, GS, subject, minutes, gist or issue or in-the-news names, Must read, Prelims and Mains tags, reads, read state), collapsible list |
| Reader | GS badge, subject, Must read, Prelims and Mains tags, title, source, type, date, read time; Save, Note, Pen (click a sentence or drag, up to 8 marks with purpose and note), Listen (read aloud with speed and paragraph follow), Find, text size, share; desk marks in green ink, your marks in blue, side-lined in the margin; selection popover; source credit; next report; keyboard shortcuts (`?`) |
| Side panel | Key points (save any line), case law and other cards, syllabus tags; Prelims tab; Mains tab; My notes (typed note on booklet paper with autosave, pencil canvas, your marks) |
| Practice | Daily quiz (practise with instant feedback, or a timed test), UPSC marking +2/−0.66, solutions, send as a challenge; Previous papers (progress, year rings, subjects, custom quiz, retry wrong answers, bookmarks, question of the day); Live quiz (solo against 3 adaptive partners, live rooms with codes, challenges, study groups with scoreboards); Sunday mock (window, 30 min, one attempt, ranks at 7 pm) |
| Mains | Mains desk and answer writing (above); GS topics by paper and theme (past questions, points from recent reports, quotable material), Case laws (court and subject filters), Data to quote, Committees, Best practices, Syllabus with tag counts and tag pages |
| Library | Daily digest (printable), Columnists (filter, sort, columnist pages), Most read and Must read (day/week/month/all), archive search (full text with paper, GS and type filters) |
| You | Saved (reports and your marks, export Markdown/JSON, print), My notes (by GS paper and subject, search, download, print), My answers with scores, guest accounts that merge into a real account on sign-in, streaks |
| Upload | E-paper PDF, page photos, text or HTML → column-aware split (or AI page reading / OCR) → review (keep, rename, kind, edit, join, remove) → enrich → added to an edition, private or for everyone |
| Telegram | Channels via public preview or a Telegram account; text posts, linked articles, PDFs and page photos become reports; per-channel paper name, word limit, hold-or-add, visibility; activity log |
| Desk | For admins: start the news run or a Telegram check, see the queue and each run's problems, remove the sample reports |
| Other | Pricing (payments not wired), What's new, ideas with votes, issue reports, offline edition caching, PWA manifest |

## API (selected)

`GET /api/edition/:date?` · `GET /api/articles/:slug` · `POST /api/articles/:slug/{read,bookmark,highlights,notes}` · `GET /api/facts/:date?` · `GET /api/search` · `GET /api/top/:kind` · `GET /api/writers` · `GET /api/entities/:kind` · `GET /api/gs`, `/api/gs/:slug` · `GET /api/syllabus`, `/api/syllabus/:tag` · `GET /api/quiz/daily/:date?` · `POST /api/quiz/check|submit` · `GET /api/pyq/meta|qotd|questions` · `POST /api/challenges` · `/api/groups` · `/api/quizathon` · `/api/rooms` (POST create, `/:code` GET state, POST `join|start|answer|leave`) · `/api/uploads` (POST with `candidates` or a page count, GET list), `/api/uploads/:id` (GET, DELETE), `POST /api/uploads/:id/files|read|publish`, `PUT /api/uploads/:id/candidates` · `/api/prelims/:date?` · `/api/prelims-index` · `/api/mains/:date?` · `/api/answer-question?slug=` · `/api/answers` (POST typed or with `photos`, GET list, GET/DELETE `/:id`, POST `/:id/retry`) · `/api/telegram/{status,preview,channels,channels/:id,channels/:id/run,items}` · `/api/auth/{guest,register,login,me}` · `/api/me/{summary,notes,kept}` · `/api/config` · `/api/admin/{status,ingest,telegram,clear-samples}`

## Layout

```
netlify.toml                  build, functions, schedules, redirects
netlify/functions/            api (Express), worker-background (long jobs), ingest-scheduled, telegram-scheduled
netlify/database/migrations/  the Postgres schema
server/src/                   app.js (all routes), local.js (local server), db.js, jobs.js, storage.js, ingest/, upload/, telegram/, exam/, routes/
web/                          the React app
```
