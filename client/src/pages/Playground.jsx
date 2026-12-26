import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { LANGUAGES, EDITOR_THEMES, FONT_SIZES, DEFAULT_LANGUAGE, getLanguage } from '../lib/languages.js';
import { useLocalStorage } from '../hooks/useLocalStorage.js';
import { useToast } from '../hooks/useToast.jsx';
import { CodeEditor } from '../components/playground/CodeEditor.jsx';
import { OutputPanel } from '../components/playground/OutputPanel.jsx';
import { PlayIcon, ShareIcon, ExpandIcon, TrashIcon } from '../components/Icons.jsx';
import '../components/playground/Playground.css';

export function Playground() {
  const { snippetId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const containerRef = useRef(null);

  const [languageId, setLanguageId] = useLocalStorage('xcode:language', DEFAULT_LANGUAGE);
  const [theme, setTheme] = useLocalStorage('xcode:theme', 'one_dark');
  const [fontSize, setFontSize] = useLocalStorage('xcode:fontSize', 14);
  const [drafts, setDrafts] = useLocalStorage('xcode:drafts', {});

  const language = getLanguage(languageId);
  const [code, setCode] = useState(() => drafts[languageId] ?? language.sample);
  const [stdin, setStdin] = useState('');
  const [runtimes, setRuntimes] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [running, setRunning] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [snippetTitle, setSnippetTitle] = useState('');

  useEffect(() => {
    api.languages().then(setRuntimes).catch(() => setRuntimes([]));
  }, []);

  // Load a shared snippet when visiting /playground/:snippetId
  useEffect(() => {
    if (!snippetId) return;
    api
      .snippet(snippetId)
      .then((snippet) => {
        setLanguageId(snippet.language);
        setCode(snippet.code);
        setStdin(snippet.stdin ?? '');
        setSnippetTitle(snippet.title);
        setShareUrl(`${window.location.origin}/playground/${snippet.id}`);
      })
      .catch((err) => {
        toast(err.message, { tone: 'error' });
        navigate('/playground', { replace: true });
      });
  }, [snippetId, navigate, setLanguageId, toast]);

  const changeLanguage = (nextId) => {
    if (nextId === languageId) return;
    setDrafts((d) => ({ ...d, [languageId]: code }));
    setLanguageId(nextId);
    setCode(drafts[nextId] ?? getLanguage(nextId).sample);
    setResult(null);
    setError(null);
    setShareUrl('');
  };

  const updateCode = (value) => {
    setCode(value);
    setDrafts((d) => ({ ...d, [languageId]: value }));
  };

  const run = useCallback(async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const data = await api.execute({ language: languageId, code, stdin });
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(err.message);
    } finally {
      setRunning(false);
    }
  }, [running, languageId, code, stdin]);

  const share = async () => {
    setSharing(true);
    try {
      const snippet = await api.saveSnippet({ language: languageId, code, stdin, title: snippetTitle });
      const url = `${window.location.origin}/playground/${snippet.id}`;
      setShareUrl(url);
      try {
        await navigator.clipboard.writeText(url);
        toast('Share link copied to clipboard', { tone: 'success' });
      } catch {
        toast('Share link ready', { tone: 'success' });
      }
      navigate(`/playground/${snippet.id}`, { replace: true });
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setSharing(false);
    }
  };

  const reset = () => {
    updateCode(language.sample);
    setStdin('');
    setResult(null);
    setError(null);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.();
  };

  const runtimeFor = (id) => runtimes.find((r) => r.id === id);
  const currentRuntime = runtimeFor(languageId);
  const unavailable = currentRuntime ? !currentRuntime.available : false;

  return (
    <div className="playground-page container">
      <div className="playground" ref={containerRef} data-testid="playground">
        <div className="toolbar card">
          <div className="lang-pills" role="tablist" aria-label="Language">
            {LANGUAGES.map((lang) => {
              const rt = runtimeFor(lang.id);
              return (
                <button
                  key={lang.id}
                  type="button"
                  role="tab"
                  aria-selected={lang.id === languageId}
                  className={`lang-pill${lang.id === languageId ? ' active' : ''}`}
                  style={{ '--lang-color': lang.color }}
                  onClick={() => changeLanguage(lang.id)}
                  title={rt && !rt.available ? `${lang.label} runtime not installed on server` : lang.label}
                >
                  {lang.label}
                  {rt && !rt.available ? ' ⚠' : ''}
                </button>
              );
            })}
          </div>

          <span className="toolbar-spacer" />

          <div className="toolbar-group">
            <label htmlFor="theme-select">Theme</label>
            <select id="theme-select" className="select" value={theme} onChange={(e) => setTheme(e.target.value)}>
              {EDITOR_THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="toolbar-group">
            <label htmlFor="font-select">Font</label>
            <select
              id="font-select"
              className="select"
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              style={{ minWidth: 80 }}
            >
              {FONT_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}px
                </option>
              ))}
            </select>
          </div>

          <button type="button" className="btn btn-icon" onClick={reset} title="Reset to sample" aria-label="Reset code">
            <TrashIcon width={18} height={18} />
          </button>
          <button
            type="button"
            className="btn btn-icon"
            onClick={toggleFullscreen}
            title="Toggle fullscreen"
            aria-label="Toggle fullscreen"
          >
            <ExpandIcon width={18} height={18} />
          </button>
          <button type="button" className="btn btn-sm" onClick={share} disabled={sharing || !code.trim()}>
            <ShareIcon width={16} height={16} /> {sharing ? 'Saving…' : 'Share'}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={run}
            disabled={running || unavailable || !code.trim()}
            title={unavailable ? 'Runtime not available on this server' : 'Run (Ctrl+Enter)'}
          >
            <PlayIcon width={14} height={14} /> {running ? 'Running…' : 'Run'}
          </button>
        </div>

        {shareUrl && (
          <div className="share-box card" role="status">
            <ShareIcon width={16} height={16} />
            <span>Share link:</span>
            <code className="mono">{shareUrl}</code>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(shareUrl)
                  .then(() => toast('Copied!', { tone: 'success' }))
                  .catch(() => toast('Copy failed', { tone: 'error' }))
              }
            >
              Copy
            </button>
          </div>
        )}

        {unavailable && (
          <div className="share-box card" role="alert" style={{ borderColor: 'rgba(245,158,11,0.5)', background: 'rgba(245,158,11,0.08)' }}>
            The {language.label} runtime is not installed on this server, so code cannot be executed. You can still
            edit and share it.
          </div>
        )}

        <div className="workspace">
          <div className="editor-pane card">
            <div className="pane-head">
              <span className="dots">
                <span className="dot red" />
                <span className="dot amber" />
                <span className="dot green" />
              </span>
              <input
                className="mono"
                aria-label="Snippet title"
                placeholder={`main.${language.id === 'javascript' ? 'js' : language.id === 'python' ? 'py' : language.id}`}
                value={snippetTitle}
                onChange={(e) => setSnippetTitle(e.target.value)}
                style={{ background: 'transparent', border: 'none', color: 'inherit', textAlign: 'center', flex: 1, outline: 'none' }}
              />
              <span className="badge" style={{ borderColor: language.color, color: language.color }}>
                {language.label}
              </span>
            </div>
            <div className="editor-host">
              <CodeEditor
                value={code}
                onChange={updateCode}
                mode={language.mode}
                theme={theme}
                fontSize={fontSize}
                onRun={run}
              />
            </div>
          </div>

          <div className="io-pane">
            <div className="stdin-pane card">
              <div className="pane-head">
                <span>Standard input (stdin)</span>
                <span className="muted">{stdin.length} chars</span>
              </div>
              <textarea
                className="textarea"
                aria-label="Standard input"
                placeholder="Anything your program reads from stdin goes here…"
                value={stdin}
                onChange={(e) => setStdin(e.target.value)}
              />
            </div>
            <div className="card output-panel-wrap" style={{ flex: 1, display: 'flex' }}>
              <OutputPanel result={result} error={error} running={running} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
