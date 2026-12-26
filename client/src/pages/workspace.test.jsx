import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor, within, act } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { renderWithProviders, mockFetch, SAMPLE_USER, SAMPLE_WORKSPACE, SAMPLE_FILES, SAMPLE_LANGUAGES } from '../test/utils.jsx';
import { Workspace } from './Workspace.jsx';
import { __test as monacoReact } from '@monaco-editor/react';
import { __providers } from 'y-websocket';
import { __bindings } from 'y-monaco';

/** In-memory fake of the workspace API so interactions round-trip realistically. */
function fakeWorkspaceApi(overrides = {}) {
  const state = {
    workspace: JSON.parse(JSON.stringify(SAMPLE_WORKSPACE)),
    files: { ...SAMPLE_FILES },
    calls: [],
  };
  const rebuild = () => {
    const paths = Object.keys(state.files);
    const folders = new Set();
    for (const p of paths) {
      const parts = p.split('/');
      for (let i = 1; i < parts.length; i += 1) folders.add(parts.slice(0, i).join('/'));
    }
    for (const f of state.workspace.files.filter((x) => x.kind === 'folder')) folders.add(f.path);
    state.workspace.files = [
      ...[...folders].map((p) => ({ path: p, kind: 'folder', size: 0 })),
      ...paths.map((p) => ({ path: p, kind: 'file', size: state.files[p].length })),
    ].sort((a, b) => a.path.localeCompare(b.path));
    const root = [];
    const byPath = new Map();
    for (const f of state.workspace.files) {
      const node = { path: f.path, name: f.path.split('/').pop(), kind: f.kind, size: f.size, ...(f.kind === 'folder' ? { children: [] } : {}) };
      byPath.set(f.path, node);
      const parent = f.path.includes('/') ? byPath.get(f.path.slice(0, f.path.lastIndexOf('/'))) : null;
      (parent ? parent.children : root).push(node);
    }
    state.workspace.tree = root;
    state.workspace.fileCount = paths.length;
  };
  const routes = {
    '/languages': { languages: SAMPLE_LANGUAGES },
    '/workspaces/7': () => state.workspace,
    'PATCH /workspaces/7': (init) => {
      state.workspace.entry = JSON.parse(init.body).entry;
      return state.workspace;
    },
    'PUT /workspaces/7/files': (init) => {
      const { path, content } = JSON.parse(init.body);
      state.files[path] = content;
      rebuild();
      state.calls.push(['save', path, content]);
      return { path, kind: 'file', size: content.length, content };
    },
    'POST /workspaces/7/folders': (init) => {
      const { path } = JSON.parse(init.body);
      state.workspace.files.push({ path, kind: 'folder', size: 0 });
      rebuild();
      return { path, kind: 'folder', size: 0 };
    },
    'POST /workspaces/7/files/move': (init) => {
      const { from, to } = JSON.parse(init.body);
      for (const p of Object.keys(state.files)) {
        if (p === from || p.startsWith(`${from}/`)) {
          state.files[p === from ? to : `${to}${p.slice(from.length)}`] = state.files[p];
          delete state.files[p];
        }
      }
      state.workspace.files = state.workspace.files.map((f) => (f.kind === 'folder' && (f.path === from || f.path.startsWith(`${from}/`)) ? { ...f, path: f.path === from ? to : `${to}${f.path.slice(from.length)}` } : f));
      rebuild();
      return { path: to };
    },
    'POST /workspaces/7/run': (init) => {
      const body = JSON.parse(init.body);
      state.calls.push(['run', body.entry, body.stdin]);
      return { language: 'python', entry: body.entry, phase: 'run', ok: true, stdout: `ran ${body.entry} with ${body.stdin}`, stderr: '', exitCode: 0, durationMs: 5 };
    },
    'POST /workspaces/7/lint': (init) => {
      const body = JSON.parse(init.body);
      return { supported: true, diagnostics: body.content?.includes('oops') ? [{ line: 1, column: 1, severity: 'error', message: 'lint oops', source: 'fake' }] : [] };
    },
    ...overrides,
  };
  const fetchMock = mockFetch(
    new Proxy(routes, {
      get(target, key) {
        if (key in target) return target[key];
        if (typeof key === 'string' && key.startsWith('/workspaces/7/files?path=')) {
          const path = decodeURIComponent(key.slice('/workspaces/7/files?path='.length));
          if (!(path in state.files)) return { __status: 404, error: `File "${path}" not found` };
          return { path, kind: 'file', size: state.files[path].length, content: state.files[path] };
        }
        if (typeof key === 'string' && key.startsWith('DELETE /workspaces/7/files?path=')) {
          const path = decodeURIComponent(key.slice('DELETE /workspaces/7/files?path='.length));
          for (const p of Object.keys(state.files)) if (p === path || p.startsWith(`${path}/`)) delete state.files[p];
          state.workspace.files = state.workspace.files.filter((f) => !(f.path === path || f.path.startsWith(`${path}/`)));
          rebuild();
          return { removed: [path] };
        }
        return undefined;
      },
    }),
  );
  return { state, fetchMock };
}

