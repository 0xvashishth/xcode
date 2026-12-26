import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeMonaco, createFakeEditor } from '../../test/stubs/monaco.js';
import { provideInlineCompletions, registerInlineCompletions, resetInlineCompletions, setInlineCompletionHandler, splitAtPosition } from './inlineCompletions.js';

function token() {
  const listeners = [];
  return {
    isCancellationRequested: false,
    onCancellationRequested: (cb) => listeners.push(cb),
    cancel() {
      this.isCancellationRequested = true;
      listeners.forEach((cb) => cb());
    },
  };
}

describe('inline completions', () => {
  beforeEach(() => resetInlineCompletions());

  it('splits the model at the caret', () => {
    const model = createFakeEditor().getModel();
    expect(splitAtPosition(model, { lineNumber: 2, column: 5 })).toEqual({ prefix: 'def add(a, b):\n    ', suffix: 'return a + b\n' });
  });

  it('registers a single provider and returns ghost text from the handler', async () => {
    const monaco = createFakeMonaco();
    registerInlineCompletions(monaco, { delayMs: 1 });
    registerInlineCompletions(monaco);
    expect(monaco.languages.registerInlineCompletionsProvider).toHaveBeenCalledTimes(1);
    const model = createFakeEditor().getModel();
    const position = { lineNumber: 2, column: 5 };

    // no handler -> nothing
    expect(await monaco.__inlineProvider.provideInlineCompletions(model, position, {}, token())).toEqual({ items: [] });

    const handler = vi.fn(async ({ language, prefix, suffix }) => `${language}:${prefix.length}:${suffix.length}`);
    setInlineCompletionHandler(handler);
    const result = await monaco.__inlineProvider.provideInlineCompletions(model, position, {}, token());
    expect(result.items[0].insertText).toBe('python:19:13');
    expect(result.items[0].range).toMatchObject({ startLineNumber: 2, startColumn: 5, endLineNumber: 2, endColumn: 5 });
    expect(handler.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    monaco.__inlineProvider.freeInlineCompletions();
  });

  it('skips empty prefixes, cancelled requests and handler failures', async () => {
    const monaco = createFakeMonaco();
    const model = createFakeEditor().getModel();
    setInlineCompletionHandler(async () => 'x');
    expect(await provideInlineCompletions(monaco, model, { lineNumber: 1, column: 1 }, token())).toEqual({ items: [] });

    resetInlineCompletions();
    registerInlineCompletions(monaco, { delayMs: 50 });
    setInlineCompletionHandler(async () => 'late');
    const t = token();
    const pending = provideInlineCompletions(monaco, model, { lineNumber: 2, column: 5 }, t);
    t.cancel();
    expect(await pending).toEqual({ items: [] });

    resetInlineCompletions();
    registerInlineCompletions(monaco, { delayMs: 1 });
    setInlineCompletionHandler(async () => { throw new Error('network'); });
    expect(await provideInlineCompletions(monaco, model, { lineNumber: 2, column: 5 }, token())).toEqual({ items: [] });
    setInlineCompletionHandler(async () => '');
    expect(await provideInlineCompletions(monaco, model, { lineNumber: 2, column: 5 }, token())).toEqual({ items: [] });
    setInlineCompletionHandler('not a function');
    expect(await provideInlineCompletions(monaco, model, { lineNumber: 2, column: 5 }, undefined)).toEqual({ items: [] });
  });

  it('aborts the previous in-flight request when a new one starts', async () => {
    const monaco = createFakeMonaco();
    const model = createFakeEditor().getModel();
    registerInlineCompletions(monaco, { delayMs: 1 });
    const signals = [];
    setInlineCompletionHandler((payload, { signal }) => new Promise((resolve) => {
      signals.push(signal);
      signal.addEventListener('abort', () => resolve('aborted'));
      setTimeout(() => resolve('done'), 30);
    }));
    const first = provideInlineCompletions(monaco, model, { lineNumber: 2, column: 5 }, token());
    await new Promise((r) => setTimeout(r, 5));
    const second = provideInlineCompletions(monaco, model, { lineNumber: 2, column: 5 }, token());
    expect(await first).toEqual({ items: [] });
    expect((await second).items[0].insertText).toBe('done');
    expect(signals[0].aborted).toBe(true);
    // cancellation after the handler resolved is also respected
    const t = token();
    setInlineCompletionHandler(async () => { t.cancel(); return 'x'; });
    expect(await provideInlineCompletions(monaco, model, { lineNumber: 2, column: 5 }, t)).toEqual({ items: [] });
  });
});
