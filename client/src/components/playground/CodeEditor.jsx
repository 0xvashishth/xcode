import { useEffect, useImperativeHandle, useRef, forwardRef, useCallback } from 'react';
import Editor from '@monaco-editor/react';
import '../../lib/monaco/index.js';
import { setupMonaco, diagnosticsToMarkers, markerToProblem, MARKER_OWNER } from '../../lib/monaco/setup.js';
import { setInlineCompletionHandler } from '../../lib/monaco/inlineCompletions.js';
import { LANGUAGES } from '../../lib/languages.js';
import { Loader } from '../Loader.jsx';

const MONACO_LANGUAGE_IDS = [...new Set(LANGUAGES.map((l) => l.monaco))];

/**
 * Monaco-based editor with run/save shortcuts, server diagnostics as markers
 * and an imperative handle for toolbar actions (format, find, go to line…).
 */
export const CodeEditor = forwardRef(function CodeEditor(
  { value, onChange, language, path, theme, fontSize, minimap = true, wordWrap = false, diagnostics = [], onRun, onSave, onCursorChange, onProblemsChange, inlineCompletion = null, readOnly = false, onMount, height = '100%' },
  ref,
) {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const callbacks = useRef({ onRun, onSave, onCursorChange, onProblemsChange, onMount });
  callbacks.current = { onRun, onSave, onCursorChange, onProblemsChange, onMount };

  const publishProblems = useCallback(() => {
    const monaco = monacoRef.current;
    const model = editorRef.current?.getModel();
    if (!monaco || !model) return;
    const markers = monaco.editor.getModelMarkers({ resource: model.uri });
    callbacks.current.onProblemsChange?.(markers.map((m) => markerToProblem(monaco, m)));
  }, []);

  const handleMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    editor.addAction({
      id: 'xcode.run',
      label: 'Run program',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: () => callbacks.current.onRun?.(),
    });
    editor.addAction({
      id: 'xcode.save',
      label: 'Save & share snippet',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS],
      run: () => callbacks.current.onSave?.(),
    });

    editor.onDidChangeCursorPosition((e) => {
      callbacks.current.onCursorChange?.({ line: e.position.lineNumber, column: e.position.column });
    });
    monaco.editor.onDidChangeMarkers(() => publishProblems());
    editor.focus();
    callbacks.current.onMount?.(editor, monaco);
  };

  // AI ghost-text: install (or remove) the page's completion handler.
  useEffect(() => {
    setInlineCompletionHandler(inlineCompletion);
    return () => setInlineCompletionHandler(null);
  }, [inlineCompletion]);

  // Push server diagnostics into the model as markers.
  useEffect(() => {
    const monaco = monacoRef.current;
    const model = editorRef.current?.getModel();
    if (!monaco || !model) return;
    monaco.editor.setModelMarkers(model, MARKER_OWNER, diagnosticsToMarkers(monaco, diagnostics, model));
    publishProblems();
  }, [diagnostics, publishProblems]);

  useImperativeHandle(ref, () => ({
    format: () => editorRef.current?.getAction('editor.action.formatDocument')?.run(),
    find: () => editorRef.current?.getAction('actions.find')?.run(),
    commandPalette: () => editorRef.current?.getAction('editor.action.quickCommand')?.run(),
    gotoLine: (line, column = 1) => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.revealLineInCenter(line);
      editor.setPosition({ lineNumber: line, column });
      editor.focus();
    },
    focus: () => editorRef.current?.focus(),
    getEditor: () => editorRef.current,
    /** Text currently selected in the editor ('' when nothing is selected). */
    getSelection: () => {
      const editor = editorRef.current;
      const model = editor?.getModel();
      const selection = editor?.getSelection?.();
      if (!model || !selection || typeof model.getValueInRange !== 'function') return '';
      return model.getValueInRange(selection) ?? '';
    },
    /** Insert text at the cursor (replacing the selection, if any). */
    insertText: (text) => {
      const editor = editorRef.current;
      if (!editor) return false;
      const selection = editor.getSelection?.();
      const position = editor.getPosition?.();
      const monaco = monacoRef.current;
      const range = selection ?? (position && monaco ? new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column) : null);
      if (!range) return false;
      editor.executeEdits('ai-assistant', [{ range, text, forceMoveMarkers: true }]);
      editor.focus();
      return true;
    },
  }));

  return (
    <Editor
      height={height}
      language={language}
      path={path}
      theme={theme}
      value={value}
      onChange={(next) => onChange(next ?? '')}
      beforeMount={(monaco) => setupMonaco(monaco, MONACO_LANGUAGE_IDS)}
      onMount={handleMount}
      loading={<Loader label="Loading editor…" />}
      options={{
        readOnly,
        domReadOnly: readOnly,
        fontSize,
        fontFamily: "'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        fontLigatures: true,
        minimap: { enabled: minimap, renderCharacters: false },
        wordWrap: wordWrap ? 'on' : 'off',
        lineNumbers: 'on',
        renderLineHighlight: 'all',
        cursorBlinking: 'smooth',
        cursorSmoothCaretAnimation: 'on',
        smoothScrolling: true,
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 4,
        insertSpaces: true,
        bracketPairColorization: { enabled: true },
        guides: { bracketPairs: true, indentation: true },
        autoClosingBrackets: 'languageDefined',
        autoClosingQuotes: 'languageDefined',
        autoIndent: 'full',
        formatOnPaste: true,
        formatOnType: true,
        quickSuggestions: { other: true, comments: false, strings: false },
        suggestOnTriggerCharacters: true,
        acceptSuggestionOnEnter: 'on',
        snippetSuggestions: 'inline',
        wordBasedSuggestions: 'currentDocument',
        parameterHints: { enabled: true },
        folding: true,
        foldingHighlight: true,
        showFoldingControls: 'mouseover',
        matchBrackets: 'always',
        renderWhitespace: 'selection',
        lightbulb: { enabled: 'on' },
        inlayHints: { enabled: 'on' },
        inlineSuggest: { enabled: true, showToolbar: 'onHover' },
        stickyScroll: { enabled: true },
        linkedEditing: true,
        occurrencesHighlight: 'singleFile',
        padding: { top: 12, bottom: 12 },
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
        mouseWheelZoom: true,
      }}
    />
  );
});
