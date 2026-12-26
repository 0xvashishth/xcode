/* Test double for @monaco-editor/react: a textarea that drives the mount callbacks. */
import { useEffect, useRef } from 'react';
import { monaco, createFakeEditor } from './monaco.js';

export const loader = { config: () => {} };

export const __test = { lastEditor: null, lastMonaco: monaco };

export default function EditorStub({ value, onChange, language, path, theme, options, beforeMount, onMount }) {
  const mounted = useRef(false);
  const initialPath = useRef(path);
  useEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    beforeMount?.(monaco);
    const editor = createFakeEditor({ uri: initialPath.current });
    __test.lastEditor = editor;
    onMount?.(editor, monaco);
  }, [beforeMount, onMount]);
  // mimic @monaco-editor/react swapping the model when `path` changes
  useEffect(() => {
    const editor = __test.lastEditor;
    if (!editor || !path) return;
    editor.__setModelUri(path);
  }, [path]);

  return (
    <textarea
      data-testid="monaco-editor"
      data-language={language}
      data-path={path}
      data-theme={theme}
      data-fontsize={options?.fontSize}
      data-minimap={String(options?.minimap?.enabled)}
      data-wordwrap={options?.wordWrap}
      data-readonly={String(Boolean(options?.readOnly))}
      readOnly={Boolean(options?.readOnly)}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.ctrlKey) __test.lastEditor?.__actions.get('xcode.run')?.run();
        if (e.key === 's' && e.ctrlKey) __test.lastEditor?.__actions.get('xcode.save')?.run();
      }}
    />
  );
}
