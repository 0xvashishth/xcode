import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { isRunnable, languageForPath, monacoLanguageForPath } from '../lib/languages.js';
import { useLocalStorage } from '../hooks/useLocalStorage.js';
import { useDiagnostics } from '../hooks/useDiagnostics.js';
import { useToast } from '../hooks/useToast.jsx';
import { useAiSettings } from '../hooks/useAiSettings.js';
import { useCollab } from '../hooks/useCollab.js';
import { useAuth } from '../lib/auth.jsx';
import { AssistantPanel } from '../components/ai/AssistantPanel.jsx';
import { ShareDialog } from '../components/ide/ShareDialog.jsx';
import { Presence } from '../components/ide/Presence.jsx';
import { CodeEditor } from '../components/playground/CodeEditor.jsx';
import { OutputPanel } from '../components/playground/OutputPanel.jsx';
import { ProblemsPanel } from '../components/playground/ProblemsPanel.jsx';
import { StatusBar } from '../components/playground/StatusBar.jsx';
import { EditorSettings, DEFAULT_SETTINGS } from '../components/playground/EditorSettings.jsx';
import { FileTree } from '../components/ide/FileTree.jsx';
import { EditorTabs } from '../components/ide/EditorTabs.jsx';
import { Loader, ErrorState } from '../components/Loader.jsx';
import { ArrowLeftIcon, PlayIcon, SaveIcon, SettingsIcon, WandIcon, SearchIcon, ExpandIcon, FolderIcon, SparkIcon, UsersIcon, LogOutIcon } from '../components/Icons.jsx';
import '../components/playground/Playground.css';
import '../components/ide/ide.css';

const dirnameOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const joinPath = (dir, name) => (dir ? `${dir}/${name}` : name);
const isWithin = (parent, child) => child === parent || child.startsWith(`${parent}/`);
const rebase = (from, to, p) => (p === from ? to : `${to}${p.slice(from.length)}`);

