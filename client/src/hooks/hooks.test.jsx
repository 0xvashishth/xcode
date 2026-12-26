import { describe, it, expect, vi } from 'vitest';
import { act, renderHook, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useLocalStorage } from './useLocalStorage.js';
import { useTypewriter } from './useTypewriter.js';
import { useCountUp } from './useCountUp.js';
import { ToastProvider, useToast } from './useToast.jsx';
import { useDiagnostics } from './useDiagnostics.js';
import { useAiSettings } from './useAiSettings.js';
import { AuthProvider } from '../lib/auth.jsx';
import { jsonResponse } from '../test/utils.jsx';

describe('useLocalStorage', () => {
  it('reads, writes and supports functional updates', () => {
    const { result } = renderHook(() => useLocalStorage('k', 1));
    expect(result.current[0]).toBe(1);
    act(() => result.current[1](5));
    expect(result.current[0]).toBe(5);
    expect(JSON.parse(window.localStorage.getItem('k'))).toBe(5);
    act(() => result.current[1]((v) => v + 1));
    expect(result.current[0]).toBe(6);
    const { result: again } = renderHook(() => useLocalStorage('k', 0));
    expect(again.current[0]).toBe(6);
  });

  it('survives corrupt or unavailable storage', () => {
    window.localStorage.setItem('bad', '{not json');
    const { result } = renderHook(() => useLocalStorage('bad', 'fallback'));
    expect(result.current[0]).toBe('fallback');
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    act(() => result.current[1]('x'));
    expect(result.current[0]).toBe('x');
    spy.mockRestore();
  });
});

describe('useTypewriter', () => {
  it('types, pauses, deletes and cycles', () => {
    vi.useFakeTimers();
    const strings = ['ab', 'c'];
    const { result } = renderHook(() => useTypewriter(strings, { typeSpeed: 10, deleteSpeed: 5, pause: 50 }));
    expect(result.current.text).toBe('');
    act(() => vi.advanceTimersByTime(10));
    expect(result.current.text).toBe('a');
    act(() => vi.advanceTimersByTime(10));
    expect(result.current.text).toBe('ab');
    act(() => vi.advanceTimersByTime(50)); // pause -> deleting
    expect(result.current.deleting).toBe(true);
    act(() => vi.advanceTimersByTime(5));
    expect(result.current.text).toBe('a');
    act(() => vi.advanceTimersByTime(5));
    expect(result.current.text).toBe('');
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.index).toBe(1);
    act(() => vi.advanceTimersByTime(10));
    expect(result.current.text).toBe('c');
    vi.useRealTimers();
  });

  it('stops on the last string when loop is false and handles empty input', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useTypewriter(['x'], { typeSpeed: 1, pause: 5, loop: false }));
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.text).toBe('x');
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.text).toBe('x');
    expect(result.current.deleting).toBe(false);
    const { result: empty } = renderHook(() => useTypewriter([]));
    expect(empty.current.text).toBe('');
    vi.useRealTimers();
  });
});

describe('useCountUp', () => {
  it('animates towards the target', () => {
    let now = 0;
    const frames = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    const { result } = renderHook(() => useCountUp(100, { duration: 100 }));
    expect(result.current).toBe(0);
    now = 50;
    act(() => frames.shift()(now));
    expect(result.current).toBeGreaterThan(0);
    expect(result.current).toBeLessThan(100);
    now = 100;
    act(() => frames.shift()(now));
    expect(result.current).toBe(100);
    expect(frames.length).toBe(0);
  });

  it('resets to zero for a zero target and does nothing when disabled', () => {
    const { result } = renderHook(() => useCountUp(0));
    expect(result.current).toBe(0);
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    renderHook(() => useCountUp(50, { enabled: false }));
    expect(raf).not.toHaveBeenCalled();
  });
});

describe('useToast', () => {
  function Demo() {
    const { toast, dismiss } = useToast();
    return (
      <>
        <button onClick={() => toast('Saved!', { tone: 'success', duration: 1000 })}>show</button>
        <button onClick={() => dismiss(1)}>dismiss</button>
      </>
    );
  }

  it('shows and dismisses toasts on click', async () => {
    render(
      <ToastProvider>
        <Demo />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('show'));
    expect(screen.getByRole('status')).toHaveTextContent('Saved!');
    expect(screen.getByRole('status')).toHaveClass('toast-success');
    fireEvent.click(screen.getByRole('status'));
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
  });

  it('auto-hides toasts after their duration', async () => {
    render(
      <ToastProvider>
        <Demo />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('show'));
    expect(screen.getByRole('status')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull(), { timeout: 2500 });
  });

  it('throws outside of a provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Demo />)).toThrow(/ToastProvider/);
    spy.mockRestore();
  });
});

