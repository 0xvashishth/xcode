import { describe, it, expect } from 'vitest';
import {
  LANGUAGES,
  LANGUAGE_IDS,
  describeLanguage,
  probeArgsFor,
  parseBash,
  parseGccStyle,
  parseJavac,
  parseNodeCheck,
  parsePerl,
  parsePhp,
  parsePython,
  parseRuby,
  parseRustc,
} from '../src/services/languages.js';

describe('language registry', () => {
  it('exposes 14 well-formed specs', () => {
    expect(LANGUAGE_IDS).toEqual(['c', 'cpp', 'python', 'javascript', 'typescript', 'php', 'java', 'go', 'rust', 'ruby', 'bash', 'perl', 'lua', 'r']);
    const ctx = { source: '/w/main.x', binary: '/w/program', workDir: '/w', wsDir: '/w/ws', outDir: '/w/out', tmpDir: '/t', sources: ['/w/main.x'], nodeFlags: [], pythonGuard: '/g.py' };
    for (const spec of Object.values(LANGUAGES)) {
      expect(spec.binaries.length).toBeGreaterThan(0);
      const [cmd, args] = spec.run(ctx);
      expect(typeof cmd).toBe('string');
      expect(Array.isArray(args)).toBe(true);
      if (spec.compile) expect(spec.compile(ctx)[1].join(' ')).toContain('main.x');
      if (spec.lint) {
        const [lintCmd, lintArgs] = spec.lint.command(ctx);
        expect(typeof lintCmd).toBe('string');
        expect(lintArgs.some((a) => String(a).includes('main.x'))).toBe(true);
        expect(spec.lint.parse({ stdout: '', stderr: '' })).toEqual([]);
      }
      if (spec.env) expect(spec.env(ctx).GOCACHE).toContain('/t');
    }
  });

  it('describes a language for the API', () => {
    expect(describeLanguage(LANGUAGES.java, true)).toEqual({
      id: 'java',
      label: 'Java',
      extension: 'java',
      filename: 'Main.java',
      compiled: true,
      lint: true,
      available: true,
    });
    expect(describeLanguage(LANGUAGES.python, false)).toMatchObject({ filename: 'main.py', compiled: false, available: false });
  });

  it('knows how to ask each binary for its version', () => {
    expect(probeArgsFor('gcc')).toEqual(['--version']);
    expect(probeArgsFor('javac')).toEqual(['-version']);
    expect(probeArgsFor('go')).toEqual(['version']);
    expect(probeArgsFor('lua')).toEqual(['-v']);
  });

  it('maps file extensions to languages', async () => {
    const { languageForPath, EXTENSION_LANGUAGES } = await import('../src/services/languages.js');
    expect(languageForPath('src/Main.JAVA')).toBe('java');
    expect(languageForPath('a/b.hpp')).toBe('cpp');
    expect(languageForPath('x.mjs')).toBe('javascript');
    expect(languageForPath('README')).toBeNull();
    expect(languageForPath('.bashrc')).toBeNull();
    expect(languageForPath('notes.txt')).toBeNull();
    for (const lang of Object.values(EXTENSION_LANGUAGES)) expect(LANGUAGES[lang]).toBeTruthy();
  });

  it('typescript availability depends on node supporting type stripping', () => {
    expect(LANGUAGES.typescript.detect(() => null)).toBe(false);
    expect(typeof LANGUAGES.typescript.detect(() => '/usr/bin/node')).toBe('boolean');
  });
});

