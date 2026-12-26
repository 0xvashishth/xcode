import path from 'node:path';

/**
 * Language registry – the single source of truth for what the API can run.
 *
 * Each spec describes:
 *  - `binaries`   executables that must be on PATH for the language to be "available"
 *  - `compile`    optional [cmd, args] producing `ctx.binary` from `ctx.source`
 *  - `run`        [cmd, args] executing the program
 *  - `lint`       optional syntax check: `command` → [cmd, args]; `parse` → diagnostics[]
 *  - `env`        optional extra environment for the child processes
 *  - `detect`     optional override for availability (receives `locate(binary)`)
 *
 * A diagnostic is `{ line, column, endLine?, endColumn?, severity, message, source }`
 * with 1-based line/column, severity ∈ 'error' | 'warning' | 'info'.
 */

const NODE_VERSION = process.versions.node.split('.').map(Number);
const nodeSupportsTypeStripping = () =>
  NODE_VERSION[0] > 22 || (NODE_VERSION[0] === 22 && NODE_VERSION[1] >= 6);

// ── output parsers ──────────────────────────────────────────────────────────

const diag = (line, column, severity, message, source) => ({
  line: Math.max(1, Number.parseInt(line, 10) || 1),
  column: Math.max(1, Number.parseInt(column, 10) || 1),
  severity: severity === 'warning' || severity === 'note' ? (severity === 'note' ? 'info' : 'warning') : 'error',
  message: String(message ?? '').trim() || 'Syntax error',
  source,
});

/** `file:line:col: severity: message` (gcc, g++, gofmt, luac, R) */
export function parseGccStyle(text, source) {
  const out = [];
  const re = /^([^\s:]+):(\d+):(?:(\d+):)?\s*(?:(fatal error|error|warning|note):\s*)?(.+)$/;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const m = re.exec(line);
    if (!m) continue;
    const severity = m[4] === 'fatal error' ? 'error' : (m[4] ?? 'error');
    out.push({ ...diag(m[2], m[3], severity, m[5], source), file: m[1] });
  }
  return out;
}

/** Python: our lint command prints JSON on stdout. */
export function parsePython(stdout) {
  const text = stdout.trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    return parsed.map((d) => diag(d.line, d.column, 'error', d.message, 'python'));
  } catch {
    return [diag(1, 1, 'error', text, 'python')];
  }
}

/** Node `--check`: "file:LINE\n<code>\n   ^^^\n\nSyntaxError: message" */
export function parseNodeCheck(stderr) {
  const lines = stderr.split('\n');
  const header = lines.find((l) => /^[^\s].*:\d+\s*$/.test(l));
  const errorLine = lines.find((l) => /^\w*(?:Error|Exception)\b/.test(l));
  if (!header && !errorLine) return [];
  const line = header ? header.trim().split(':').pop() : 1;
  let column = 1;
  const caretIndex = lines.findIndex((l) => /^\s*\^+\s*$/.test(l));
  if (caretIndex > 0) column = lines[caretIndex].indexOf('^') + 1;
  return [diag(line, column, 'error', errorLine ?? 'Syntax error', 'node')];
}

/** php -l: "PHP Parse error:  syntax error, unexpected ... in main.php on line 3" */
export function parsePhp(text) {
  const out = [];
  const re = /(?:Parse error|Fatal error|Warning|Deprecated):\s+(.*?) in \S+ on line (\d+)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push(diag(m[2], 1, /Warning|Deprecated/.test(m[0]) ? 'warning' : 'error', m[1], 'php'));
  }
  return out;
}

/** javac: "Main.java:3: error: ';' expected\n <code>\n      ^" */
export function parseJavac(stderr) {
  const out = [];
  const lines = stderr.split('\n');
  const re = /^([^\s:]+\.java):(\d+):\s*(error|warning):\s*(.+)$/;
  for (let i = 0; i < lines.length; i += 1) {
    const m = re.exec(lines[i].trim());
    if (!m) continue;
    let column = 1;
    for (let j = i + 1; j < Math.min(i + 4, lines.length); j += 1) {
      if (/^\s*\^\s*$/.test(lines[j])) {
        column = lines[j].indexOf('^') + 1;
        break;
      }
    }
    out.push({ ...diag(m[2], column, m[3], m[4], 'javac'), file: m[1] });
  }
  return out;
}

/** rustc --error-format=json: one JSON object per line. */
export function parseRustc(stderr) {
  const out = [];
  for (const raw of stderr.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('{')) continue;
    try {
      const msg = JSON.parse(line);
      if (!msg.message || msg.level === 'failure-note') continue;
      if (/aborting due to|warning(s)? emitted/.test(msg.message)) continue;
      const span = (msg.spans ?? []).find((s) => s.is_primary) ?? msg.spans?.[0];
      const d = diag(span?.line_start, span?.column_start, msg.level === 'warning' ? 'warning' : 'error', msg.message, 'rustc');
      if (span) {
        d.endLine = span.line_end;
        d.endColumn = span.column_end;
      }
      out.push(d);
    } catch {
      /* not JSON – ignore */
    }
  }
  return out;
}

