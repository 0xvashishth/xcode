/**
 * AI ghost-text completions. One provider is registered for every language;
 * it forwards to whatever handler the active page installs (or does nothing),
 * so pages can switch it on/off without re-registering with Monaco.
 */

const state = { handler: null, registered: false, delayMs: 500, pending: null };

export function setInlineCompletionHandler(handler) {
  state.handler = typeof handler === 'function' ? handler : null;
}

/** Wait `delayMs`; resolve false if Monaco cancels the request meanwhile. */
function debounce(token) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(true), state.delayMs);
    token?.onCancellationRequested?.(() => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

/** Extract the text before / after the caret. */
export function splitAtPosition(model, position) {
  const lastLine = model.getLineCount();
  const prefix = model.getValueInRange({ startLineNumber: 1, startColumn: 1, endLineNumber: position.lineNumber, endColumn: position.column });
  const suffix = model.getValueInRange({ startLineNumber: position.lineNumber, startColumn: position.column, endLineNumber: lastLine, endColumn: model.getLineMaxColumn(lastLine) });
  return { prefix, suffix };
}

export async function provideInlineCompletions(monaco, model, position, token) {
  const handler = state.handler;
  if (!handler) return { items: [] };
  const { prefix, suffix } = splitAtPosition(model, position);
  if (!prefix.trim()) return { items: [] };
  if (!(await debounce(token))) return { items: [] };
  if (token?.isCancellationRequested) return { items: [] };

  state.pending?.abort();
  const controller = new AbortController();
  state.pending = controller;
  token?.onCancellationRequested?.(() => controller.abort());
  let text = '';
  try {
    text = await handler({ language: model.getLanguageId(), prefix, suffix }, { signal: controller.signal });
  } catch {
    text = '';
  } finally {
    if (state.pending === controller) state.pending = null;
  }
  if (!text || token?.isCancellationRequested || controller.signal.aborted) return { items: [] };
  return {
    items: [
      {
        insertText: text,
        range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column),
      },
    ],
  };
}

export function registerInlineCompletions(monaco, { delayMs } = {}) {
  if (delayMs) state.delayMs = delayMs;
  if (state.registered) return;
  state.registered = true;
  monaco.languages.registerInlineCompletionsProvider(
    { pattern: '**' },
    {
      provideInlineCompletions: (model, position, _context, token) => provideInlineCompletions(monaco, model, position, token),
      freeInlineCompletions() {},
    },
  );
}

/** Test hook. */
export function resetInlineCompletions() {
  state.handler = null;
  state.registered = false;
  state.delayMs = 500;
  state.pending = null;
}
