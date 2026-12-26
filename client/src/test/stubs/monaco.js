/* Fake Monaco namespace for jsdom tests – mirrors the parts of the API we use. */
import { vi } from 'vitest';

export function createFakeMonaco() {
  const markers = new Map(); // owner -> markers
  const markerListeners = [];
  const completionProviders = new Map();
  const languageDefs = {
    python: { keywords: ['def', 'class', 'for', 'import'], builtins: ['print', 'len', 'range'] },
    c: { keywords: ['int', 'return', 'if', 'for'], typeKeywords: ['char', 'void'], operators: ['+', '-'] },
  };
  const monaco = {
    editor: {
      defineTheme: vi.fn(),
      setModelMarkers: vi.fn((model, owner, list) => {
        markers.set(owner, list);
        markerListeners.forEach((cb) => cb());
      }),
      getModelMarkers: vi.fn(() => [...markers.values()].flat()),
      onDidChangeMarkers: vi.fn((cb) => {
        markerListeners.push(cb);
        return { dispose: () => {} };
      }),
    },
    languages: {
      getLanguages: () => Object.keys(languageDefs).map((id) => ({ id, loader: async () => ({ language: languageDefs[id] }) })).concat([{ id: 'broken', loader: async () => { throw new Error('nope'); } }, { id: 'noloader' }]),
      registerCompletionItemProvider: vi.fn((id, provider) => completionProviders.set(id, provider)),
      CompletionItemKind: { Keyword: 17, Snippet: 27 },
      CompletionItemInsertTextRule: { InsertAsSnippet: 4 },
      typescript: {
        ScriptTarget: { ESNext: 99 },
        ModuleKind: { ESNext: 99 },
        typescriptDefaults: { setCompilerOptions: vi.fn(), addExtraLib: vi.fn(), setDiagnosticsOptions: vi.fn(), setEagerModelSync: vi.fn() },
        javascriptDefaults: { setCompilerOptions: vi.fn(), addExtraLib: vi.fn(), setDiagnosticsOptions: vi.fn(), setEagerModelSync: vi.fn() },
      },
    },
    KeyMod: { CtrlCmd: 2048, Shift: 1024, Alt: 512 },
    KeyCode: { Enter: 3, KeyS: 49 },
    MarkerSeverity: { Hint: 1, Info: 2, Warning: 4, Error: 8 },
    __completionProviders: completionProviders,
    __markers: markers,
  };
  return monaco;
}

export function createFakeEditor() {
  const actions = new Map();
  const cursorListeners = [];
  const model = {
    uri: 'inmemory://model/1',
    getLineMaxColumn: (line) => (line === 2 ? 20 : 10),
    getWordAtPosition: ({ lineNumber, column }) => (lineNumber === 1 && column === 5 ? { startColumn: 5, endColumn: 9 } : null),
    getWordUntilPosition: () => ({ word: 'pr', startColumn: 1, endColumn: 3 }),
  };
  const editor = {
    addAction: vi.fn((action) => actions.set(action.id, action)),
    onDidChangeCursorPosition: vi.fn((cb) => {
      cursorListeners.push(cb);
      return { dispose: () => {} };
    }),
    getModel: () => model,
    getAction: vi.fn((id) => ({ run: vi.fn(() => `ran:${id}`) })),
    revealLineInCenter: vi.fn(),
    setPosition: vi.fn(),
    focus: vi.fn(),
    __actions: actions,
    __moveCursor: (line, column) => cursorListeners.forEach((cb) => cb({ position: { lineNumber: line, column } })),
  };
  return editor;
}

export const monaco = createFakeMonaco();
