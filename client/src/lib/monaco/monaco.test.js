import { describe, it, expect, beforeEach } from 'vitest';
import { createFakeMonaco, createFakeEditor } from '../../test/stubs/monaco.js';
import { CUSTOM_THEMES, THEMES, DEFAULT_THEME, registerThemes } from './themes.js';
import {
  SNIPPETS,
  NATIVE_INTELLISENSE,
  buildSuggestions,
  keywordsFrom,
  loadLanguageDefinition,
  registerCompletions,
  resetCompletionRegistry,
} from './completions.js';
import { setupMonaco, resetMonacoSetup, diagnosticsToMarkers, markerToProblem, MARKER_OWNER, NODE_GLOBALS_DTS } from './setup.js';

describe('themes', () => {
  it('generates well-formed custom themes', () => {
    for (const [id, theme] of Object.entries(CUSTOM_THEMES)) {
      expect(['vs', 'vs-dark']).toContain(theme.base);
      expect(theme.rules.length).toBeGreaterThan(20);
      expect(theme.colors['editor.background']).toMatch(/^#[0-9a-f]{6}$/);
      expect(THEMES.find((t) => t.id === id)).toBeTruthy();
    }
    expect(THEMES.find((t) => t.id === DEFAULT_THEME)).toBeTruthy();
    expect(THEMES.some((t) => !t.dark)).toBe(true);
  });

  it('registers every custom theme with monaco', () => {
    const monaco = createFakeMonaco();
    registerThemes(monaco);
    expect(monaco.editor.defineTheme).toHaveBeenCalledTimes(Object.keys(CUSTOM_THEMES).length);
    expect(monaco.editor.defineTheme).toHaveBeenCalledWith('xcode-dark', CUSTOM_THEMES['xcode-dark']);
  });
});

describe('completions', () => {
  beforeEach(() => resetCompletionRegistry());

  it('extracts keywords from monarch definitions', () => {
    expect(keywordsFrom({ keywords: ['if', 'else', 'if'], builtins: ['print'], operators: ['+', 'and'], typeKeywords: 7 })).toEqual(['and', 'else', 'if', 'print']);
    expect(keywordsFrom(null)).toEqual([]);
  });

  it('builds snippet + keyword suggestions filtered by prefix', () => {
    const monaco = createFakeMonaco();
    const range = { startLineNumber: 1, endLineNumber: 1, startColumn: 1, endColumn: 3 };
    const all = buildSuggestions(monaco, 'python', ['print', 'pass', 'def'], range);
    expect(all.map((s) => s.label)).toEqual([...SNIPPETS.python.map((s) => s.label), 'print', 'pass', 'def']);
    const filtered = buildSuggestions(monaco, 'python', ['print', 'pass', 'def'], range, 'pr');
    expect(filtered.map((s) => s.label)).toEqual(['print']);
    expect(filtered[0]).toMatchObject({ kind: 17, insertText: 'print', range });
    const snippet = buildSuggestions(monaco, 'python', [], range, 'de')[0];
    expect(snippet).toMatchObject({ kind: 27, insertTextRules: 4, detail: 'function' });
    expect(buildSuggestions(monaco, 'unknown-lang', ['x'], range)).toHaveLength(1);
  });

  it('loads and caches language definitions, tolerating failures', async () => {
    const monaco = createFakeMonaco();
    const def = await loadLanguageDefinition(monaco, 'python');
    expect(def.keywords).toContain('def');
    expect(await loadLanguageDefinition(monaco, 'python')).toBe(def);
    expect(await loadLanguageDefinition(monaco, 'broken')).toBeNull();
    expect(await loadLanguageDefinition(monaco, 'noloader')).toBeNull();
    expect(await loadLanguageDefinition(monaco, 'missing')).toBeNull();
  });

  it('registers providers for non-TypeScript languages only, once', async () => {
    const monaco = createFakeMonaco();
    registerCompletions(monaco, ['python', 'c', 'javascript', 'typescript']);
    registerCompletions(monaco, ['python']);
    expect(monaco.languages.registerCompletionItemProvider).toHaveBeenCalledTimes(2);
    expect(NATIVE_INTELLISENSE.has('typescript')).toBe(true);

    const provider = monaco.__completionProviders.get('python');
    const model = createFakeEditor().getModel();
    const result = await provider.provideCompletionItems(model, { lineNumber: 1, column: 3 });
    expect(result.suggestions.map((s) => s.label)).toEqual(['print']);
  });
});

describe('setup', () => {
  beforeEach(() => {
    resetMonacoSetup();
    resetCompletionRegistry();
  });

  it('configures themes, completions and the TypeScript service once', () => {
    const monaco = createFakeMonaco();
    setupMonaco(monaco, ['python', 'typescript']);
    setupMonaco(monaco, ['python']);
    expect(monaco.editor.defineTheme).toHaveBeenCalledTimes(Object.keys(CUSTOM_THEMES).length);
    const ts = monaco.languages.typescript;
    expect(ts.typescriptDefaults.setCompilerOptions).toHaveBeenCalledWith(expect.objectContaining({ target: 99, allowJs: true }));
    expect(ts.javascriptDefaults.addExtraLib).toHaveBeenCalledWith(NODE_GLOBALS_DTS, 'file:///node-globals.d.ts');
    expect(ts.javascriptDefaults.setDiagnosticsOptions).toHaveBeenCalledWith({ noSemanticValidation: true, noSyntaxValidation: false });
    expect(NODE_GLOBALS_DTS).toContain('declare var process');
  });

  it('works without the typescript service', () => {
    const monaco = createFakeMonaco();
    delete monaco.languages.typescript;
    expect(() => setupMonaco(monaco, ['python'])).not.toThrow();
  });

  it('converts diagnostics to markers', () => {
    const monaco = createFakeMonaco();
    const model = createFakeEditor().getModel();
    const markers = diagnosticsToMarkers(
      monaco,
      [
        { line: 1, column: 5, severity: 'error', message: 'bad', source: 'gcc' },
        { line: 2, column: 3, severity: 'warning', message: 'meh', source: 'gcc' },
        { line: 3, column: 1, endLine: 3, endColumn: 9, severity: 'info', message: 'fyi', source: 'gcc' },
        { severity: 'bogus', message: 'no position' },
      ],
      model,
    );
    expect(markers[0]).toMatchObject({ severity: 8, startLineNumber: 1, startColumn: 5, endLineNumber: 1, endColumn: 9, message: 'bad', source: 'gcc' });
    expect(markers[1]).toMatchObject({ severity: 4, startColumn: 3, endColumn: 20 });
    expect(markers[2]).toMatchObject({ severity: 2, endLineNumber: 3, endColumn: 9 });
    expect(markers[3]).toMatchObject({ severity: 8, startLineNumber: 1, startColumn: 1, endColumn: 10 });
    expect(diagnosticsToMarkers(monaco, [{ line: 4, column: 2, severity: 'error', message: 'x' }])[0]).toMatchObject({ endColumn: 3 });
    expect(diagnosticsToMarkers(monaco)).toEqual([]);
    expect(MARKER_OWNER).toBe('xcode-lint');
  });

  it('normalises markers into problems', () => {
    const monaco = createFakeMonaco();
    expect(markerToProblem(monaco, { severity: 8, startLineNumber: 2, startColumn: 4, message: 'm', owner: 'typescript' })).toEqual({ line: 2, column: 4, severity: 'error', message: 'm', source: 'typescript' });
    expect(markerToProblem(monaco, { severity: 4, startLineNumber: 1, startColumn: 1, message: 'w', source: 'gcc' }).severity).toBe('warning');
    expect(markerToProblem(monaco, { severity: 2, startLineNumber: 1, startColumn: 1, message: 'i' })).toMatchObject({ severity: 'info', source: '' });
  });
});
