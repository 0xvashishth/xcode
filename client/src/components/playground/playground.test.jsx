import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { OutputPanel } from './OutputPanel.jsx';
import { CodeEditor } from './CodeEditor.jsx';

describe('OutputPanel', () => {
  it('shows the idle hint', () => {
    render(<OutputPanel result={null} error={null} running={false} />);
    expect(screen.getByText(/Press/)).toBeInTheDocument();
  });

  it('shows running state', () => {
    render(<OutputPanel result={null} error={null} running />);
    expect(screen.getByText('Running…')).toBeInTheDocument();
  });

  it('renders stdout with a success badge', () => {
    render(<OutputPanel result={{ ok: true, exitCode: 0, stdout: 'hi\n', stderr: '', durationMs: 12, phase: 'run' }} running={false} />);
    expect(screen.getByText('Exit 0')).toHaveClass('badge-green');
    expect(screen.getByText('12 ms')).toBeInTheDocument();
    expect(screen.getByText('hi')).toHaveClass('output-stdout');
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
  it('passes props through to the editor and wires Ctrl+Enter to run', () => {
    const onChange = vi.fn();
    const onRun = vi.fn();
    render(<CodeEditor value="x" onChange={onChange} mode="python" theme="monokai" fontSize={16} onRun={onRun} />);
    const editor = screen.getByTestId('ace-editor');
    expect(editor).toHaveAttribute('data-mode', 'python');
    expect(editor).toHaveAttribute('data-theme', 'monokai');
    expect(editor).toHaveAttribute('data-fontsize', '16');
    fireEvent.change(editor, { target: { value: 'y' } });
    expect(onChange).toHaveBeenCalledWith('y');
    fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    expect(onRun).toHaveBeenCalled();
  });

  it('tolerates a missing onRun handler', () => {
    render(<CodeEditor value="x" onChange={() => {}} mode="python" theme="monokai" fontSize={16} />);
    fireEvent.keyDown(screen.getByTestId('ace-editor'), { key: 'Enter', ctrlKey: true });
  });
});
