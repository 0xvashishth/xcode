import { registerThemes } from './themes.js';
import { registerCompletions } from './completions.js';
import { registerInlineCompletions } from './inlineCompletions.js';

export const MARKER_OWNER = 'xcode-lint';

/** Minimal Node.js globals so the TypeScript service does not flag `process`, `require`, … */
export const NODE_GLOBALS_DTS = `
declare var console: {
  log(...args: any[]): void;
  error(...args: any[]): void;
  warn(...args: any[]): void;
  info(...args: any[]): void;
  debug(...args: any[]): void;
  table(data: any): void;
  time(label?: string): void;
  timeEnd(label?: string): void;
};
declare var process: {
  argv: string[];
  env: Record<string, string | undefined>;
  version: string;
  platform: string;
  stdin: { on(event: string, listener: (...args: any[]) => void): any; read(): any; setEncoding(e: string): void };
  stdout: { write(chunk: string): boolean };
  exit(code?: number): never;
  hrtime: { bigint(): bigint };
};
declare function require(id: string): any;
declare var module: { exports: any };
declare var exports: any;
declare var __dirname: string;
declare var __filename: string;
declare function setTimeout(cb: (...args: any[]) => void, ms?: number, ...args: any[]): number;
declare function setInterval(cb: (...args: any[]) => void, ms?: number, ...args: any[]): number;
declare function clearTimeout(id: number): void;
declare function clearInterval(id: number): void;
`;

let configured = false;

/** One-time global Monaco configuration (themes, completions, TS options). */
export function setupMonaco(monaco, languageIds = []) {
  if (configured) return;
  configured = true;
  registerThemes(monaco);
  registerCompletions(monaco, languageIds);
  registerInlineCompletions(monaco);

  const ts = monaco.languages.typescript;
  if (ts) {
    const compilerOptions = {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      allowNonTsExtensions: true,
      allowJs: true,
      strict: false,
      noImplicitAny: false,
      lib: ['esnext'],
    };
    ts.typescriptDefaults.setCompilerOptions(compilerOptions);
    ts.javascriptDefaults.setCompilerOptions(compilerOptions);
    ts.typescriptDefaults.addExtraLib(NODE_GLOBALS_DTS, 'file:///node-globals.d.ts');
    ts.javascriptDefaults.addExtraLib(NODE_GLOBALS_DTS, 'file:///node-globals.d.ts');
    ts.typescriptDefaults.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false });
    ts.javascriptDefaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
    ts.typescriptDefaults.setEagerModelSync(true);
    ts.javascriptDefaults.setEagerModelSync(true);
  }
}

const SEVERITY = { error: 'Error', warning: 'Warning', info: 'Info' };

/** Convert API diagnostics into Monaco markers. */
export function diagnosticsToMarkers(monaco, diagnostics = [], model) {
  return diagnostics.map((d) => {
    const line = Math.max(1, d.line ?? 1);
    const column = Math.max(1, d.column ?? 1);
    let endLine = d.endLine ?? line;
    let endColumn = d.endColumn ?? column + 1;
    if (!d.endColumn && model && typeof model.getLineMaxColumn === 'function') {
      // Highlight to the end of the word when the tool only gives a start column.
      const word = model.getWordAtPosition?.({ lineNumber: line, column });
      endColumn = word ? word.endColumn : Math.max(column + 1, model.getLineMaxColumn(line));
      endLine = line;
    }
    return {
      severity: monaco.MarkerSeverity[SEVERITY[d.severity] ?? 'Error'],
      message: d.message,
      source: d.source,
      startLineNumber: line,
      startColumn: column,
      endLineNumber: endLine,
      endColumn,
    };
  });
}

/** Normalise a Monaco marker into the shape the Problems panel renders. */
export function markerToProblem(monaco, marker) {
  const severity =
    marker.severity === monaco.MarkerSeverity.Error
      ? 'error'
      : marker.severity === monaco.MarkerSeverity.Warning
        ? 'warning'
        : 'info';
  return {
    line: marker.startLineNumber,
    column: marker.startColumn,
    severity,
    message: marker.message,
    source: marker.source ?? marker.owner ?? '',
  };
}

/** Test hook. */
export function resetMonacoSetup() {
  configured = false;
}
