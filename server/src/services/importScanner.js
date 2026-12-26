import { dirname, resolveRelative } from './paths.js';
import { languageForPath } from './languages.js';

/**
 * Static import analysis. For each supported language we extract the import /
 * include / require specifiers that refer to *files* (as opposed to packages or
 * the standard library) and check that they resolve inside the workspace.
 *
 * This is the first guardrail against a program pulling in code from another
 * user's workspace or from the server itself; the runtime sandbox (see runner)
 * is the second.
 */

const STR = `["'\`]([^"'\`\\n]+)["'\`]`;

const PATTERNS = {
  javascript: [
    new RegExp(`\\bimport\\s+(?:[^'"\`;]+?\\s+from\\s+)?${STR}`, 'g'),
    new RegExp(`\\bexport\\s+[^'"\`;]+?\\s+from\\s+${STR}`, 'g'),
    new RegExp(`\\brequire\\s*\\(\\s*${STR}\\s*\\)`, 'g'),
    new RegExp(`\\bimport\\s*\\(\\s*${STR}\\s*\\)`, 'g'),
  ],
  python: [/^\s*from\s+(\.+[\w.]*)\s+import\b/gm, /^\s*import\s+([\w.]+(?:\s*,\s*[\w.]+)*)/gm],
  c: [/^\s*#\s*include\s+"([^"\n]+)"/gm],
  php: [
    new RegExp(`\\b(?:require|include|require_once|include_once)\\s*\\(?\\s*${STR}`, 'g'),
    // `__DIR__ . '/x.php'` is relative to the file's own folder
    Object.assign(new RegExp(`__DIR__\\s*\\.\\s*${STR}`, 'g'), { transform: (spec) => `./${spec.replace(/^\/+/, '')}` }),
  ],
  ruby: [new RegExp(`\\b(?:require_relative|load|require)\\s*\\(?\\s*${STR}`, 'g')],
  bash: [/^\s*(?:source|\.)\s+["']?([^\s"';]+)/gm],
  perl: [new RegExp(`\\b(?:require|do)\\s*\\(?\\s*${STR}`, 'g'), new RegExp(`\\buse\\s+lib\\s+${STR}`, 'g')],
  lua: [new RegExp(`\\b(?:dofile|loadfile|require)\\s*\\(?\\s*${STR}`, 'g')],
  r: [new RegExp(`\\b(?:source|sys\\.source)\\s*\\(\\s*${STR}`, 'g')],
  rust: [new RegExp(`#\\[\\s*path\\s*=\\s*${STR}\\s*\\]`, 'g'), new RegExp(`\\b(?:include|include_str|include_bytes)!\\s*\\(\\s*${STR}`, 'g')],
  go: [new RegExp(`\\bimport\\s+(?:\\w+\\s+)?${STR}`, 'g'), new RegExp(`^\\s*(?:\\w+\\s+)?${STR}\\s*$`, 'gm')],
  java: [],
};
PATTERNS.typescript = PATTERNS.javascript;
PATTERNS.cpp = PATTERNS.c;

/** Module-style specifiers (no path separators) are packages / stdlib – ignore them. */
function isFileLike(language, spec) {
  if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/') || spec.startsWith('~') || spec.startsWith('\\')) return true;
  if (/^[A-Za-z]:[\\/]/.test(spec)) return true;
  if (spec.includes('..')) return true;
  switch (language) {
    case 'c':
    case 'cpp':
    case 'bash':
    case 'r':
    case 'rust':
    case 'php':
      return true; // these only ever reference files
    case 'ruby':
    case 'perl':
    case 'lua':
      return spec.includes('/') || /\.(rb|pl|pm|lua)$/.test(spec);
    default:
      return false;
  }
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) if (text[i] === '\n') line += 1;
  return line;
}

/** Python relative imports: ".x" -> "x", ".." -> "..", "..pkg.mod" -> "../pkg/mod". */
function pythonRelativeToPath(spec) {
  const dots = spec.match(/^\.+/)?.[0].length ?? 0;
  if (dots === 0) return null;
  const rest = spec.slice(dots).replace(/\./g, '/');
  const up = Array(dots - 1).fill('..').join('/');
  return [up, rest].filter(Boolean).join('/') || '.';
}

/** Extract `{ specifier, line }` for every file-like import in `code`. */
export function extractImports(language, code) {
  const patterns = PATTERNS[language];
  if (!patterns || typeof code !== 'string') return [];
  const found = [];
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(code)) !== null) {
      const raw = m[1];
      // `^\s*` may swallow preceding blank lines – count from the first non-space char of the match
      const line = lineOf(code, m.index + (m[0].length - m[0].trimStart().length));
      if (language === 'python') {
        if (pattern === patterns[0]) {
          found.push({ specifier: raw, path: pythonRelativeToPath(raw), line });
        }
        continue; // plain `import x` may be stdlib – not checked statically
      }
      for (const spec of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
        const resolvedSpec = pattern.transform ? pattern.transform(spec) : spec;
        if (isFileLike(language, resolvedSpec)) found.push({ specifier: spec, path: resolvedSpec, line });
      }
    }
  }
  return found;
}

/**
 * Scan every file in a workspace snapshot.
 * @param {{ path: string, content: string }[]} files
 * @returns {{ violations: Array<{ file, line, specifier, reason }>, imports: number }}
 */
export function scanWorkspace(files) {
  const violations = [];
  let imports = 0;
  for (const file of files) {
    const language = languageForPath(file.path);
    if (!language) continue;
    const dir = dirname(file.path);
    for (const imp of extractImports(language, file.content)) {
      imports += 1;
      const resolved = resolveRelative(dir, imp.path);
      if (!resolved.ok) {
        violations.push({ file: file.path, line: imp.line, specifier: imp.specifier, reason: resolved.reason });
      }
    }
  }
  return { violations, imports };
}

/** Human-readable summary for an HTTP error payload. */
export function describeViolations(violations) {
  return violations.map((v) => `${v.file}:${v.line} imports "${v.specifier}" – ${v.reason}`).join('\n');
}