/** ruby -c: "main.rb:3: syntax error, unexpected end-of-input" (also prism's "main.rb:3:5: ...") */
export function parseRuby(text) {
  return parseGccStyle(text, 'ruby').filter((d) => !/Syntax OK/i.test(d.message));
}

/** bash -n: "main.sh: line 3: syntax error near unexpected token `}'" */
export function parseBash(stderr) {
  const out = [];
  const re = /line (\d+):\s*(.+)$/;
  for (const raw of stderr.split('\n')) {
    const m = re.exec(raw.trim());
    // bash echoes the offending source line as "line N: `...'" – that is not a separate error
    if (m && !m[2].startsWith('`')) out.push(diag(m[1], 1, 'error', m[2], 'bash'));
  }
  return out;
}

/** perl -c: 'syntax error at main.pl line 3, near "..."' */
export function parsePerl(stderr) {
  const out = [];
  const re = /^(.*?) at \S+ line (\d+)[,.]?(.*)$/;
  for (const raw of stderr.split('\n')) {
    const m = re.exec(raw.trim());
    if (!m || /syntax OK/i.test(raw)) continue;
    out.push(diag(m[2], 1, 'error', `${m[1]}${m[3] ? `,${m[3]}` : ''}`, 'perl'));
  }
  return out;
}

// ── registry ────────────────────────────────────────────────────────────────

const PYTHON_LINT = `
import ast, json, sys
src = open(sys.argv[1], encoding="utf-8").read()
try:
    ast.parse(src, sys.argv[1])
    print("[]")
except SyntaxError as e:
    print(json.dumps([{"line": e.lineno or 1, "column": e.offset or 1, "message": e.msg}]))
`.trim();

