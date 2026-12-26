import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { LANGUAGES, DEFAULT_LANGUAGE, getLanguage, hasNativeDiagnostics } from '../lib/languages.js';
import { useLocalStorage } from '../hooks/useLocalStorage.js';
import { useDiagnostics } from '../hooks/useDiagnostics.js';
import { useToast } from '../hooks/useToast.jsx';
import { useAiSettings } from '../hooks/useAiSettings.js';
import { AssistantPanel } from '../components/ai/AssistantPanel.jsx';
import { CodeEditor } from '../components/playground/CodeEditor.jsx';
import { OutputPanel } from '../components/playground/OutputPanel.jsx';
import { ProblemsPanel } from '../components/playground/ProblemsPanel.jsx';
import { StatusBar } from '../components/playground/StatusBar.jsx';
import { EditorSettings, ShortcutsPopover, DEFAULT_SETTINGS } from '../components/playground/EditorSettings.jsx';
import {
  PlayIcon, ShareIcon, ExpandIcon, TrashIcon, WandIcon, SearchIcon, CopyIcon, DownloadIcon, SettingsIcon, KeyboardIcon, CommandIcon, SparkIcon,
} from '../components/Icons.jsx';
import '../components/playground/Playground.css';

export function Playground() {
  const { snippetId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const containerRef = useRef(null);
  const editorRef = useRef(null);

  const [languageId, setLanguageId] = useLocalStorage('xcode:language', DEFAULT_LANGUAGE);
  const [settings, setSettings] = useLocalStorage('xcode:editor', DEFAULT_SETTINGS);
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
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [problems, setProblems] = useState([]);
  const [tab, setTab] = useState('output');
  const [popover, setPopover] = useState(null); // 'settings' | 'shortcuts' | null
  const [assistantOpen, setAssistantOpen] = useLocalStorage('xcode:assistant', false);
  const { inlineCompletion } = useAiSettings();

  const runtimeFor = (id) => runtimes.find((r) => r.id === id);
  const currentRuntime = runtimeFor(languageId);
  const unavailable = currentRuntime ? !currentRuntime.available : false;
  const lintEnabled = settings.lint && !hasNativeDiagnostics(languageId) && (currentRuntime?.lint ?? true) && !unavailable;
  const { diagnostics, status: lintStatus } = useDiagnostics({ language: languageId, code, enabled: lintEnabled });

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

  // Close popovers on Escape / outside click
  useEffect(() => {
    if (!popover) return undefined;
    const onKey = (e) => e.key === 'Escape' && setPopover(null);
    const onClick = (e) => !e.target.closest('.popover-anchor') && setPopover(null);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [popover]);

  const changeLanguage = (nextId) => {
    if (nextId === languageId) return;
    setDrafts((d) => ({ ...d, [languageId]: code }));
    setLanguageId(nextId);
    setCode(drafts[nextId] ?? getLanguage(nextId).sample);
    setResult(null);
    setError(null);
    setShareUrl('');
    setProblems([]);
  };

  const updateCode = (value) => {
    setCode(value);
    setDrafts((d) => ({ ...d, [languageId]: value }));
  };

  const run = useCallback(async () => {
    if (running || !code.trim()) return;
    setRunning(true);
    setError(null);
    setTab('output');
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

  const share = useCallback(async () => {
    if (sharing || !code.trim()) return;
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
  }, [sharing, code, languageId, stdin, snippetTitle, navigate, toast]);

  const copyCode = () =>
    navigator.clipboard
      ?.writeText(code)
      .then(() => toast('Code copied', { tone: 'success' }))
      .catch(() => toast('Copy failed', { tone: 'error' }));

  const download = () => {
    const filename = currentRuntime?.filename ?? `main.${language.id}`;
    const blob = new Blob([code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = snippetTitle.trim() || filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast(`Downloaded ${a.download}`, { tone: 'success' });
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

  const available = LANGUAGES.filter((l) => runtimeFor(l.id)?.available !== false);
  const offline = LANGUAGES.filter((l) => runtimeFor(l.id)?.available === false);
  const filename = currentRuntime?.filename ?? `main.${language.id}`;
  const errorCount = problems.filter((p) => p.severity === 'error').length;

  const assistantContext = () => ({
    language: languageId,
    path: filename,
    code,
    selection: editorRef.current?.getSelection?.() ?? '',
    diagnostics: problems,
    stdin,
    output: result ? { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode, phase: result.phase } : error ? { stderr: error } : null,
  });
  const insertFromAssistant = (text) => {
    if (!editorRef.current?.insertText?.(text)) updateCode(`${code}\n${text}`);
  };
  const completionHandler = inlineCompletion ? (payload, opts) => inlineCompletion({ ...payload, path: filename }, opts) : null;

  return (
    <div className="playground-page container">
      <div className="playground" ref={containerRef} data-testid="playground">
        <div className="toolbar card">
          <div className="toolbar-group">
            <label htmlFor="language-select" className="sr-only">
              Language
            </label>
            <select
              id="language-select"
              className="select select-lang"
              value={languageId}
              onChange={(e) => changeLanguage(e.target.value)}
              style={{ '--lang-color': language.color }}
            >
              <optgroup label="Available">
                {available.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </optgroup>
              {offline.length > 0 && (
                <optgroup label="Not installed on this server">
                  {offline.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label} (offline)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <span className="toolbar-spacer" />

          <div className="toolbar-actions">
            <button type="button" className="btn btn-icon" onClick={() => editorRef.current?.format()} title="Format document (Shift+Alt+F)" aria-label="Format document">
              <WandIcon width={17} height={17} />
            </button>
            <button type="button" className="btn btn-icon" onClick={() => editorRef.current?.find()} title="Find / replace (Ctrl+F)" aria-label="Find and replace">
              <SearchIcon width={17} height={17} />
            </button>
            <button type="button" className="btn btn-icon" onClick={() => editorRef.current?.commandPalette()} title="Command palette (F1)" aria-label="Command palette">
              <CommandIcon width={17} height={17} />
            </button>
            <button type="button" className="btn btn-icon" onClick={copyCode} title="Copy code" aria-label="Copy code">
              <CopyIcon width={17} height={17} />
            </button>
            <button type="button" className="btn btn-icon" onClick={download} title="Download file" aria-label="Download file">
              <DownloadIcon width={17} height={17} />
            </button>
            <button type="button" className="btn btn-icon" onClick={reset} title="Reset to sample" aria-label="Reset code">
              <TrashIcon width={17} height={17} />
            </button>
            <button type="button" className="btn btn-icon" onClick={toggleFullscreen} title="Toggle fullscreen" aria-label="Toggle fullscreen">
              <ExpandIcon width={17} height={17} />
            </button>
            <span className="popover-anchor">
              <button
                type="button"
                className={`btn btn-icon${popover === 'shortcuts' ? ' active' : ''}`}
                onClick={() => setPopover((p) => (p === 'shortcuts' ? null : 'shortcuts'))}
                title="Keyboard shortcuts"
                aria-label="Keyboard shortcuts"
                aria-expanded={popover === 'shortcuts'}
              >
                <KeyboardIcon width={17} height={17} />
              </button>
              {popover === 'shortcuts' && <ShortcutsPopover />}
            </span>
            <span className="popover-anchor">
              <button
                type="button"
                className={`btn btn-icon${popover === 'settings' ? ' active' : ''}`}
                onClick={() => setPopover((p) => (p === 'settings' ? null : 'settings'))}
                title="Editor settings"
                aria-label="Editor settings"
                aria-expanded={popover === 'settings'}
              >
                <SettingsIcon width={17} height={17} />
              </button>
              {popover === 'settings' && (
                <EditorSettings settings={settings} onChange={setSettings} onReset={() => setSettings(DEFAULT_SETTINGS)} />
              )}
            </span>
          </div>

          <span className="toolbar-divider" />
          <button
            type="button"
            className={`btn btn-sm${assistantOpen ? ' btn-primary' : ''}`}
            onClick={() => setAssistantOpen((v) => !v)}
            aria-pressed={assistantOpen}
            title="Toggle the AI assistant"
          >
            <SparkIcon width={15} height={15} /> AI
          </button>
          <button type="button" className="btn btn-sm" onClick={share} disabled={sharing || !code.trim()} title="Save & share (Ctrl+S)">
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
          <div className="notice card notice-info" role="status">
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
          <div className="notice card notice-warn" role="alert">
            The {language.label} runtime is not installed on this server, so code cannot be executed here. Editing,
            highlighting and sharing still work.
          </div>
        )}

        <div className={assistantOpen ? 'with-assistant' : undefined}>
        <div className="workspace">
          <div className="editor-pane card">
            <div className="pane-head">
              <span className="file-tab">
                <span className="file-dot" style={{ background: language.color }} />
                <input
                  className="mono file-name"
                  aria-label="Snippet title"
                  placeholder={filename}
                  value={snippetTitle}
                  onChange={(e) => setSnippetTitle(e.target.value)}
                />
              </span>
              <span className="pane-head-right">
                {errorCount > 0 && (
                  <button type="button" className="badge badge-red" onClick={() => setTab('problems')}>
                    {errorCount} {errorCount === 1 ? 'error' : 'errors'}
                  </button>
                )}
                <span className="badge">{language.label}</span>
              </span>
            </div>
            <div className="editor-host">
              <CodeEditor
                ref={editorRef}
                value={code}
                onChange={updateCode}
                language={language.monaco}
                path={`${language.id}/${filename}`}
                theme={settings.theme}
                fontSize={settings.fontSize}
                minimap={settings.minimap}
                wordWrap={settings.wordWrap}
                diagnostics={diagnostics}
                onRun={run}
                onSave={share}
                onCursorChange={setCursor}
                onProblemsChange={setProblems}
                inlineCompletion={completionHandler}
              />
            </div>
            <StatusBar
              cursor={cursor}
              language={language}
              problems={problems}
              lintStatus={hasNativeDiagnostics(languageId) ? 'ok' : lintEnabled ? lintStatus : 'unsupported'}
              runtime={currentRuntime}
              onProblemsClick={() => setTab('problems')}
            />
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
            <div className="card results-pane">
              <div className="tabs" role="tablist" aria-label="Results">
                <button type="button" role="tab" aria-selected={tab === 'output'} className={`tab${tab === 'output' ? ' active' : ''}`} onClick={() => setTab('output')}>
                  Output
                </button>
                <button type="button" role="tab" aria-selected={tab === 'problems'} className={`tab${tab === 'problems' ? ' active' : ''}`} onClick={() => setTab('problems')}>
                  Problems {problems.length > 0 && <span className="tab-count">{problems.length}</span>}
                </button>
              </div>
              {tab === 'output' ? (
                <OutputPanel result={result} error={error} running={running} />
              ) : (
                <ProblemsPanel
                  problems={problems}
                  status={hasNativeDiagnostics(languageId) ? 'ok' : lintEnabled ? lintStatus : 'unsupported'}
                  onSelect={(p) => editorRef.current?.gotoLine(p.line, p.column)}
                />
              )}
            </div>
          </div>
        </div>
        <AssistantPanel open={assistantOpen} onClose={() => setAssistantOpen(false)} getContext={assistantContext} onInsert={insertFromAssistant} onReplace={updateCode} />
        </div>
      </div>
    </div>
  );
}