describe('useDiagnostics', () => {
  it('debounces lint requests and reports diagnostics', async () => {
    const fetchMock = vi.fn(async (url, init) => {
      const body = JSON.parse(init.body);
      return jsonResponse({ language: body.language, supported: true, diagnostics: body.code.includes('bad') ? [{ line: 1, column: 1, severity: 'error', message: 'bad' }] : [] });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result, rerender } = renderHook((props) => useDiagnostics(props), { initialProps: { language: 'c', code: 'ok', delay: 10 } });
    expect(result.current.status).toBe('idle');
    await waitFor(() => expect(result.current.status).toBe('ok'));
    expect(result.current.diagnostics).toEqual([]);

    rerender({ language: 'c', code: 'b', delay: 10 });
    rerender({ language: 'c', code: 'ba', delay: 10 });
    rerender({ language: 'c', code: 'bad', delay: 10 });
    await waitFor(() => expect(result.current.diagnostics).toHaveLength(1));
    // only the first + the last (debounced) request were sent
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('handles unsupported languages, empty code, disabled state and failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ supported: false, diagnostics: [] })));
    const { result, rerender } = renderHook((props) => useDiagnostics(props), { initialProps: { language: 'lua', code: 'x', delay: 5 } });
    await waitFor(() => expect(result.current.status).toBe('unsupported'));

    rerender({ language: 'lua', code: '   ', delay: 5 });
    expect(result.current.status).toBe('ok');

    rerender({ language: 'lua', code: 'x', delay: 5, enabled: false });
    expect(result.current.status).toBe('idle');

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('down'); }));
    rerender({ language: 'lua', code: 'y', delay: 5, enabled: true });
    await waitFor(() => expect(result.current.status).toBe('error'));
  });

  it('accepts a custom lint function', async () => {
    const lint = vi.fn(async () => ({ supported: true, diagnostics: [{ line: 1, column: 1, severity: 'warning', message: 'custom' }] }));
    const { result } = renderHook(() => useDiagnostics({ language: 'c', code: 'x', delay: 1, lint }));
    await waitFor(() => expect(result.current.diagnostics[0]?.message).toBe('custom'));
    expect(lint).toHaveBeenCalledWith({ language: 'c', code: 'x' }, expect.objectContaining({ signal: expect.anything() }));
  });

  it('ignores stale responses', async () => {
    let resolveFirst;
    const first = new Promise((resolve) => { resolveFirst = resolve; });
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => first)
      .mockImplementationOnce(async () => jsonResponse({ supported: true, diagnostics: [{ line: 2, column: 1, severity: 'error', message: 'second' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const { result, rerender } = renderHook((props) => useDiagnostics(props), { initialProps: { language: 'c', code: 'one', delay: 1 } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    rerender({ language: 'c', code: 'two', delay: 1 });
    await waitFor(() => expect(result.current.diagnostics[0]?.message).toBe('second'));
    resolveFirst(jsonResponse({ supported: true, diagnostics: [{ line: 1, column: 1, severity: 'error', message: 'first' }] }));
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.diagnostics[0].message).toBe('second');
  });
});

describe('useAiSettings', () => {
  const wrap = (user) => {
    function Wrapper({ children }) {
      return <AuthProvider initialUser={user}>{children}</AuthProvider>;
    }
    return Wrapper;
  };

  it('is empty for anonymous users', () => {
    const { result } = renderHook(() => useAiSettings(), { wrapper: wrap(null) });
    expect(result.current).toEqual({ settings: null, inlineCompletion: null });
  });

  it('loads settings and exposes a completion handler only when inline completions are on', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (url.endsWith('/ai/settings') ? jsonResponse({ configured: true, enabled: true, inlineCompletions: true }) : jsonResponse({ completion: 'return 1' }))));
    const { result } = renderHook(() => useAiSettings(), { wrapper: wrap({ id: 1, username: 'g' }) });
    await waitFor(() => expect(result.current.settings?.configured).toBe(true));
    expect(typeof result.current.inlineCompletion).toBe('function');
    await expect(result.current.inlineCompletion({ prefix: 'x' })).resolves.toBe('return 1');

    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ configured: true, enabled: true, inlineCompletions: false })));
    const { result: off } = renderHook(() => useAiSettings(), { wrapper: wrap({ id: 2, username: 'h' }) });
    await waitFor(() => expect(off.current.settings).not.toBeNull());
    expect(off.current.inlineCompletion).toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('down'); }));
    const { result: failed } = renderHook(() => useAiSettings(), { wrapper: wrap({ id: 3, username: 'i' }) });
    await new Promise((r) => setTimeout(r, 10));
    expect(failed.current.settings).toBeNull();
  });
});
