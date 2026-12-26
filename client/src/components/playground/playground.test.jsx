import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRef } from 'react';
import { fireEvent, render, screen, act, waitFor } from '@testing-library/react';
import { OutputPanel } from './OutputPanel.jsx';
import { CodeEditor } from './CodeEditor.jsx';
import { ProblemsPanel } from './ProblemsPanel.jsx';
import { StatusBar } from './StatusBar.jsx';
import { EditorSettings, ShortcutsPopover, DEFAULT_SETTINGS, SHORTCUTS } from './EditorSettings.jsx';
import { __test as monacoReact } from '@monaco-editor/react';
import { resetMonacoSetup } from '../../lib/monaco/setup.js';
import { resetCompletionRegistry } from '../../lib/monaco/completions.js';
import { provideInlineCompletions, resetInlineCompletions } from '../../lib/monaco/inlineCompletions.js';

describe('OutputPanel', () => {
  it('shows the idle hint', () => {
    render(<OutputPanel result={null} error={null} running={false} />);
    expect(screen.getByText(/Press/)).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
  });

  it('shows running state', () => {
    render(<OutputPanel result={null} error={null} running />);
    expect(screen.getByText('Running…')).toBeInTheDocument();
    expect(screen.getByText('Executing on the server')).toBeInTheDocument();
  });

  it('renders stdout with a success badge', () => {
    render(<OutputPanel result={{ ok: true, exitCode: 0, stdout: 'hi\n', stderr: '', durationMs: 12, phase: 'run' }} running={false} />);
    expect(screen.getByText('Exit 0')).toHaveClass('badge-green');
    expect(screen.getByText('12 ms')).toBeInTheDocument();
    expect(screen.getByText('hi')).toHaveClass('output-stdout');
    expect(screen.getByText('Finished · run')).toBeInTheDocument();
  });

  it('renders compile errors, timeouts, failures and truncation', () => {
    const { rerender } = render(
      <OutputPanel result={{ ok: false, exitCode: 1, stdout: '', stderr: 'boom', phase: 'compile', durationMs: 3 }} running={false} />,
    );
    expect(screen.getByText('Compile error')).toHaveClass('badge-red');
    expect(screen.getByText('boom')).toHaveClass('output-stderr');

    rerender(<OutputPanel result={{ ok: false, exitCode: null, stdout: 'partial', stderr: '', timedOut: true, phase: 'run', durationMs: 5000, truncated: true }} running={false} />);
    expect(screen.getByText('Timed out')).toHaveClass('badge-amber');
    expect(screen.getByText('output truncated')).toBeInTheDocument();
    expect(screen.getByText('5.00 s')).toBeInTheDocument();

    rerender(<OutputPanel result={{ ok: false, exitCode: 2, stdout: '', stderr: '', phase: 'run', durationMs: 1 }} running={false} />);
    expect(screen.getByText('Exit 2')).toHaveClass('badge-red');
    expect(screen.getByText('(program produced no output)')).toBeInTheDocument();

    rerender(<OutputPanel result={{ ok: false, exitCode: null, stdout: '', stderr: '', phase: 'run', durationMs: 1 }} running={false} />);
    expect(screen.getByText('Exit ?')).toBeInTheDocument();
  });

  it('renders request errors', () => {
    render(<OutputPanel result={null} error="Unable to reach the xcode API" running={false} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to reach');
  });
});

describe('CodeEditor', () => {
  beforeEach(() => {
    resetMonacoSetup();
    resetCompletionRegistry();
  });

  it('passes props to monaco and wires shortcuts', () => {
    const onChange = vi.fn();
    const onRun = vi.fn();
    const onSave = vi.fn();
    render(<CodeEditor value="x" onChange={onChange} language="python" path="python/main.py" theme="monokai" fontSize={16} minimap={false} wordWrap onRun={onRun} onSave={onSave} />);
    const editor = screen.getByTestId('monaco-editor');
    expect(editor).toHaveAttribute('data-language', 'python');
    expect(editor).toHaveAttribute('data-path', 'python/main.py');
    expect(editor).toHaveAttribute('data-theme', 'monokai');
    expect(editor).toHaveAttribute('data-fontsize', '16');
    expect(editor).toHaveAttribute('data-minimap', 'false');
    expect(editor).toHaveAttribute('data-wordwrap', 'on');
    fireEvent.change(editor, { target: { value: 'y' } });
    expect(onChange).toHaveBeenCalledWith('y');
    fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    expect(onRun).toHaveBeenCalled();
    fireEvent.keyDown(editor, { key: 's', ctrlKey: true });
    expect(onSave).toHaveBeenCalled();
    expect(monacoReact.lastEditor.focus).toHaveBeenCalled();
  });

  it('tolerates undefined values and missing handlers', () => {
    const onChange = vi.fn();
    render(<CodeEditor value="x" onChange={onChange} language="python" theme="vs" fontSize={14} />);
    fireEvent.keyDown(screen.getByTestId('monaco-editor'), { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(screen.getByTestId('monaco-editor'), { key: 's', ctrlKey: true });
    act(() => monacoReact.lastEditor.__moveCursor(3, 4));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('publishes cursor position and problems, and sets markers from diagnostics', async () => {
    const onCursorChange = vi.fn();
    const onProblemsChange = vi.fn();
    const { rerender } = render(
      <CodeEditor value="x" onChange={() => {}} language="c" theme="vs" fontSize={14} onCursorChange={onCursorChange} onProblemsChange={onProblemsChange} diagnostics={[]} />,
    );
    act(() => monacoReact.lastEditor.__moveCursor(3, 4));
    expect(onCursorChange).toHaveBeenCalledWith({ line: 3, column: 4 });

    const diagnostics = [{ line: 1, column: 5, severity: 'error', message: 'bad', source: 'gcc' }];
    rerender(<CodeEditor value="x" onChange={() => {}} language="c" theme="vs" fontSize={14} onCursorChange={onCursorChange} onProblemsChange={onProblemsChange} diagnostics={diagnostics} />);
    await waitFor(() => expect(onProblemsChange).toHaveBeenLastCalledWith([expect.objectContaining({ line: 1, column: 5, severity: 'error', message: 'bad' })]));
    expect(monacoReact.lastMonaco.editor.setModelMarkers).toHaveBeenCalledWith(expect.anything(), 'xcode-lint', expect.any(Array));
  });

  it('reads the selection, inserts text and installs the inline completion handler', async () => {
    resetInlineCompletions();
    const ref = createRef();
    const handler = vi.fn(async () => 'ghost');
    const { rerender } = render(<CodeEditor ref={ref} value="x" onChange={() => {}} language="python" theme="vs" fontSize={14} inlineCompletion={handler} />);
    const editor = monacoReact.lastEditor;
    expect(ref.current.getSelection()).toBe('def');
    expect(ref.current.insertText('NEW')).toBe(true);
    expect(editor.executeEdits).toHaveBeenCalledWith('ai-assistant', [expect.objectContaining({ text: 'NEW', forceMoveMarkers: true })]);
    editor.getSelection.mockReturnValueOnce(null);
    expect(ref.current.insertText('AT-CURSOR')).toBe(true);
    expect(editor.executeEdits).toHaveBeenLastCalledWith('ai-assistant', [expect.objectContaining({ range: expect.objectContaining({ startLineNumber: 2, startColumn: 5 }) })]);
    editor.getSelection.mockReturnValueOnce(null);
    editor.getPosition.mockReturnValueOnce(null);
    expect(ref.current.insertText('nowhere')).toBe(false);
    editor.getSelection.mockReturnValueOnce(null);
    expect(ref.current.getSelection()).toBe('');

    const model = editor.getModel();
    const result = await provideInlineCompletions(monacoReact.lastMonaco, model, { lineNumber: 2, column: 5 }, { isCancellationRequested: false, onCancellationRequested: () => {} });
    expect(result.items[0].insertText).toBe('ghost');
    rerender(<CodeEditor ref={ref} value="x" onChange={() => {}} language="python" theme="vs" fontSize={14} inlineCompletion={null} />);
    expect(await provideInlineCompletions(monacoReact.lastMonaco, model, { lineNumber: 2, column: 5 }, { isCancellationRequested: false, onCancellationRequested: () => {} })).toEqual({ items: [] });
  });

  it('exposes editor actions through the ref', () => {
    const ref = createRef();
    render(<CodeEditor ref={ref} value="x" onChange={() => {}} language="c" theme="vs" fontSize={14} />);
    const editor = monacoReact.lastEditor;
    ref.current.format();
    ref.current.find();
    ref.current.commandPalette();
    expect(editor.getAction).toHaveBeenCalledWith('editor.action.formatDocument');
    expect(editor.getAction).toHaveBeenCalledWith('actions.find');
    expect(editor.getAction).toHaveBeenCalledWith('editor.action.quickCommand');
    ref.current.gotoLine(7, 2);
    expect(editor.revealLineInCenter).toHaveBeenCalledWith(7);
    expect(editor.setPosition).toHaveBeenCalledWith({ lineNumber: 7, column: 2 });
    ref.current.focus();
    expect(ref.current.getEditor()).toBe(editor);
    ref.current.gotoLine(1);
  });
});

describe('ProblemsPanel', () => {
  it('renders states when empty', () => {
    const { rerender } = render(<ProblemsPanel problems={[]} status="checking" />);
    expect(screen.getByText(/Checking syntax/)).toBeInTheDocument();
    rerender(<ProblemsPanel problems={[]} status="unsupported" />);
    expect(screen.getByText(/not available/)).toBeInTheDocument();
    rerender(<ProblemsPanel problems={[]} status="error" />);
    expect(screen.getByText(/Could not reach/)).toBeInTheDocument();
    rerender(<ProblemsPanel problems={[]} status="ok" />);
    expect(screen.getByText(/No problems/)).toBeInTheDocument();
  });

  it('lists problems and reports selection', () => {
    const onSelect = vi.fn();
    const problems = [
      { line: 1, column: 2, severity: 'error', message: 'bad', source: 'gcc' },
      { line: 3, column: 4, severity: 'warning', message: 'meh', source: 'gcc' },
      { line: 5, column: 6, severity: 'weird', message: 'info', source: 'x' },
    ];
    render(<ProblemsPanel problems={problems} status="ok" onSelect={onSelect} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByText('bad'));
    expect(onSelect).toHaveBeenCalledWith(problems[0]);
    render(<ProblemsPanel problems={problems} status="ok" />);
    fireEvent.click(screen.getAllByText('meh')[1]);
  });
});

describe('StatusBar', () => {
  it('summarises editor state', () => {
    const onProblemsClick = vi.fn();
    const problems = [{ severity: 'error' }, { severity: 'warning' }, { severity: 'warning' }];
    const { rerender } = render(
      <StatusBar cursor={{ line: 3, column: 9 }} language={{ label: 'C' }} problems={problems} lintStatus="ok" runtime={{ available: true }} onProblemsClick={onProblemsClick} />,
    );
    expect(screen.getByTestId('status-bar')).toHaveTextContent('Ln 3, Col 9');
    expect(screen.getByText('Diagnostics on')).toBeInTheDocument();
    expect(screen.getByText('runtime ready')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Show problems'));
    expect(onProblemsClick).toHaveBeenCalled();
    rerender(<StatusBar cursor={{ line: 1, column: 1 }} language={{ label: 'Go' }} problems={[]} lintStatus="checking" runtime={{ available: false }} />);
    expect(screen.getByText('Checking…')).toBeInTheDocument();
    expect(screen.getByText('runtime offline')).toBeInTheDocument();
    rerender(<StatusBar cursor={{ line: 1, column: 1 }} language={{ label: 'Go' }} lintStatus="unsupported" />);
    expect(screen.getByText('Diagnostics off')).toBeInTheDocument();
    rerender(<StatusBar cursor={{ line: 1, column: 1 }} language={{ label: 'Go' }} lintStatus="idle" />);
  });
});

describe('EditorSettings', () => {
  it('edits settings and resets', () => {
    const onChange = vi.fn();
    const onReset = vi.fn();
    render(<EditorSettings settings={DEFAULT_SETTINGS} onChange={onChange} onReset={onReset} />);
    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'dracula' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, theme: 'dracula' });
    fireEvent.change(screen.getByLabelText('Font size'), { target: { value: '18' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, fontSize: 18 });
    fireEvent.click(screen.getByLabelText('Minimap'));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, minimap: false });
    fireEvent.click(screen.getByLabelText('Word wrap'));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, wordWrap: true });
    fireEvent.click(screen.getByLabelText('Live diagnostics'));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, lint: false });
    fireEvent.click(screen.getByText('Reset to defaults'));
    expect(onReset).toHaveBeenCalled();
  });

  it('lists shortcuts', () => {
    render(<ShortcutsPopover />);
    expect(screen.getAllByRole('term')).toHaveLength(SHORTCUTS.length);
    expect(screen.getByText('Run program')).toBeInTheDocument();
  });
});
