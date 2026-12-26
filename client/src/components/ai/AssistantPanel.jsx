import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../hooks/useToast.jsx';
import { Markdown } from './Markdown.jsx';
import { XIcon, SparkIcon, TrashIcon, SettingsIcon } from '../Icons.jsx';
import './ai.css';

export const QUICK_ACTIONS = [
  { id: 'explain', label: 'Explain', prompt: 'Explain what this code does, step by step, and point out anything surprising.' },
  { id: 'bugs', label: 'Find bugs', prompt: 'Review this code for bugs, edge cases and potential runtime errors. List each issue with the line it affects and how to fix it.' },
  { id: 'fix', label: 'Fix errors', prompt: 'The code has errors (see the diagnostics / last run output). Explain the root cause briefly and give the corrected complete file.', needsErrors: true },
  { id: 'optimize', label: 'Optimize', prompt: 'Suggest how to make this code faster, simpler or more idiomatic, and show the improved version.' },
  { id: 'comment', label: 'Add comments', prompt: 'Add clear, concise comments and docstrings to this code. Return the complete commented file.' },
  { id: 'tests', label: 'Write tests', prompt: 'Write unit tests for this code using the most common testing tool for this language. Return them as a complete file.' },
];

/**
 * Chat side panel. `getContext()` returns the editor state to send along with
 * every message; `onInsert` / `onReplace` apply code blocks to the editor.
 */
export function AssistantPanel({ open, onClose, getContext, onInsert, onReplace }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [settings, setSettings] = useState(null);
  const [settingsError, setSettingsError] = useState('');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open || !user) return undefined;
    const controller = new AbortController();
    api
      .aiSettings({ signal: controller.signal })
      .then(setSettings)
      .catch((err) => err.name !== 'AbortError' && setSettingsError(err.message));
    return () => controller.abort();
  }, [open, user]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, busy]);

  const send = useCallback(
    async (text) => {
      const content = String(text ?? '').trim();
      if (!content || busy) return;
      const history = [...messages.filter((m) => !m.error), { role: 'user', content }];
      setMessages((m) => [...m, { role: 'user', content }]);
      setInput('');
      setBusy(true);
      try {
        const result = await api.aiChat({ messages: history.map(({ role, content: c }) => ({ role, content: c })), context: getContext?.() ?? {} });
        setMessages((m) => [...m, { role: 'assistant', content: result.message.content, model: result.model, usage: result.usage }]);
      } catch (err) {
        setMessages((m) => [...m, { role: 'assistant', content: err.message, error: true }]);
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, messages, getContext],
  );

  const copy = (code) =>
    navigator.clipboard
      ?.writeText(code)
      .then(() => toast('Copied', { tone: 'success' }))
      .catch(() => toast('Copy failed', { tone: 'error' }));

  if (!open) return null;

  const context = getContext?.() ?? {};
  const hasErrors = (context.diagnostics?.some((d) => d.severity === 'error') ?? false) || Boolean(context.output?.stderr) || (context.output?.exitCode != null && context.output.exitCode !== 0);

  let body;
  if (!user) {
    body = (
      <div className="ai-empty">
        <SparkIcon width={28} height={28} />
        <p>
          <Link to="/login">Sign in</Link> to use the AI assistant. You bring your own API key (OpenAI, Anthropic, Gemini, Groq, Ollama…).
        </p>
      </div>
    );
  } else if (settingsError) {
    body = (
      <div className="ai-empty">
        <p className="field-error">{settingsError}</p>
      </div>
    );
  } else if (!settings) {
    body = (
      <div className="ai-empty">
        <span className="spinner" />
      </div>
    );
  } else if (!settings.configured || !settings.enabled) {
    body = (
      <div className="ai-empty">
        <SparkIcon width={28} height={28} />
        <p>
          {settings.enabled ? 'Add a provider and API key to start chatting.' : 'The assistant is disabled in your settings.'}
        </p>
        <Link to="/settings?tab=ai" className="btn btn-primary btn-sm">
          <SettingsIcon width={14} height={14} /> Open AI settings
        </Link>
      </div>
    );
  } else {
    body = (
      <>
        <div className="ai-quick" aria-label="Quick actions">
          {QUICK_ACTIONS.filter((a) => !a.needsErrors || hasErrors).map((action) => (
            <button key={action.id} type="button" className="ai-chip" disabled={busy} onClick={() => send(action.prompt)}>
              {action.label}
            </button>
          ))}
        </div>
        <div className="ai-messages" ref={listRef} aria-live="polite">
          {messages.length === 0 && (
            <p className="ai-hint muted">
              Ask anything about the current file — it is sent as context automatically, along with diagnostics and the last run output.
              Model: <code className="mono">{settings.model}</code>
            </p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`ai-msg ai-msg-${m.role}${m.error ? ' ai-msg-error' : ''}`} data-testid={`ai-msg-${m.role}`}>
              {m.role === 'user' ? (
                <p>{m.content}</p>
              ) : m.error ? (
                <p role="alert">{m.content}</p>
              ) : (
                <Markdown text={m.content} onInsert={onInsert} onReplace={onReplace} onCopy={copy} />
              )}
            </div>
          ))}
          {busy && (
            <div className="ai-msg ai-msg-assistant ai-typing" data-testid="ai-typing">
              <span /> <span /> <span />
            </div>
          )}
        </div>
        <form
          className="ai-input"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <textarea
            ref={inputRef}
            className="textarea"
            aria-label="Message the assistant"
            placeholder="Ask the assistant… (Enter to send, Shift+Enter for a new line)"
            value={input}
            rows={2}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !input.trim()}>
            Send
          </button>
        </form>
      </>
    );
  }

  return (
    <aside className="ai-panel card" aria-label="AI assistant" data-testid="ai-panel">
      <div className="ai-head">
        <span className="ai-title">
          <SparkIcon width={16} height={16} /> AI assistant
        </span>
        <span className="ai-head-actions">
          {messages.length > 0 && (
            <button type="button" className="btn btn-icon" title="Clear conversation" aria-label="Clear conversation" onClick={() => setMessages([])}>
              <TrashIcon width={15} height={15} />
            </button>
          )}
          {user && (
            <Link to="/settings?tab=ai" className="btn btn-icon" title="AI settings" aria-label="AI settings">
              <SettingsIcon width={15} height={15} />
            </Link>
          )}
          <button type="button" className="btn btn-icon" title="Close" aria-label="Close assistant" onClick={onClose}>
            <XIcon width={15} height={15} />
          </button>
        </span>
      </div>
      {body}
    </aside>
  );
}