export const LANGUAGES = {
  c: {
    id: 'c',
    label: 'C',
    extension: 'c',
    sourceExtensions: ['c'],
    binaries: ['gcc'],
    compile: ({ sources, binary }) => ['gcc', [...sources, '-O1', '-std=c11', '-Wall', '-o', binary, '-lm']],
    run: ({ binary }) => [binary, []],
    lint: { command: ({ source }) => ['gcc', ['-fsyntax-only', '-Wall', '-std=c11', source]], parse: (r) => parseGccStyle(r.stderr, 'gcc') },
  },
  cpp: {
    id: 'cpp',
    label: 'C++',
    extension: 'cpp',
    sourceExtensions: ['cpp', 'cc', 'cxx'],
    binaries: ['g++'],
    compile: ({ sources, binary }) => ['g++', [...sources, '-O1', '-std=c++17', '-Wall', '-o', binary]],
    run: ({ binary }) => [binary, []],
    lint: { command: ({ source }) => ['g++', ['-fsyntax-only', '-Wall', '-std=c++17', source]], parse: (r) => parseGccStyle(r.stderr, 'g++') },
  },
  python: {
    id: 'python',
    label: 'Python',
    extension: 'py',
    binaries: ['python3'],
    // `-I` = isolated mode (no user site, no PYTHON* env); the guard script confines file access.
    run: ({ source, wsDir, pythonGuard }) => ['python3', ['-I', '-u', pythonGuard, wsDir, source]],
    lint: { command: ({ source }) => ['python3', ['-I', '-c', PYTHON_LINT, source]], parse: (r) => parsePython(r.stdout) },
  },
  javascript: {
    id: 'javascript',
    label: 'JavaScript (Node.js)',
    extension: 'js',
    binaries: ['node'],
    run: ({ source, nodeFlags }) => ['node', [...nodeFlags, source]],
    lint: { command: ({ source }) => ['node', ['--check', source]], parse: (r) => parseNodeCheck(r.stderr) },
  },
  typescript: {
    id: 'typescript',
    label: 'TypeScript',
    extension: 'ts',
    binaries: ['node'],
    detect: (locate) => locate('node') !== null && nodeSupportsTypeStripping(),
    run: ({ source, nodeFlags }) => ['node', [...nodeFlags, '--experimental-strip-types', '--disable-warning=ExperimentalWarning', source]],
    lint: {
      command: ({ source }) => ['node', ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', '--check', source]],
      parse: (r) => parseNodeCheck(r.stderr),
    },
  },
  php: {
    id: 'php',
    label: 'PHP',
    extension: 'php',
    binaries: ['php'],
    run: ({ source }) => ['php', [source]],
    lint: { command: ({ source }) => ['php', ['-l', source]], parse: (r) => parsePhp(`${r.stdout}\n${r.stderr}`) },
  },
  java: {
    id: 'java',
    label: 'Java',
    extension: 'java',
    filename: 'Main.java',
    sourceExtensions: ['java'],
    binaries: ['javac', 'java'],
    compile: ({ sources, outDir }) => ['javac', ['-d', outDir, ...sources]],
    run: ({ outDir, source }) => ['java', ['-cp', outDir, path.basename(source, '.java')]],
    lint: { command: ({ sources, outDir }) => ['javac', ['-Xlint:all', '-d', path.join(outDir, 'lint'), ...sources]], parse: (r) => parseJavac(r.stderr) },
  },
  go: {
    id: 'go',
    label: 'Go',
    extension: 'go',
    sourceExtensions: ['go'],
    sameDirectoryOnly: true,
    binaries: ['go'],
    env: ({ tmpDir }) => ({ GOCACHE: path.join(tmpDir, '.gocache'), GOPATH: path.join(tmpDir, '.gopath'), GO111MODULE: 'auto', GOFLAGS: '-buildvcs=false' }),
    compile: ({ sources, binary }) => ['go', ['build', '-o', binary, ...sources]],
    run: ({ binary }) => [binary, []],
    lint: { command: ({ source }) => ['gofmt', ['-e', '-l', source]], parse: (r) => parseGccStyle(r.stderr, 'gofmt') },
  },
  rust: {
    id: 'rust',
    label: 'Rust',
    extension: 'rs',
    binaries: ['rustc'],
    compile: ({ source, binary }) => ['rustc', ['--edition', '2021', '-O', '-o', binary, source]],
    run: ({ binary }) => [binary, []],
    lint: {
      command: ({ source, workDir }) => ['rustc', ['--edition', '2021', '--error-format=json', '--emit=metadata', '--out-dir', workDir, source]],
      parse: (r) => parseRustc(r.stderr),
    },
  },
  ruby: {
    id: 'ruby',
    label: 'Ruby',
    extension: 'rb',
    binaries: ['ruby'],
    run: ({ source }) => ['ruby', [source]],
    lint: { command: ({ source }) => ['ruby', ['-c', source]], parse: (r) => parseRuby(r.stderr) },
  },
  bash: {
    id: 'bash',
    label: 'Bash',
    extension: 'sh',
    binaries: ['bash'],
    run: ({ source }) => ['bash', [source]],
    lint: { command: ({ source }) => ['bash', ['-n', source]], parse: (r) => parseBash(r.stderr) },
  },
  perl: {
    id: 'perl',
    label: 'Perl',
    extension: 'pl',
    binaries: ['perl'],
    run: ({ source }) => ['perl', [source]],
    lint: { command: ({ source }) => ['perl', ['-c', source]], parse: (r) => parsePerl(r.stderr) },
  },
  lua: {
    id: 'lua',
    label: 'Lua',
    extension: 'lua',
    binaries: ['lua'],
    run: ({ source }) => ['lua', [source]],
    lint: { command: ({ source }) => ['luac', ['-p', source]], parse: (r) => parseGccStyle(r.stderr.replace(/^luac:\s*/gm, ''), 'luac') },
  },
  r: {
    id: 'r',
    label: 'R',
    extension: 'r',
    binaries: ['Rscript'],
    run: ({ source }) => ['Rscript', ['--vanilla', source]],
    lint: {
      command: ({ source }) => ['Rscript', ['--vanilla', '-e', `invisible(parse(file = "${source}"))`]],
      parse: (r) => parseGccStyle(r.stderr, 'R'),
    },
  },
};

export const LANGUAGE_IDS = Object.keys(LANGUAGES);

/**
 * Arguments that make a toolchain binary print its version and exit 0.
 * Used to verify a runtime really works – some platforms ship stub binaries
 * (macOS has /usr/bin/java and /usr/bin/javac even without a JDK; they exit 1).
 */
export const PROBE_ARGS = {
  javac: ['-version'],
  java: ['-version'],
  go: ['version'],
  lua: ['-v'],
};

export function probeArgsFor(binary) {
  return PROBE_ARGS[binary] ?? ['--version'];
}

/** Public, serialisable description of a language. */
export function describeLanguage(spec, available) {
  return {
    id: spec.id,
    label: spec.label,
    extension: spec.extension,
    filename: spec.filename ?? `main.${spec.extension}`,
    compiled: typeof spec.compile === 'function',
    lint: Boolean(spec.lint),
    available,
  };
}

/** File extensions (lower-case, without dot) mapped to language ids. */
export const EXTENSION_LANGUAGES = {
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  hh: 'cpp',
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  php: 'php',
  java: 'java',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  sh: 'bash',
  bash: 'bash',
  pl: 'perl',
  pm: 'perl',
  lua: 'lua',
  r: 'r',
};

export function languageForPath(relPath) {
  const base = String(relPath).split('/').pop() ?? '';
  const i = base.lastIndexOf('.');
  if (i <= 0) return null;
  return EXTENSION_LANGUAGES[base.slice(i + 1).toLowerCase()] ?? null;
}