export function Workspace() {
  const { id } = useParams();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const editorRef = useRef(null);
  const containerRef = useRef(null);

  const [ws, setWs] = useState(null);
  const [error, setError] = useState(null);
  const [buffers, setBuffers] = useState({}); // path -> { content, saved }
  const [tabs, setTabs] = useState([]);
  const [activePath, setActivePath] = useState(null);
  const activeRef = useRef(null);
  activeRef.current = activePath;
  const [expanded, setExpanded] = useState(new Set());
  const [editing, setEditing] = useState(null);
  const [stdin, setStdin] = useState('');
  const [result, setResult] = useState(null);
  const [runError, setRunError] = useState(null);
  const [violations, setViolations] = useState(null);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('output');
  const [problems, setProblems] = useState([]);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [runtimes, setRuntimes] = useState([]);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useLocalStorage('xcode:editor', DEFAULT_SETTINGS);
  const [assistantOpen, setAssistantOpen] = useLocalStorage('xcode:assistant', false);
  const { inlineCompletion } = useAiSettings();
  const [editorInstance, setEditorInstance] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);

  const activeBuffer = activePath ? buffers[activePath] : null;
  const activeLanguage = activePath ? languageForPath(activePath) : null;
  const role = ws?.role ?? 'viewer';
  const readOnly = role === 'viewer';
  const dirty = useMemo(() => new Set(Object.keys(buffers).filter((p) => buffers[p].content !== buffers[p].saved)), [buffers]);

  // ── real-time collaboration for the active file ───────────
  const collab = useCollab({ workspaceId: ws?.id, path: activeBuffer ? activePath : null, editor: editorInstance, user, role });
  const live = collab.live;
  const liveRef = useRef(false);
  liveRef.current = live;
  const runtime = activeLanguage ? runtimes.find((r) => r.id === activeLanguage.id) : null;
  const entryPath = activePath && isRunnable(activePath) ? activePath : ws?.entry || null;

  const lintWorkspaceFile = useCallback(
    (payload, opts) => api.lintWorkspace(id, { path: activePath, content: payload.code }, opts),
    [id, activePath],
  );
  const lintEnabled = Boolean(settings.lint && activeLanguage && !['javascript', 'typescript'].includes(activeLanguage.id) && runtime?.available !== false);
  const { diagnostics, status: lintStatus } = useDiagnostics({
    language: activeLanguage?.id,
    code: activeBuffer?.content ?? '',
    enabled: lintEnabled,
    lint: lintWorkspaceFile,
  });

  // ── loading ────────────────────────────────────────────────
  const refresh = useCallback(async () => {
    const data = await api.workspace(id);
    setWs(data);
    return data;
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setWs(null);
    setError(null);
    setBuffers({});
    setTabs([]);
    setActivePath(null);
    api
      .workspace(id)
      .then((data) => {
        if (cancelled) return;
        setWs(data);
        setExpanded(new Set(data.files.filter((f) => f.kind === 'folder' && !f.path.includes('/')).map((f) => f.path)));
        if (data.entry) openFile(data.entry);
      })
      .catch((err) => !cancelled && setError(err));
    api.languages().then((list) => !cancelled && setRuntimes(list)).catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (dirty.size === 0) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    if (!showSettings) return undefined;
    const onClick = (e) => !e.target.closest('.popover-anchor') && setShowSettings(false);
    const onKey = (e) => e.key === 'Escape' && setShowSettings(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [showSettings]);

  // ── files ──────────────────────────────────────────────────
  const openFile = useCallback(
    async (path) => {
      const previous = activeRef.current;
      setTabs((t) => (t.includes(path) ? t : [...t, path]));
      setActivePath(path);
      if (buffers[path]) return;
      try {
        const file = await api.readFile(id, path);
        setBuffers((b) => (b[path] ? b : { ...b, [path]: { content: file.content, saved: file.content } }));
      } catch (err) {
        toast(err.message, { tone: 'error' });
        setTabs((t) => t.filter((p) => p !== path));
        setActivePath((p) => (p === path ? previous : p));
      }
    },
    [id, buffers, toast],
  );

  const closeTab = (path) => {
    if (dirty.has(path) && !window.confirm(`"${path.split('/').pop()}" has unsaved changes. Close anyway?`)) return;
    setTabs((t) => {
      const next = t.filter((p) => p !== path);
      if (activePath === path) setActivePath(next[next.length - 1] ?? null);
      return next;
    });
    setBuffers((b) => {
      const { [path]: _removed, ...rest } = b;
      return rest;
    });
  };

  const updateContent = (value) => {
    if (!activePath || readOnly) return;
    // While collaborating, the server persists the shared document – nothing is "unsaved".
    setBuffers((b) => ({ ...b, [activePath]: { ...b[activePath], content: value, saved: liveRef.current ? value : b[activePath].saved } }));
  };

  // When a session goes live, the shared document is the source of truth: mark the buffer clean.
  useEffect(() => {
    if (!live || !activePath) return;
    setBuffers((b) => (b[activePath] ? { ...b, [activePath]: { ...b[activePath], saved: b[activePath].content } } : b));
  }, [live, activePath]);

  // Server notices (e.g. a viewer trying to type) and fatal session events.
  useEffect(() => {
    if (collab.notice?.type === 'readonly') toast(collab.notice.message, { tone: 'error' });
  }, [collab.notice, toast]);
  useEffect(() => {
    if (!collab.fatal) return;
    const { code, message } = collab.fatal;
    toast(message, { tone: 'error' });
    if (code === 4404 || code === 4005) {
      const gone = activePath;
      setTabs((t) => t.filter((p) => p !== gone));
      setActivePath((p) => (p === gone ? null : p));
      refresh().catch(() => {});
    } else if (code === 4403) {
      navigate('/workspaces', { replace: true });
    } else if (code === 4401) {
      setUser(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collab.fatal]);

  const saveFile = useCallback(
    async (path) => {
      const buffer = buffers[path];
      if (!buffer) return;
      setSaving(true);
      try {
        await api.saveFile(id, { path, content: buffer.content });
        setBuffers((b) => ({ ...b, [path]: { ...b[path], saved: buffer.content } }));
        refresh().catch(() => {});
      } catch (err) {
        toast(err.message, { tone: 'error' });
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [id, buffers, refresh, toast],
  );

  const saveAll = useCallback(async () => {
    for (const path of dirty) await saveFile(path);
  }, [dirty, saveFile]);

  const saveActive = useCallback(() => {
    if (activePath && dirty.has(activePath)) saveFile(activePath).then(() => toast('Saved', { tone: 'success' })).catch(() => {});
  }, [activePath, dirty, saveFile, toast]);

  const treeActions = {
    open: openFile,
    toggle: (path) =>
      setExpanded((s) => {
        const next = new Set(s);
        if (next.has(path)) next.delete(path);
        else next.add(path);
        return next;
      }),
    startCreate: (mode, parent) => {
      setEditing({ mode, parent });
      if (parent) setExpanded((s) => new Set([...s, parent]));
    },
    startRename: (path) => setEditing({ mode: 'rename', path }),
    cancelEdit: () => setEditing(null),
    create: async (mode, parent, name) => {
      const path = joinPath(parent, name.replace(/^\/+|\/+$/g, ''));
      setEditing(null);
      try {
        if (mode === 'file') {
          await api.saveFile(id, { path, content: '' });
          setBuffers((b) => ({ ...b, [path]: { content: '', saved: '' } }));
          await refresh();
          openFile(path);
        } else {
          await api.createFolder(id, path);
          await refresh();
          setExpanded((s) => new Set([...s, path]));
        }
      } catch (err) {
        toast(err.message, { tone: 'error' });
      }
    },
    rename: async (node, name) => {
      const to = joinPath(dirnameOf(node.path), name);
      setEditing(null);
      if (to === node.path) return;
      try {
        await api.movePath(id, { from: node.path, to });
        setBuffers((b) => Object.fromEntries(Object.entries(b).map(([p, v]) => [isWithin(node.path, p) ? rebase(node.path, to, p) : p, v])));
        setTabs((t) => t.map((p) => (isWithin(node.path, p) ? rebase(node.path, to, p) : p)));
        setActivePath((p) => (p && isWithin(node.path, p) ? rebase(node.path, to, p) : p));
        setExpanded((s) => new Set([...s].map((p) => (isWithin(node.path, p) ? rebase(node.path, to, p) : p))));
        await refresh();
      } catch (err) {
        toast(err.message, { tone: 'error' });
      }
    },
    remove: async (node) => {
      const label = node.kind === 'folder' ? `folder "${node.path}" and everything inside it` : `"${node.path}"`;
      if (!window.confirm(`Delete ${label}?`)) return;
      try {
        await api.deletePath(id, node.path);
        setTabs((t) => t.filter((p) => !isWithin(node.path, p)));
        setBuffers((b) => Object.fromEntries(Object.entries(b).filter(([p]) => !isWithin(node.path, p))));
        setActivePath((p) => (p && isWithin(node.path, p) ? null : p));
        await refresh();
      } catch (err) {
        toast(err.message, { tone: 'error' });
      }
    },
  };

  // ── run ────────────────────────────────────────────────────
  const run = useCallback(async () => {
    if (running) return;
    if (!entryPath) {
      toast('Open a runnable file (or set an entry file) to run the project', { tone: 'error' });
      return;
    }
    setRunning(true);
    setRunError(null);
    setViolations(null);
    setTab('output');
    try {
      if (!readOnly) await saveAll();
      const overrides = Object.fromEntries(Object.entries(buffers).map(([p, b]) => [p, b.content]));
      const data = await api.runWorkspace(id, { entry: entryPath, stdin, overrides });
      setResult(data);
    } catch (err) {
      setResult(null);
      setRunError(err.message);
      if (err.details?.violations) setViolations(err.details.violations);
    } finally {
      setRunning(false);
    }
  }, [running, entryPath, id, stdin, saveAll, toast, readOnly, buffers]);

  const setAsEntry = async () => {
    try {
      await api.updateWorkspace(id, { entry: activePath });
      await refresh();
      toast(`Entry file set to ${activePath}`, { tone: 'success' });
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  const leaveWorkspace = async () => {
    if (!window.confirm(`Leave "${ws.name}"? You will need a new invite to get back in.`)) return;
    try {
      await api.leaveWorkspace(id);
      navigate('/workspaces', { replace: true });
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.();
  };

  // ── render ─────────────────────────────────────────────────
  if (error) {
    return (
      <div className="page container">
        <ErrorState title={error.status === 404 ? 'Workspace not found' : 'Something went wrong'} message={error.message} />
        <p style={{ textAlign: 'center' }}>
          <Link to="/workspaces" className="btn btn-sm">
            <ArrowLeftIcon width={16} height={16} /> Back to workspaces
          </Link>
        </p>
      </div>
    );
  }
  if (!ws) {
    return (
      <div className="page container">
        <Loader label="Loading workspace…" />
      </div>
    );
  }

  const problemsStatus = activeLanguage && ['javascript', 'typescript'].includes(activeLanguage.id) ? 'ok' : lintEnabled ? lintStatus : 'unsupported';

  const assistantContext = () => ({
    language: activeLanguage?.id,
    path: activePath,
    code: activeBuffer?.content ?? '',
    selection: editorRef.current?.getSelection?.() ?? '',
    diagnostics: problems,
    stdin,
    output: result ? { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode, phase: result.phase } : runError ? { stderr: runError } : null,
    otherFiles: ws.files.filter((f) => f.kind === 'file' && f.path !== activePath).map((f) => f.path),
  });
  const insertFromAssistant = (text) => {
    if (!activePath) return;
    if (!editorRef.current?.insertText?.(text)) updateContent(`${activeBuffer?.content ?? ''}\n${text}`);
  };
  const completionHandler = inlineCompletion && activePath ? (payload, opts) => inlineCompletion({ ...payload, path: activePath }, opts) : null;

  return (
    <div className="playground-page container">
      <div className="playground" ref={containerRef} data-testid="workspace-ide">
        <div className="toolbar card">
          <Link to="/workspaces" className="btn btn-icon" title="All workspaces" aria-label="All workspaces">
            <ArrowLeftIcon width={17} height={17} />
          </Link>
          <span className="ide-toolbar-title">
            <FolderIcon width={16} height={16} /> {ws.name}
            {ws.shared && (
              <span className={`badge role-badge ${role === 'editor' ? 'badge-accent' : ''}`} title={`Shared by ${ws.owner?.username}`}>
                {role}
              </span>
            )}
            <span className="muted">
              · entry: <code className="mono">{ws.entry || 'none'}</code>
            </span>
          </span>
          {!readOnly && activePath && isRunnable(activePath) && activePath !== ws.entry && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={setAsEntry}>
              Set as entry
            </button>
          )}
          <Presence status={collab.status} peers={collab.peers} user={user} />
          <span className="toolbar-spacer" />
          <div className="toolbar-actions">
            {role === 'owner' ? (
              <button type="button" className="btn btn-sm" onClick={() => setShareOpen(true)}>
                <UsersIcon width={15} height={15} /> Share
              </button>
            ) : (
              <button type="button" className="btn btn-sm btn-ghost" onClick={leaveWorkspace} title="Leave this shared workspace">
                <LogOutIcon width={15} height={15} /> Leave
              </button>
            )}
            {!readOnly && (
              <>
                <button type="button" className="btn btn-icon" onClick={saveActive} disabled={!activePath || !dirty.has(activePath) || saving} title={live ? 'Auto-saved while collaborating' : 'Save (Ctrl+S)'} aria-label="Save file">
                  <SaveIcon width={17} height={17} />
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => saveAll().then(() => toast('All files saved', { tone: 'success' })).catch(() => {})} disabled={dirty.size === 0 || saving}>
                  Save all{dirty.size > 0 ? ` (${dirty.size})` : ''}
                </button>
              </>
            )}
            <button type="button" className="btn btn-icon" onClick={() => editorRef.current?.format()} title="Format document" aria-label="Format document" disabled={!activePath}>
              <WandIcon width={17} height={17} />
            </button>
            <button type="button" className="btn btn-icon" onClick={() => editorRef.current?.find()} title="Find / replace" aria-label="Find and replace" disabled={!activePath}>
              <SearchIcon width={17} height={17} />
            </button>
            <button type="button" className="btn btn-icon" onClick={toggleFullscreen} title="Toggle fullscreen" aria-label="Toggle fullscreen">
              <ExpandIcon width={17} height={17} />
            </button>
            <span className="popover-anchor">
              <button type="button" className={`btn btn-icon${showSettings ? ' active' : ''}`} onClick={() => setShowSettings((v) => !v)} title="Editor settings" aria-label="Editor settings" aria-expanded={showSettings}>
                <SettingsIcon width={17} height={17} />
              </button>
              {showSettings && <EditorSettings settings={settings} onChange={setSettings} onReset={() => setSettings(DEFAULT_SETTINGS)} />}
            </span>
          </div>
          <span className="toolbar-divider" />
          <button type="button" className={`btn btn-sm${assistantOpen ? ' btn-primary' : ''}`} onClick={() => setAssistantOpen((v) => !v)} aria-pressed={assistantOpen} title="Toggle the AI assistant">
            <SparkIcon width={15} height={15} /> AI
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={run} disabled={running || !entryPath || runtime?.available === false} title={entryPath ? `Run ${entryPath} (Ctrl+Enter)` : 'Open a runnable file first'}>
            <PlayIcon width={14} height={14} /> {running ? 'Running…' : `Run ${entryPath ? entryPath.split('/').pop() : ''}`}
          </button>
        </div>

        {runtime?.available === false && (
          <div className="notice card notice-warn" role="alert">
            The {activeLanguage.label} runtime is not installed on this server, so this file cannot be executed here.
          </div>
        )}

        <div className={assistantOpen ? 'with-assistant' : undefined}>
        <div className="ide">
          <aside className="ide-sidebar card">
            <FileTree tree={ws.tree} name={ws.name} state={{ expanded, activePath, dirty, editing, readOnly }} actions={treeActions} />
          </aside>

          <div className="ide-main">
            <div className="ide-editor card">
              <EditorTabs tabs={tabs} activePath={activePath} dirty={dirty} onSelect={setActivePath} onClose={closeTab} />
              {activePath && activeBuffer ? (
                <>
                  <div className="editor-host">
                    <CodeEditor
                      ref={editorRef}
                      value={activeBuffer.content}
                      onChange={updateContent}
                      language={monacoLanguageForPath(activePath)}
                      path={`ws/${id}/${activePath}`}
                      theme={settings.theme}
                      fontSize={settings.fontSize}
                      minimap={settings.minimap}
                      wordWrap={settings.wordWrap}
                      diagnostics={diagnostics}
                      onRun={run}
                      onSave={saveActive}
                      onCursorChange={setCursor}
                      onProblemsChange={setProblems}
                      inlineCompletion={readOnly ? null : completionHandler}
                      readOnly={readOnly}
                      onMount={setEditorInstance}
                    />
                  </div>
                  <StatusBar
                    cursor={cursor}
                    language={activeLanguage ?? { label: 'Plain text' }}
                    problems={problems}
                    lintStatus={problemsStatus}
                    runtime={runtime}
                    onProblemsClick={() => setTab('problems')}
                    collab={{ status: collab.status, peers: collab.peers }}
                  />
                </>
              ) : activePath ? (
                <Loader label="Opening file…" />
              ) : (
                <div className="ide-empty">
                  <p>
                    {readOnly ? 'Select a file in the explorer to read it. You have view-only access.' : <>Select a file in the explorer, or create one with the <strong>+</strong> buttons.</>}
                    <br />
                    Import sibling files with relative paths — e.g. <code className="mono">from utils.helpers import x</code> or{' '}
                    <code className="mono">require(&apos;./lib/math&apos;)</code>.
                  </p>
                </div>
              )}
            </div>

            <div className="ide-bottom">
              <div className="stdin-pane card">
                <div className="pane-head">
                  <span>Standard input (stdin)</span>
                  <span className="muted">{stdin.length} chars</span>
                </div>
                <textarea className="textarea" aria-label="Standard input" placeholder="Input for the program…" value={stdin} onChange={(e) => setStdin(e.target.value)} />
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
                  violations ? (
                    <div className="output-panel">
                      <div className="output-head">
                        <span className="output-title">Run blocked by the import guardrail</span>
                        <span className="badge badge-red">{violations.length} {violations.length === 1 ? 'violation' : 'violations'}</span>
                      </div>
                      <div className="output-body" role="alert">
                        <pre className="guard-box">
                          {violations.map((v) => `${v.file}:${v.line}  "${v.specifier}" – ${v.reason}`).join('\n')}
                        </pre>
                        <p className="output-empty" style={{ marginTop: '0.75rem' }}>
                          Imports must point to files inside this workspace. Use paths relative to the importing file.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <OutputPanel result={result} error={runError} running={running} />
                  )
                ) : (
                  <ProblemsPanel problems={problems} status={problemsStatus} onSelect={(p) => editorRef.current?.gotoLine(p.line, p.column)} />
                )}
              </div>
            </div>
          </div>
        </div>
        <AssistantPanel
          open={assistantOpen}
          onClose={() => setAssistantOpen(false)}
          getContext={assistantContext}
          onInsert={readOnly ? undefined : insertFromAssistant}
          onReplace={readOnly ? undefined : (text) => activePath && updateContent(text)}
        />
        </div>
      </div>
      {role === 'owner' && <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} workspaceId={ws.id} workspaceName={ws.name} />}
    </div>
  );
}