describe('diagnostic parsers', () => {
  it('parses gcc style output', () => {
    const text = `main.c: In function 'main':
main.c:3:5: error: expected ';' before '}' token
main.c:2:9: warning: unused variable 'x' [-Wunused-variable]
main.c:4:1: note: declared here
main.c:9: fatal error: something
random noise`;
    expect(parseGccStyle(text, 'gcc')).toEqual([
      { line: 3, column: 5, severity: 'error', message: "expected ';' before '}' token", source: 'gcc', file: 'main.c' },
      { line: 2, column: 9, severity: 'warning', message: "unused variable 'x' [-Wunused-variable]", source: 'gcc', file: 'main.c' },
      { line: 4, column: 1, severity: 'info', message: 'declared here', source: 'gcc', file: 'main.c' },
      { line: 9, column: 1, severity: 'error', message: 'something', source: 'gcc', file: 'main.c' },
    ]);
  });

  it('parses python json output and falls back for garbage', () => {
    expect(parsePython('[{"line": 2, "column": 7, "message": "invalid syntax"}]\n')).toEqual([
      { line: 2, column: 7, severity: 'error', message: 'invalid syntax', source: 'python' },
    ]);
    expect(parsePython('[]')).toEqual([]);
    expect(parsePython('')).toEqual([]);
    expect(parsePython('Traceback boom')[0]).toMatchObject({ line: 1, message: 'Traceback boom' });
  });

  it('parses node --check output', () => {
    const stderr = `main.js:2
let x = ;
        ^

SyntaxError: Unexpected token ';'
    at wrapSafe (node:internal/modules/cjs/loader:1378:20)`;
    expect(parseNodeCheck(stderr)).toEqual([{ line: 2, column: 9, severity: 'error', message: "SyntaxError: Unexpected token ';'", source: 'node' }]);
    expect(parseNodeCheck('')).toEqual([]);
    expect(parseNodeCheck('ReferenceError: weird')[0]).toMatchObject({ line: 1, column: 1 });
  });

  it('parses php -l output', () => {
    const text = `PHP Parse error:  syntax error, unexpected token "}" in main.php on line 3
PHP Warning:  Something odd in main.php on line 5
Errors parsing main.php`;
    expect(parsePhp(text)).toEqual([
      { line: 3, column: 1, severity: 'error', message: 'syntax error, unexpected token "}"', source: 'php' },
      { line: 5, column: 1, severity: 'warning', message: 'Something odd', source: 'php' },
    ]);
    expect(parsePhp('No syntax errors detected in main.php')).toEqual([]);
  });

  it('parses javac output with caret columns', () => {
    const stderr = `Main.java:3: error: ';' expected
        int x = 1
                 ^
Main.java:5: warning: [rawtypes] found raw type: List
    List l;
    ^
2 problems`;
    expect(parseJavac(stderr)).toEqual([
      { line: 3, column: 18, severity: 'error', message: "';' expected", source: 'javac', file: 'Main.java' },
      { line: 5, column: 5, severity: 'warning', message: '[rawtypes] found raw type: List', source: 'javac', file: 'Main.java' },
    ]);
  });

  it('parses rustc json output', () => {
    const lines = [
      JSON.stringify({ message: 'cannot find value `y`', level: 'error', spans: [{ is_primary: true, line_start: 2, column_start: 13, line_end: 2, column_end: 14 }] }),
      JSON.stringify({ message: 'unused variable', level: 'warning', spans: [{ is_primary: false, line_start: 1, column_start: 9 }] }),
      JSON.stringify({ message: 'aborting due to 1 previous error', level: 'error', spans: [] }),
      JSON.stringify({ message: 'For more information', level: 'failure-note', spans: [] }),
      'not json',
      '{broken',
    ].join('\n');
    expect(parseRustc(lines)).toEqual([
      { line: 2, column: 13, endLine: 2, endColumn: 14, severity: 'error', message: 'cannot find value `y`', source: 'rustc' },
      { line: 1, column: 9, endLine: undefined, endColumn: undefined, severity: 'warning', message: 'unused variable', source: 'rustc' },
    ]);
  });

  it('parses ruby, bash and perl output', () => {
    expect(parseRuby('main.rb:3: syntax error, unexpected end-of-input\nmain.rb: Syntax OK')).toEqual([
      { line: 3, column: 1, severity: 'error', message: 'syntax error, unexpected end-of-input', source: 'ruby', file: 'main.rb' },
    ]);
    expect(parseBash("main.sh: line 2: syntax error near unexpected token `fi'\nmain.sh: line 2: `fi fi }'")).toEqual([
      { line: 2, column: 1, severity: 'error', message: "syntax error near unexpected token `fi'", source: 'bash' },
    ]);
    expect(parsePerl('syntax error at main.pl line 1, near "= ;"\nmain.pl had compilation errors.\nmain.pl syntax OK')).toEqual([
      { line: 1, column: 1, severity: 'error', message: 'syntax error, near "= ;"', source: 'perl' },
    ]);
    expect(parsePerl('Bareword found at main.pl line 4.')).toEqual([
      { line: 4, column: 1, severity: 'error', message: 'Bareword found', source: 'perl' },
    ]);
  });
});
