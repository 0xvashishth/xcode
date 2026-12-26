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

- **14 languages** — C, C++, Python, JavaScript, TypeScript, PHP, Java, Go, Rust, Ruby,
  Bash, Perl, Lua and R. Every language is wired up in the API; languages whose toolchain
  is not installed on the server are still shown in the editor (with full highlighting and
  sharing) but marked *offline* and cannot be executed.
- **Browser IDE powered by Monaco** (the editor behind VS Code): IntelliSense for
  JavaScript/TypeScript, keyword + snippet completion for every other language,
  multi-cursor, find & replace, format document, command palette, minimap, bracket-pair
  colouring, sticky scroll, code folding, 12 themes, adjustable font size, word wrap —
  preferences and per-language drafts are remembered.
- **Live error checking** — JavaScript/TypeScript are type-checked in the browser; every
  other language is syntax-checked by its real compiler via `POST /api/lint` (debounced as
  you type) and surfaced as red squiggles, a Problems panel and a status-bar counter.
- **Accounts & workspaces** — sign up (email + password, scrypt-hashed, httpOnly session
  cookie) and save your code in private workspaces: multiple files, nested folders, editor
  tabs with dirty markers, per-file undo history, rename/move/delete, starter templates,
  and **imports between files using relative paths** (`from utils.helpers import x`,
  `require('./lib/math')`, `#include "lib/mathx.h"`, `javac` of every `.java` file, …).
- **Real-time collaboration (Google-Docs style)** — share a workspace with other users as
  *editor* or *viewer* (by username/email or via invite links). Everyone in a file edits the
  same document simultaneously: edits merge conflict-free via a CRDT (Yjs), remote cursors
  and selections are shown, presence avatars list who is in the file, and the server keeps
  the merged text in SQLite so runs/lints/REST always see it. Viewers get a read-only editor
  and — enforced server-side — their updates are dropped even if they tamper with the client.