const render = () => renderWithProviders(<Workspace />, { route: '/workspaces/7', path: '/workspaces/:id', user: SAMPLE_USER });
const fetchMock = () => globalThis.fetch;
const editor = () => screen.getByTestId('monaco-editor');
const runButton = () => screen.getByRole('button', { name: /^Run/ });

describe('Workspace IDE', () => {
  beforeEach(() => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    __providers.length = 0;
    __bindings.length = 0;
  });

  it('loads the workspace, opens the entry file and shows the tree', async () => {
    fakeWorkspaceApi();
    render();
    expect(screen.getByText(/Loading workspace/)).toBeInTheDocument();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    expect(screen.getByRole('tab', { name: /main\.py/ })).toHaveAttribute('aria-selected', 'true');
    expect(editor()).toHaveAttribute('data-language', 'python');
    expect(editor()).toHaveAttribute('data-path', 'ws/7/main.py');
    const tree = screen.getByLabelText('Files');
    expect(within(tree).getByText('utils')).toBeInTheDocument();
    expect(within(tree).getByText('helpers.py')).toBeInTheDocument(); // top-level folders start expanded
    expect(runButton()).toHaveTextContent('Run main.py');
  });

  it('opens files in tabs, switches, closes and remembers dirty state', async () => {
    fakeWorkspaceApi();
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    fireEvent.click(within(screen.getByLabelText('Files')).getByText('helpers.py'));
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['utils/helpers.py']));
    expect(editor()).toHaveAttribute('data-path', 'ws/7/utils/helpers.py');
    fireEvent.click(within(screen.getByLabelText('Files')).getByText('notes.txt'));
    await waitFor(() => expect(editor()).toHaveAttribute('data-language', 'plaintext'));
    expect(runButton()).toHaveTextContent('Run main.py'); // non-runnable file falls back to the entry
    expect(screen.getByText('Plain text')).toBeInTheDocument();

    fireEvent.change(editor(), { target: { value: 'changed' } });
    expect(screen.getByRole('tab', { name: /notes\.txt/ }).querySelector('.tree-dirty')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Save all \(1\)/ })).toBeEnabled();

    fireEvent.click(within(screen.getByRole('tablist', { name: 'Open files' })).getByText('main.py'));
    expect(editor().value).toBe(SAMPLE_FILES['main.py']);

    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByLabelText('Close notes.txt'));
    expect(screen.getByRole('tab', { name: /notes\.txt/ })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Close notes.txt'));
    expect(screen.queryByRole('tab', { name: /notes\.txt/ })).toBeNull();
    fireEvent.mouseDown(screen.getByRole('tab', { name: /helpers\.py/ }), { button: 1 });
    expect(screen.queryByRole('tab', { name: /helpers\.py/ })).toBeNull();
    fireEvent.click(screen.getByLabelText('Close main.py'));
    expect(screen.getByText(/Open a file from the explorer/)).toBeInTheDocument();
    expect(screen.getByText(/Select a file in the explorer/)).toBeInTheDocument();
  });

  it('edits, saves with Ctrl+S and save-all, then runs the project (saving first)', async () => {
    const { state } = fakeWorkspaceApi();
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    fireEvent.change(editor(), { target: { value: 'print("new")' } });
    fireEvent.keyDown(editor(), { key: 's', ctrlKey: true });
    await waitFor(() => expect(state.files['main.py']).toBe('print("new")'));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.getByLabelText('Save file')).toBeDisabled();

    fireEvent.change(editor(), { target: { value: 'print("again")' } });
    fireEvent.change(screen.getByLabelText('Standard input'), { target: { value: 'in' } });
    fireEvent.click(runButton());
    expect(await screen.findByText('ran main.py with in')).toBeInTheDocument();
    expect(state.calls.find((c) => c[0] === 'save' && c[2] === 'print("again")')).toBeTruthy();
    expect(state.calls.findIndex((c) => c[0] === 'run')).toBeGreaterThan(state.calls.findIndex((c) => c[2] === 'print("again")'));

    fireEvent.change(editor(), { target: { value: 'print("all")' } });
    fireEvent.click(screen.getByRole('button', { name: /Save all/ }));
    expect(await screen.findByText('All files saved')).toBeInTheDocument();
    fireEvent.keyDown(editor(), { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(state.calls.filter((c) => c[0] === 'run')).toHaveLength(2));
  });

  it('shows import guardrail violations and run errors', async () => {
    let fail = 'guard';
    fakeWorkspaceApi({
      'POST /workspaces/7/run': () =>
        fail === 'guard'
          ? { __status: 422, error: 'Imports must stay inside your workspace', details: { violations: [{ file: 'main.py', line: 3, specifier: '../../secret', reason: 'escapes the workspace' }] } }
          : { __status: 503, error: 'runtime missing' },
    });
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    fireEvent.click(runButton());
    expect(await screen.findByText(/Run blocked by the import guardrail/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('main.py:3 "../../secret" – escapes the workspace');
    expect(screen.getByText('1 violation')).toBeInTheDocument();
    fail = 'other';
    fireEvent.click(runButton());
    expect(await screen.findByText('runtime missing')).toBeInTheDocument();
    expect(screen.queryByText(/guardrail/)).toBeNull();
  });

  it('creates files and folders, renames and deletes through the tree', async () => {
    const { state } = fakeWorkspaceApi();
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));

    fireEvent.click(screen.getByLabelText('New file'));
    const input = screen.getByLabelText('filename.py');
    fireEvent.change(input, { target: { value: 'extra.py' } });
    fireEvent.submit(input.closest('form'));
    await waitFor(() => expect(state.files['extra.py']).toBe(''));
    await waitFor(() => expect(screen.getByRole('tab', { name: /extra\.py/ })).toHaveAttribute('aria-selected', 'true'));

    fireEvent.click(screen.getByLabelText('New folder in utils'));
    const folderInput = screen.getByLabelText('folder name');
    fireEvent.change(folderInput, { target: { value: 'deep' } });
    fireEvent.submit(folderInput.closest('form'));
    await waitFor(() => expect(within(screen.getByLabelText('Files')).getByText('deep')).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText('New file in utils'));
    const cancel = screen.getByLabelText('filename.py');
    fireEvent.keyDown(cancel, { key: 'Escape' });
    expect(screen.queryByLabelText('filename.py')).toBeNull();
    fireEvent.click(screen.getByLabelText('New file'));
    fireEvent.submit(screen.getByLabelText('filename.py').closest('form')); // empty name cancels
    expect(screen.queryByLabelText('filename.py')).toBeNull();

    fireEvent.click(screen.getByLabelText('Rename helpers.py'));
    const rename = screen.getByLabelText('New name');
    fireEvent.change(rename, { target: { value: 'math.py' } });
    fireEvent.submit(rename.closest('form'));
    await waitFor(() => expect(state.files['utils/math.py']).toBeDefined());
    expect(within(screen.getByLabelText('Files')).getByText('math.py')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Rename utils'));
    const renameFolder = screen.getByLabelText('New name');
    fireEvent.change(renameFolder, { target: { value: 'lib' } });
    fireEvent.submit(renameFolder.closest('form'));
    await waitFor(() => expect(state.files['lib/math.py']).toBeDefined());

    fireEvent.click(screen.getByLabelText('Rename main.py'));
    fireEvent.submit(screen.getByLabelText('New name').closest('form')); // same name: no-op
    expect(state.files['main.py']).toBeDefined();

    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByLabelText('Delete main.py'));
    expect(state.files['main.py']).toBeDefined();
    fireEvent.click(screen.getByLabelText('Delete main.py'));
    await waitFor(() => expect(state.files['main.py']).toBeUndefined());
    expect(screen.queryByRole('tab', { name: /main\.py/ })).toBeNull();
    fireEvent.click(screen.getByLabelText('Delete lib'));
    await waitFor(() => expect(state.files['lib/math.py']).toBeUndefined());
  });

  it('collapses folders, sets the entry file and surfaces API errors', async () => {
    const { state } = fakeWorkspaceApi({
      'POST /workspaces/7/folders': { __status: 409, error: '"utils" already exists' },
    });
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    const tree = screen.getByLabelText('Files');
    fireEvent.click(within(tree).getByText('utils'));
    expect(within(tree).queryByText('helpers.py')).toBeNull();
    fireEvent.click(within(tree).getByText('utils'));
    expect(within(tree).getByText('helpers.py')).toBeInTheDocument();

    fireEvent.click(within(tree).getByText('helpers.py'));
    await waitFor(() => expect(editor()).toHaveAttribute('data-path', 'ws/7/utils/helpers.py'));
    expect(runButton()).toHaveTextContent('Run helpers.py');
    fireEvent.click(screen.getByRole('button', { name: 'Set as entry' }));
    await waitFor(() => expect(state.workspace.entry).toBe('utils/helpers.py'));
    expect(await screen.findByText('Entry file set to utils/helpers.py')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('New folder'));
    const folderInput = screen.getByLabelText('folder name');
    fireEvent.change(folderInput, { target: { value: 'utils' } });
    fireEvent.submit(folderInput.closest('form'));
    expect(await screen.findByText('"utils" already exists')).toBeInTheDocument();
  });

  it('reports lint diagnostics for the active file through the workspace endpoint', async () => {
    const { fetchMock } = fakeWorkspaceApi();
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    fireEvent.change(editor(), { target: { value: 'oops' } });
    await waitFor(() => expect(screen.getByRole('tab', { name: /Problems 1/ })).toBeInTheDocument(), { timeout: 3000 });
    const lintCall = fetchMock.mock.calls.find((c) => c[0] === '/api/workspaces/7/lint');
    expect(JSON.parse(lintCall[1].body)).toEqual({ path: 'main.py', content: 'oops' });
    fireEvent.click(screen.getByRole('tab', { name: /Problems/ }));
    fireEvent.click(screen.getByText('lint oops'));
    expect(monacoReact.lastEditor.revealLineInCenter).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByTitle('Show problems'));
    fireEvent.click(screen.getByRole('tab', { name: 'Output' }));
  });

  it('handles offline runtimes, settings, fullscreen and toolbar editor actions', async () => {
    fakeWorkspaceApi({ '/languages': { languages: SAMPLE_LANGUAGES.map((l) => (l.id === 'python' ? { ...l, available: false } : l)) } });
    const requestFullscreen = vi.fn();
    Element.prototype.requestFullscreen = requestFullscreen;
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Python runtime is not installed/);
    expect(runButton()).toBeDisabled();
    expect(screen.getByText('runtime offline')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Editor settings'));
    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'dracula' } });
    expect(editor()).toHaveAttribute('data-theme', 'dracula');
    fireEvent.click(screen.getByText('Reset to defaults'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByLabelText('Theme')).toBeNull();
    fireEvent.click(screen.getByLabelText('Editor settings'));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByLabelText('Theme')).toBeNull();

    fireEvent.click(screen.getByLabelText('Format document'));
    fireEvent.click(screen.getByLabelText('Find and replace'));
    expect(monacoReact.lastEditor.getAction).toHaveBeenCalledWith('editor.action.formatDocument');
    fireEvent.click(screen.getByLabelText('Toggle fullscreen'));
    expect(requestFullscreen).toHaveBeenCalled();
    Object.defineProperty(document, 'fullscreenElement', { value: document.body, configurable: true });
    document.exitFullscreen = vi.fn();
    fireEvent.click(screen.getByLabelText('Toggle fullscreen'));
    expect(document.exitFullscreen).toHaveBeenCalled();
    Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
  });

  it('opens the AI assistant with workspace context and inserts replies', async () => {
    const { fetchMock } = fakeWorkspaceApi({
      '/ai/settings': { configured: true, enabled: true, inlineCompletions: true, model: 'm' },
      'POST /ai/chat': { message: { role: 'assistant', content: '```python\nprint("ai")\n```' } },
      'POST /ai/complete': { completion: 'ghost' },
    });
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    fireEvent.click(screen.getByRole('button', { name: /AI/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Explain' }));
    expect(await screen.findByTestId('md-code')).toBeInTheDocument();
    const body = JSON.parse(fetchMock.mock.calls.find((c) => c[0] === '/api/ai/chat')[1].body);
    expect(body.context).toMatchObject({ language: 'python', path: 'main.py', otherFiles: ['utils/__init__.py', 'utils/helpers.py', 'notes.txt'] });
    fireEvent.click(screen.getByText('Replace file'));
    expect(editor().value).toBe('print("ai")');
    fireEvent.click(screen.getByText('Insert'));
    expect(monacoReact.lastEditor.executeEdits).toHaveBeenCalled();
    const { provideInlineCompletions, resetInlineCompletions } = await import('../lib/monaco/inlineCompletions.js');
    const result = await provideInlineCompletions(monacoReact.lastMonaco, monacoReact.lastEditor.getModel(), { lineNumber: 2, column: 5 }, { isCancellationRequested: false, onCancellationRequested: () => {} });
    expect(result.items[0].insertText).toBe('ghost');
    resetInlineCompletions();
    fireEvent.click(screen.getByLabelText('Close assistant'));
    expect(screen.queryByTestId('ai-panel')).toBeNull();
  });

  it('shows not-found and load errors, and refuses to run without an entry', async () => {
    mockFetch({ '/workspaces/7': { __status: 404, error: 'Workspace not found' }, '/languages': { languages: [] } });
    const { unmount } = render();
    expect(await screen.findByRole('heading', { name: 'Workspace not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to workspaces/ })).toHaveAttribute('href', '/workspaces');
    unmount();

    fakeWorkspaceApi({ '/workspaces/7': () => ({ ...SAMPLE_WORKSPACE, entry: '', files: [], tree: [] }) });
    render();
    expect(await screen.findByText(/No files yet/)).toBeInTheDocument();
    expect(runButton()).toBeDisabled();
    expect(runButton()).toHaveTextContent('Run');
  });

  it('warns before unloading with unsaved changes and reports failed file reads', async () => {
    fakeWorkspaceApi({ '/workspaces/7/files?path=notes.txt': { __status: 500, error: 'disk error' } });
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    fireEvent.click(within(screen.getByLabelText('Files')).getByText('notes.txt'));
    expect(await screen.findByText('disk error')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('tab', { name: /notes\.txt/ })).toBeNull());
    expect(screen.getByRole('tab', { name: /main\.py/ })).toHaveAttribute('aria-selected', 'true'); // falls back to the previous file

    fireEvent.change(editor(), { target: { value: 'dirty' } });
    const event = new Event('beforeunload', { cancelable: true });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
  });
});

describe('Workspace IDE – real-time collaboration', () => {
  beforeEach(() => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    __providers.length = 0;
    __bindings.length = 0;
  });

  const provider = () => __providers.at(-1);

  it('opens a live session for the active file, binds Monaco and auto-saves', async () => {
    const { state } = fakeWorkspaceApi();
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    await waitFor(() => expect(__providers).toHaveLength(1));
    expect(provider().room).toBe('7/main.py');
    expect(provider().options.params).toEqual({ workspace: '7', path: 'main.py' });
    expect(provider().awareness.getLocalState().user).toMatchObject({ name: 'grace', role: 'owner' });
    expect(screen.getByTestId('presence')).toHaveTextContent('Connecting…');

    act(() => provider().__connect({ text: SAMPLE_FILES['main.py'] }));
    expect(screen.getByTestId('presence')).toHaveTextContent('Live');
    expect(screen.getByTestId('status-collab')).toHaveTextContent('Live · 1 editing');
    await waitFor(() => expect(__bindings).toHaveLength(1));
    expect(__bindings[0].model).toBe(monacoReact.lastEditor.getModel());

    act(() => provider().__peerJoin(42, { id: 2, name: 'bob', color: '#123', role: 'editor' }));
    expect(screen.getByTitle('bob · editor')).toBeInTheDocument();
    expect(screen.getByTestId('status-collab')).toHaveTextContent('Live · 2 editing');

    // edits while live are not "unsaved": the server persists the shared document
    fireEvent.change(editor(), { target: { value: 'print("live edit")' } });
    expect(screen.getByRole('button', { name: /Save all/ })).toBeDisabled();
    expect(screen.getByLabelText('Save file')).toBeDisabled();
    expect(screen.queryByRole('tab', { name: /main\.py/ }).querySelector('.tree-dirty')).toBeNull();

    // runs send the live buffer as an override so the DB's debounce does not matter
    fireEvent.click(runButton());
    await waitFor(() => expect(state.calls.find((c) => c[0] === 'run')).toBeTruthy());
    const runCall = JSON.parse(fetchMock().mock.calls.find((c) => c[0] === '/api/workspaces/7/run')[1].body);
    expect(runCall.overrides['main.py']).toBe('print("live edit")');
    expect(state.calls.filter((c) => c[0] === 'save')).toHaveLength(0);

    // switching files tears down the session and opens a new one
    fireEvent.click(within(screen.getByLabelText('Files')).getByText('helpers.py'));
    await waitFor(() => expect(__providers).toHaveLength(2));
    expect(__providers[0].destroyed).toBe(true);
    expect(provider().room).toBe('7/utils%2Fhelpers.py');
  });

  it('toasts read-only notices and handles fatal session events', async () => {
    fakeWorkspaceApi();
    render();
    await waitFor(() => expect(__providers).toHaveLength(1));
    act(() => provider().__connect({ text: 'x' }));
    const enc = (await import('lib0/encoding'));
    const dec = (await import('lib0/decoding'));
    const e = enc.createEncoder();
    enc.writeVarString(e, JSON.stringify({ type: 'readonly', message: 'You have view-only access to this file; your change was not applied.' }));
    act(() => provider().messageHandlers[9](null, dec.createDecoder(enc.toUint8Array(e))));
    expect(await screen.findByText(/view-only access to this file/)).toBeInTheDocument();

    // file deleted elsewhere: tab closes, tree refreshes
    act(() => provider().__close(4404));
    expect(await screen.findByText('This file was deleted.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('tab', { name: /main\.py/ })).toBeNull());
    expect(screen.getByTestId('presence')).toHaveTextContent('Solo');
  });

  it('navigates away when access is revoked and signs out on expired sessions', async () => {
    fakeWorkspaceApi();
    const { unmount } = renderWithProviders(
      <Routes>
        <Route path="/workspaces/:id" element={<Workspace />} />
        <Route path="/workspaces" element={<div>workspace list</div>} />
      </Routes>,
      { route: '/workspaces/7', user: SAMPLE_USER },
    );
    await waitFor(() => expect(__providers).toHaveLength(1));
    act(() => provider().__close(4403));
    expect(await screen.findByText('workspace list')).toBeInTheDocument();
    unmount();

    fakeWorkspaceApi();
    renderWithProviders(
      <Routes>
        <Route path="/workspaces/:id" element={<Workspace />} />
      </Routes>,
      { route: '/workspaces/7', user: SAMPLE_USER },
    );
    await waitFor(() => expect(__providers).toHaveLength(2));
    act(() => provider().__close(4401));
    expect(await screen.findByText('Your session has expired. Please sign in again.')).toBeInTheDocument();
  });

  it('renders view-only mode for viewers', async () => {
    fakeWorkspaceApi({ '/workspaces/7': () => ({ ...SAMPLE_WORKSPACE, role: 'viewer', shared: true, owner: { id: 9, username: 'alice' } }) });
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    expect(editor()).toHaveAttribute('data-readonly', 'true');
    expect(screen.getByText('viewer')).toBeInTheDocument();
    expect(screen.getByText('view only')).toBeInTheDocument();
    expect(screen.queryByLabelText('Save file')).toBeNull();
    expect(screen.queryByLabelText('New file')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Set as entry' })).toBeNull();
    expect(screen.getByRole('button', { name: /Leave/ })).toBeInTheDocument();
    fireEvent.change(editor(), { target: { value: 'HACK' } });
    expect(editor().value).toBe(SAMPLE_FILES['main.py']); // state never changes for viewers
    fireEvent.click(within(screen.getByLabelText('Files')).getByText('notes.txt'));
    await waitFor(() => expect(editor()).toHaveAttribute('data-path', 'ws/7/notes.txt'));
    fireEvent.click(screen.getByLabelText('Close notes.txt'));
    fireEvent.click(screen.getByLabelText('Close main.py'));
    expect(screen.getByText(/You have view-only access/)).toBeInTheDocument();
    // viewers can still run
    fireEvent.click(runButton());
    expect(await screen.findByText(/ran main.py/)).toBeInTheDocument();
  });

  it('lets members leave and owners open the share dialog', async () => {
    fakeWorkspaceApi({
      '/workspaces/7': () => ({ ...SAMPLE_WORKSPACE, role: 'editor', shared: true, owner: { id: 9, username: 'alice' } }),
      'POST /workspaces/7/leave': { left: 7 },
    });
    const { unmount } = renderWithProviders(
      <Routes>
        <Route path="/workspaces/:id" element={<Workspace />} />
        <Route path="/workspaces" element={<div>workspace list</div>} />
      </Routes>,
      { route: '/workspaces/7', user: SAMPLE_USER },
    );
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    expect(screen.getByText('editor')).toBeInTheDocument();
    expect(screen.getByLabelText('Save file')).toBeInTheDocument(); // editors can save
    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: /Leave/ }));
    expect(screen.queryByText('workspace list')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Leave/ }));
    expect(await screen.findByText('workspace list')).toBeInTheDocument();
    unmount();

    fakeWorkspaceApi({ '/workspaces/7/shares': { owner: { id: 1, username: 'grace' }, members: [], links: [] } });
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(await screen.findByRole('dialog', { name: /Share/ })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Close'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('reports a failed leave', async () => {
    fakeWorkspaceApi({
      '/workspaces/7': () => ({ ...SAMPLE_WORKSPACE, role: 'viewer', shared: true, owner: { id: 9, username: 'alice' } }),
      'POST /workspaces/7/leave': { __status: 500, error: 'cannot leave now' },
    });
    render();
    await waitFor(() => expect(editor().value).toBe(SAMPLE_FILES['main.py']));
    fireEvent.click(screen.getByRole('button', { name: /Leave/ }));
    expect(await screen.findByText('cannot leave now')).toBeInTheDocument();
  });
});
