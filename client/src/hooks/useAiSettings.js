import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';

/** The signed-in user's AI settings (null while loading / when anonymous). */
export function useAiSettings() {
  const { user } = useAuth();
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    if (!user) {
      setSettings(null);
      return undefined;
    }
    const controller = new AbortController();
    api
      .aiSettings({ signal: controller.signal })
      .then(setSettings)
      .catch(() => setSettings(null));
    return () => controller.abort();
  }, [user]);

  /** Handler for Monaco ghost-text, or null when inline completions are off. */
  const inlineCompletion = useMemo(
    () =>
      settings?.configured && settings.enabled && settings.inlineCompletions
        ? (payload, opts) => api.aiComplete(payload, opts).then((r) => r.completion)
        : null,
    [settings],
  );

  return { settings, inlineCompletion };
}
