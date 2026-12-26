import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor, within, act } from '@testing-library/react';
import { renderWithProviders, mockFetch, SAMPLE_USER, SAMPLE_WORKSPACE, SAMPLE_FILES, SAMPLE_LANGUAGES } from '../test/utils.jsx';
import { Workspace } from './Workspace.jsx';
import { __test as monacoReact } from '@monaco-editor/react';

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
const editor = () => screen.getByTestId('monaco-editor');
const runButton = () => screen.getByRole('button', { name: /^Run/ });

describe('Workspace IDE', () => {
  beforeEach(() => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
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
