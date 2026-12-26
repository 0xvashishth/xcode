# xcode — Online Code Editor, Compiler & Quizzes

A modern full-stack rewrite of the original *xcode* project (a static HTML page backed by a
PHP `compiler.php` script). It is now a **React + Vite** single-page app served by a
**Node.js / Express** API with a **SQLite** database (Node's built-in `node:sqlite`, so
there is nothing native to compile).

![Stack](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)
![Stack](https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white)
![Stack](https://img.shields.io/badge/Node.js-22.13%2B-339933?logo=node.js&logoColor=white)
![Stack](https://img.shields.io/badge/SQLite-3-003b57?logo=sqlite&logoColor=white)
![Stack](https://img.shields.io/badge/Vitest-coverage%20%3E%2080%25-6e9f18?logo=vitest&logoColor=white)

## Features

- **Playground** — write and run **C, C++, Python, Node.js and PHP** in the browser with
  syntax highlighting, autocompletion, 11 editor themes and adjustable font size
  (preferences and per-language drafts are remembered).
- **Standard input** — feed data to your program through stdin (this was the "user input
  work remaining" item in the original README).
- **Shareable snippets** — save any program and get a short link (`/playground/<id>`).
- **Quizzes** — six curated quizzes (HTML, Python, C++, Node.js, PHP, C) graded
  server-side with a per-quiz leaderboard and an answer review.
- **Contact form** — messages are stored in SQLite instead of a third-party form service.
- **Landing page** — animated hero with a live "typing" code window, scroll-reveal
  sections, language marquee, animated stat counters and glowing cards (Framer Motion + CSS).
- **Safe execution** — every run happens in a fresh temp directory with a hard time limit,
  bounded output, a minimal environment and automatic cleanup. Missing runtimes (e.g. PHP
  not installed) are reported gracefully instead of failing.

## Quick start

Requirements: **Node.js ≥ 22.13** (for the built-in `node:sqlite` module — no native
add-ons to compile) and `make`. For code execution you also want `gcc`, `g++`,
`python3` and/or `php` on the `PATH` — whichever are missing simply show up as *offline*.

```bash
make install   # install all dependencies (root + client + server workspaces)
make dev       # API on http://localhost:4000, app on http://localhost:5173 (hot reload)
make test      # run the full test-suite with coverage (fails under 80 %)
```

All commands:

| Command            | What it does                                                            |
| ------------------ | ----------------------------------------------------------------------- |
| `make install`     | `npm install` for every workspace                                       |
| `make dev`         | Run API + Vite dev server together (Vite proxies `/api` to the server)  |
| `make dev-server`  | Only the API (`node --watch`)                                           |
| `make dev-client`  | Only the React app                                                      |
| `make test`        | Server + client tests **with coverage thresholds (80 %)**               |
| `make test-server` | Server tests only                                                       |
| `make test-client` | Client tests only                                                       |
| `make test-watch`  | Watch mode for both                                                     |
| `make lint`        | ESLint for both workspaces                                              |
| `make build`       | Production build of the client into `client/dist`                       |
| `make start`       | Build, then serve API **and** the built app from one Node process       |
| `make db-reset`    | Delete the SQLite file and re-seed the default quizzes                  |
| `make clean`       | Remove `node_modules`, builds, coverage and databases                   |

## Project layout

```
.
├── Makefile
├── package.json            # npm workspaces: client + server
├── client/                 # React 18 + Vite
│   ├── index.html
│   ├── public/favicon.svg
│   ├── vite.config.js      # dev proxy /api -> :4000, chunking
│   ├── vitest.config.js    # jsdom, coverage thresholds, Ace editor stubs
│   └── src/
│       ├── main.jsx / App.jsx          # router, lazy-loaded playground
│       ├── pages/                      # Landing, Playground, Quizzes, Quiz, NotFound
│       ├── components/                 # Navbar, Footer, ContactModal, QuizCard, …
│       │   ├── landing/                # Hero, CodeWindow, Features, Stats, …
│       │   ├── playground/             # CodeEditor (Ace), OutputPanel
│       │   └── quiz/                   # QuestionCard, ScoreCard, Leaderboard
│       ├── hooks/                      # useLocalStorage, useTypewriter, useCountUp, useToast
│       ├── lib/                        # api client, quiz engine, language config, formatters
│       ├── styles/global.css           # design tokens, utilities, keyframes
│       └── test/                       # setup, render helpers, editor stubs
└── server/                 # Node.js + Express + node:sqlite (built-in)
    ├── src/
    │   ├── index.js        # entrypoint
    │   ├── app.js          # createApp({ db, runner, config }) – fully injectable
    │   ├── config.js
    │   ├── db/             # schema, connection, seed
    │   ├── data/quizzes.js # quiz catalogue (migrated from the legacy quiz files)
    │   ├── services/       # runner (code execution), quiz, contact, snippet, stats
    │   ├── routes/         # thin Express routers
    │   └── middleware/     # error handling, async wrapper
    ├── tests/              # vitest + supertest
    └── data/               # xcode.db lives here (git-ignored)
```

## API

All endpoints are under `/api` and speak JSON.

| Method | Path                          | Description                                         |
| ------ | ----------------------------- | --------------------------------------------------- |
| GET    | `/health`                     | Liveness probe                                      |
| GET    | `/languages`                  | Supported languages and whether each runtime exists |
| POST   | `/execute`                    | `{ language, code, stdin? }` → stdout/stderr/exit   |
| GET    | `/quizzes`                    | Quiz catalogue with attempt stats                   |
| GET    | `/quizzes/:slug`              | Questions for a quiz (answers are never sent)       |
| POST   | `/quizzes/:slug/submit`       | `{ answers: {questionId: choice}, player? }` → score |
| GET    | `/quizzes/:slug/attempts`     | Leaderboard (`?limit=`)                             |
| POST   | `/snippets`                   | Save `{ language, code, stdin?, title? }` → `{ id }`|
| GET    | `/snippets/:id`               | Load a shared snippet                               |
| POST   | `/contact`                    | Store a contact message (validated)                 |
| GET    | `/contact`, `/contact/:id`    | Read stored messages                                |
| GET    | `/stats`                      | Aggregate counters for the landing page             |

Errors are always `{ "error": "...", "details"?: {...} }` with a meaningful status code
(400 validation, 404 not found, 413 too large, 503 runtime unavailable).

## Configuration

The server reads these environment variables (see `server/.env.example`):

| Variable          | Default               | Purpose                                  |
| ----------------- | --------------------- | ---------------------------------------- |
| `PORT`            | `4000`                | API port                                 |
| `DB_PATH`         | `server/data/xcode.db`| SQLite file (`:memory:` for ephemeral)   |
| `EXEC_TIMEOUT_MS` | `5000`                | Max run time per program                 |
| `EXEC_MAX_OUTPUT` | `65536`               | Max captured bytes per stream            |
| `MAX_CODE_LENGTH` | `65536`               | Max accepted source size                 |
| `EXEC_TMP_DIR`    | `server/tmp`          | Where per-run work directories are made  |
| `CLIENT_DIST`     | `client/dist`         | Built client to serve in production      |

The client can point at a different API with `VITE_API_URL` (defaults to `/api`).

## Testing

Both workspaces use [Vitest](https://vitest.dev) with V8 coverage and **80 % thresholds for
lines, branches, functions and statements** — `make test` fails if any of them drops below.

- **Server** (`server/tests`): unit tests for every service (quiz grading, contact
  validation, snippet ids, stats, the code runner with an injected fake executor) plus
  integration tests for the runner against the real toolchains (skipped automatically when a
  compiler is not installed) and `supertest` coverage of every route and error path.
- **Client** (`client/src/**/*.test.jsx`): React Testing Library tests for every page,
  component and hook, including the full quiz flow, playground run/share/load, the
  contact modal, routing and the landing-page animations (the Ace editor is swapped for a
  textarea stub in jsdom).

## Notes on the migration

- The legacy `ide/`, `quizes/`, `assets/` folders, the vendored Ace build (245 files), the
  jQuery/Bootstrap CDN dependencies and the PHP compiler script were removed.
- Quiz content was moved from six copy-pasted HTML/JS files into a single seed file and a
  SQLite table. Several answer keys that were wrong or referenced a non-existent choice were
  corrected (e.g. "REPL stands for…", Python `strip()`, C "real number").
- The code runner is a hardened Node.js replacement for `compiler.php`: no shell
  interpolation, per-run temp directories, timeouts, output limits and path scrubbing.

## Security note

Executing arbitrary user code is inherently dangerous. The runner applies time/output
limits and isolation by directory, but it is **not** a substitute for OS-level sandboxing.
Run it behind a container or VM boundary if you expose it publicly.