- **Import & sandbox guardrails** — see [Workspace isolation](#workspace-isolation) below.
- **AI assistant (bring your own key)** — a chat side panel in the playground and in
  workspaces that sees the current file, selection, diagnostics, stdin and last run output.
  Quick actions (Explain, Find bugs, Fix errors, Optimize, Add comments, Write tests), code
  blocks with *Copy / Insert at cursor / Replace file*, and optional **inline ghost-text
  completions** while typing. Configure it under **Settings → AI assistant**: provider
  preset (OpenAI, Anthropic, Gemini, Groq, OpenRouter, Mistral, DeepSeek, Ollama, LM Studio
  or any OpenAI-compatible endpoint), base URL, API key, model, temperature, max tokens and
  custom instructions, plus a *Test connection* button. Keys are stored AES-256-GCM
  encrypted on the server and only ever shown masked; requests are proxied by the server
  (no keys in the browser) and rate-limited per user.
- **Standard input** — feed data to your program through stdin.
- **Shareable snippets** — save any program (Ctrl+S) and get a short link
  (`/playground/<id>`); download or copy the file with one click.
- **Quizzes** — six curated quizzes (HTML, Python, C++, Node.js, PHP, C) graded
  server-side with a per-quiz leaderboard and an answer review.
- **Contact form** — delivered through [Formspree](https://formspree.io) like the original
  project (endpoint configurable via `VITE_FORMSPREE_ENDPOINT`).
- **Landing page** — animated hero with a live "typing" code window, scroll-reveal
  sections, language marquee and animated stat counters (Framer Motion + CSS), in a calm
  single-accent dark palette.
- **Safe execution** — every run happens in a fresh temp directory with a hard time limit,
  bounded output, a minimal environment and automatic cleanup.

## Quick start

Requirements: **Node.js ≥ 22.13** (for the built-in `node:sqlite` module — no native
add-ons to compile) and `make`. Code execution uses whatever toolchains are on the `PATH`;
anything missing simply shows up as *offline* in the UI:

| Language   | Needs on `PATH`   | Run command                                  | Syntax check            |
| ---------- | ----------------- | -------------------------------------------- | ----------------------- |
| C          | `gcc`             | `gcc -std=c11` → `./program`                 | `gcc -fsyntax-only`     |
| C++        | `g++`             | `g++ -std=c++17` → `./program`               | `g++ -fsyntax-only`     |
| Python     | `python3`         | `python3 main.py`                            | `ast.parse`             |
| JavaScript | `node`            | `node main.js`                               | `node --check`          |
| TypeScript | `node` ≥ 22.6     | `node --experimental-strip-types main.ts`    | `node --check`          |
| PHP        | `php`             | `php main.php`                               | `php -l`                |
| Java       | `javac`, `java`   | `javac Main.java` → `java Main`              | `javac -Xlint:all`      |
| Go         | `go`              | `go build` → `./program`                     | `gofmt -e`              |
| Rust       | `rustc`           | `rustc --edition 2021` → `./program`         | `rustc --emit=metadata` |
| Ruby       | `ruby`            | `ruby main.rb`                               | `ruby -c`               |
| Bash       | `bash`            | `bash main.sh`                               | `bash -n`               |
| Perl       | `perl`            | `perl main.pl`                               | `perl -c`               |
| Lua        | `lua`             | `lua main.lua`                               | `luac -p`               |
| R          | `Rscript`         | `Rscript main.r`                             | `parse()`               |

Adding a language is one entry in `server/src/services/languages.js` (toolchain, run /
compile / lint commands and an output parser) plus one entry in
`client/src/lib/languages.js` (Monaco language id, sample program, colour).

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

## Real-time collaboration

| Piece | How it works |
| ----- | ------------ |
| Roles | `owner` (everything incl. sharing, rename, delete) › `editor` (files, entry, run) › `viewer` (read & run). Checked on every REST route (`403` for a too-low role, `404` for no access) and at WebSocket upgrade. |
| Transport | `ws(s)://…/api/collab?workspace=<id>&path=<file>` speaking the y-websocket protocol (sync + awareness), authenticated with the session cookie (or `?token=`). The Vite dev server proxies it. |
| CRDT | One `Y.Doc` per open file on the server (`collab_docs` stores the encoded state, `files.content` is updated with the merged text ~0.8 s after the last edit and on disconnect). Clients bind Monaco with `y-monaco`. |
| Permission enforcement | Viewer connections may request state but any document update they send is discarded and answered with a `readonly` notice. Revoking access closes that user's sessions (`4403`); renames/deletes close rooms (`4005`/`4404`) and the client reacts. |
| REST ↔ live | Saving a file through the API while people are editing applies a minimal diff to the shared document; runs send the live buffers as overrides so they never lag behind. |

## Workspace isolation

Workspaces are private: every workspace route checks ownership and answers **404** for
anything that is not yours (so ids cannot be probed). Beyond that, four layers make sure a
program cannot reach another workspace, another user, or the server itself:

| Layer | What it does |
| ----- | ------------ |
| **Path validation** (`paths.js`) | Every path from a client is normalised: POSIX separators only, no `.`/`..` segments, no absolute or `~` paths, a strict character whitelist, depth and length limits. |
| **Static import scan** (`importScanner.js`) | Before a run, every file is scanned for file-level imports (`import`/`require` in JS/TS, `from .x import` in Python, `#include "…"` in C/C++, `require_relative`/`source`/`dofile`/`include!`/… in the others). Any specifier that resolves outside the workspace root, is absolute, home-relative or a URL is reported and the run is rejected with **422** and the exact file/line. |
| **Private run directories** | Each run materialises the workspace into a fresh `0700` directory under `server/tmp` with unguessable names and a `0700` parent, executes with that directory as cwd, and deletes it afterwards. |
| **Runtime confinement** | **Node.js / TypeScript** run under Node's permission model (`--permission --allow-fs-read/--allow-fs-write=<workspace>`), which blocks file access outside the workspace and child processes. **Python** runs in isolated mode (`-I`) under `server/src/sandbox/python_guard.py`, an audit-hook guard that confines `open`/`os.*`/`shutil.*`/`glob` to the workspace + standard library and blocks `subprocess`, `os.system`, `fork`, `ctypes` and sockets. |

The same runtime confinement applies to single-file playground runs. Compiled languages
(C, C++, Java, Go, Rust) are covered by the first three layers only — a compiled binary can
still call `fopen("/etc/passwd")`; containing that requires OS-level sandboxing
(containers, seccomp, separate users), which is outside the scope of this app. Treat the
guardrails as defence-in-depth, not as a hard security boundary for hostile users.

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
│       ├── pages/                      # Landing, Playground, Quizzes, Quiz, AuthPage, Workspaces, Workspace (IDE), NotFound
│       ├── components/                 # Navbar, Footer, ContactModal, QuizCard, …
│       │   ├── landing/                # Hero, CodeWindow, Features, Stats, …
│       │   ├── playground/             # CodeEditor (Monaco), OutputPanel, ProblemsPanel, StatusBar, EditorSettings
│       │   ├── ide/                    # FileTree (explorer), EditorTabs
│       │   └── quiz/                   # QuestionCard, ScoreCard, Leaderboard
│       ├── hooks/                      # useLocalStorage, useDiagnostics, useTypewriter, useCountUp, useToast
│       ├── lib/                        # api client, auth context, quiz engine, language config, formspree, formatters
│       │   └── monaco/                 # local Monaco bundle + workers, themes, completions, diagnostics→markers
│       ├── styles/global.css           # design tokens, utilities, keyframes
│       └── test/                       # setup, render helpers, Monaco test doubles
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
| GET    | `/languages`                  | Supported languages, filenames and runtime availability |
| POST   | `/execute`                    | `{ language, code, stdin? }` → stdout/stderr/exit   |
| POST   | `/lint`                       | `{ language, code }` → `{ supported, diagnostics[] }` (line/column/severity/message) |
| GET    | `/quizzes`                    | Quiz catalogue with attempt stats                   |
| GET    | `/quizzes/:slug`              | Questions for a quiz (answers are never sent)       |
| POST   | `/quizzes/:slug/submit`       | `{ answers: {questionId: choice}, player? }` → score |
| GET    | `/quizzes/:slug/attempts`     | Leaderboard (`?limit=`)                             |
| POST   | `/snippets`                   | Save `{ language, code, stdin?, title? }` → `{ id }`|
| GET    | `/snippets/:id`               | Load a shared snippet                               |
| GET    | `/stats`                      | Aggregate counters for the landing page             |
| POST   | `/auth/signup`, `/auth/login` | Create / open a session (sets the `xcode_session` httpOnly cookie; token also returned for Bearer use) |
| POST   | `/auth/logout`, `/auth/logout-all` | End this / every session                       |
| GET    | `/auth/me`                    | Current user or `null`                              |
| GET    | `/workspaces/templates`       | Starter templates                                   |
| GET/POST | `/workspaces`               | List / create (`{ name, template }`) your workspaces |
| GET/PATCH/DELETE | `/workspaces/:id`   | Workspace with file tree / rename & set entry / delete |
| GET/PUT/DELETE | `/workspaces/:id/files?path=` | Read / write (`{ path, content }`) / delete a file or folder |
| POST   | `/workspaces/:id/folders`     | Create a folder                                     |
| POST   | `/workspaces/:id/files/move`  | Rename or move (`{ from, to }`), folders included     |
| POST   | `/workspaces/:id/run`         | `{ entry?, stdin?, overrides? }` → run the project (422 on import violations) |
| POST   | `/workspaces/:id/lint`        | `{ path, content? }` → diagnostics for one file in project context |
| GET/POST | `/workspaces/:id/shares`    | Members (owner only) / add or change `{ user, role }`     |
| DELETE | `/workspaces/:id/shares/:userId` | Remove a member                                   |
| POST   | `/workspaces/:id/leave`       | Leave a workspace shared with you                   |
| POST/DELETE | `/workspaces/:id/share-links[/:token]` | Create `{ role }` / revoke invite links |
| GET/POST | `/workspaces/join/:token`   | Preview / redeem an invite link                     |
| WS     | `/api/collab?workspace=&path=` | Real-time editing session (see above)              |
| GET    | `/ai/presets`                 | Provider presets (public)                           |
| GET/PUT | `/ai/settings`               | Your AI configuration (key returned masked) / update it |
| DELETE | `/ai/settings/key`            | Remove the stored API key                           |
| POST   | `/ai/test`                    | Send a tiny prompt to verify the configuration       |
| POST   | `/ai/chat`                    | `{ messages, context }` → assistant reply (502/504 on provider errors) |
| POST   | `/ai/complete`                | `{ language, path, prefix, suffix }` → inline completion |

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
| `SESSION_TTL_DAYS`| `30`                  | Session lifetime                         |
| `COOKIE_SECURE`   | `false`               | Add `Secure` to the session cookie (HTTPS) |
| `AUTH_RATE_LIMIT` | `30`                  | Login/signup attempts per IP per 10 min  |
| `MAX_WORKSPACES_PER_USER` / `MAX_FILES_PER_WORKSPACE` / `MAX_FILE_SIZE` | `50` / `200` / `262144` | Workspace quotas |
| `AI_SECRET`       | *(generated once, stored in the DB)* | Secret used to encrypt API keys at rest |
| `AI_TIMEOUT_MS`   | `60000`               | Per-request timeout for LLM calls        |
| `AI_RATE_LIMIT`   | `60`                  | AI requests per user per 10 minutes      |

The client can point at a different API with `VITE_API_URL` (defaults to `/api`) and at a
different Formspree form with `VITE_FORMSPREE_ENDPOINT` (see `client/.env.example`).

## Testing

Both workspaces use [Vitest](https://vitest.dev) with V8 coverage and **80 % thresholds for
lines, branches, functions and statements** — `make test` fails if any of them drops below.

- **Server** (`server/tests`): real WebSocket clients exercising the collaboration server
  (concurrent edits converging, viewer updates rejected, presence, persistence/reload,
  REST-save propagation, rename/delete/revocation close codes, auth failures at upgrade),
  role enforcement on every workspace operation, sharing and invite links, unit tests for
  every service (AI settings encryption/validation,
  every provider adapter's request/response shape, prompt building, chat/complete/test flows
  with a mocked provider incl. 401/timeout/malformed replies, auth & sessions, path
  validation, the import scanner for every language, workspace/file storage incl. ownership
  isolation, quiz grading, snippets, stats, the language registry and every compiler-output
  parser, the project runner with an injected fake executor) plus integration tests against
  the real toolchains — multi-file Python/Node/C/C++/Java projects and the sandbox guards
  (reading `/etc/hostname`, `os.listdir("..")`, `subprocess` are blocked) — and `supertest`
  coverage of every route, including cross-user access attempts on every workspace endpoint.
- **Client** (`client/src/**/*.test.jsx`): React Testing Library tests for every page,
  component and hook, including the full quiz flow, playground run/lint/share/load, the
  auth pages and route guards, the workspace list, the IDE (tree, tabs, create/rename/delete,
  save, run, guardrail display, lint) against an in-memory fake of the workspace API, the
  AI assistant panel, markdown renderer, inline-completion provider and the Settings page, the
  Monaco layer, the Formspree contact form and routing (Monaco is swapped for a
  textarea-backed test double in jsdom).

Integration tests that need a real compiler/interpreter **probe the toolchain first and
skip themselves** (shown as `↓` with the reason) when it is not installed or does not
actually work — so `make test` passes on any machine regardless of which languages are
present. Note that macOS ships `/usr/bin/java` / `javac` stubs that exit 1 without a JDK;
the runner runs `java -version` and friends once at start-up, so such stubs are reported as
*offline* in the app and skipped in the tests rather than treated as installed.

The test setup also installs a working `localStorage`/`sessionStorage` when Node exposes
its own experimental Web Storage globals (Node ≥ 22 / 25 on some platforms), which would
otherwise shadow jsdom's and break `localStorage.clear()`.

## Notes on the migration

- The legacy `ide/`, `quizes/`, `assets/` folders, the vendored Ace build (245 files), the
  jQuery/Bootstrap CDN dependencies and the PHP compiler script were removed.
- Quiz content was moved from six copy-pasted HTML/JS files into a single seed file and a
  SQLite table. Several answer keys that were wrong or referenced a non-existent choice were
  corrected (e.g. "REPL stands for…", Python `strip()`, C "real number").
- The code runner is a hardened Node.js replacement for `compiler.php`: no shell
  interpolation, per-run temp directories, timeouts, output limits and path scrubbing.
- The Ace editor was replaced by Monaco, bundled locally (no CDN) with only the language
  contributions the app needs; the playground route is lazy-loaded so the landing page stays
  small.

## Security note

Executing arbitrary user code is inherently dangerous. The runner applies time/output
limits and isolation by directory, but it is **not** a substitute for OS-level sandboxing.
Run it behind a container or VM boundary if you expose it publicly.
