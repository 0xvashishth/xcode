import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

/**
 * Debounced server-side syntax checking.
 * Returns `{ diagnostics, status }` where status is
 * 'idle' | 'checking' | 'ok' | 'unsupported' | 'error'.
 */
export function useDiagnostics({ language, code, enabled = true, delay = 700, lint = api.lint }) {
  const [state, setState] = useState({ diagnostics: [], status: 'idle' });
  const requestId = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setState({ diagnostics: [], status: 'idle' });
      return undefined;
    }
    if (!code || !code.trim()) {
      setState({ diagnostics: [], status: 'ok' });
      return undefined;
    }
    const id = (requestId.current += 1);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState((s) => ({ ...s, status: 'checking' }));
      lint({ language, code }, { signal: controller.signal })
        .then((result) => {
          if (id !== requestId.current) return;
          setState({ diagnostics: result.diagnostics ?? [], status: result.supported ? 'ok' : 'unsupported' });
        })
        .catch((error) => {
          if (error?.name === 'AbortError' || id !== requestId.current) return;
          setState({ diagnostics: [], status: 'error' });
        });
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [language, code, enabled, delay, lint]);

  return state;
}
