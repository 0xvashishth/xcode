import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FileTree } from './FileTree.jsx';
import { EditorTabs } from './EditorTabs.jsx';
import { SAMPLE_WORKSPACE } from '../../test/utils.jsx';

const actions = () => ({
  open: vi.fn(),
  toggle: vi.fn(),
  startCreate: vi.fn(),
  create: vi.fn(),
  startRename: vi.fn(),
  rename: vi.fn(),
  remove: vi.fn(),
  cancelEdit: vi.fn(),
});

describe('FileTree', () => {
  it('renders nodes and dispatches actions', () => {
    const a = actions();
    render(<FileTree tree={SAMPLE_WORKSPACE.tree} name="Demo" state={{ expanded: new Set(['utils']), activePath: 'main.py', dirty: new Set(['main.py']), editing: null }} actions={a} />);
    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(screen.getByText('main.py').closest('.tree-row')).toHaveClass('active');
    expect(screen.getByText('main.py').closest('.tree-label').querySelector('.tree-dirty')).toBeTruthy();
    fireEvent.click(screen.getByText('helpers.py'));
    expect(a.open).toHaveBeenCalledWith('utils/helpers.py');
    fireEvent.click(screen.getByText('utils'));
    expect(a.toggle).toHaveBeenCalledWith('utils');
    fireEvent.click(screen.getByLabelText('New file in utils'));
    expect(a.startCreate).toHaveBeenCalledWith('file', 'utils');
    fireEvent.click(screen.getByLabelText('New folder'));
    expect(a.startCreate).toHaveBeenCalledWith('folder', '');
    fireEvent.click(screen.getByLabelText('Rename notes.txt'));
    expect(a.startRename).toHaveBeenCalledWith('notes.txt');
    fireEvent.click(screen.getByLabelText('Delete utils'));
    expect(a.remove).toHaveBeenCalledWith(expect.objectContaining({ path: 'utils', kind: 'folder' }));
  });

  it('hides collapsed children and shows the empty state', () => {
    const a = actions();
    const { rerender } = render(<FileTree tree={SAMPLE_WORKSPACE.tree} name="Demo" state={{ expanded: new Set(), activePath: null, dirty: new Set(), editing: null }} actions={a} />);
    expect(screen.queryByText('helpers.py')).toBeNull();
    rerender(<FileTree tree={[]} name="Empty" state={{ expanded: new Set(), activePath: null, dirty: new Set(), editing: null }} actions={a} />);
    expect(screen.getByText(/No files yet/)).toBeInTheDocument();
  });

  it('supports inline creation and rename with cancel on blur', () => {
    const a = actions();
    const { rerender } = render(<FileTree tree={SAMPLE_WORKSPACE.tree} name="Demo" state={{ expanded: new Set(), activePath: null, dirty: new Set(), editing: { mode: 'folder', parent: 'utils' } }} actions={a} />);
    const input = screen.getByLabelText('folder name');
    fireEvent.change(input, { target: { value: ' sub ' } });
    fireEvent.submit(input.closest('form'));
    expect(a.create).toHaveBeenCalledWith('folder', 'utils', 'sub');
    fireEvent.blur(input);
    expect(a.cancelEdit).toHaveBeenCalled();

    rerender(<FileTree tree={SAMPLE_WORKSPACE.tree} name="Demo" state={{ expanded: new Set(), activePath: null, dirty: new Set(), editing: { mode: 'rename', path: 'main.py' } }} actions={a} />);
    const rename = screen.getByLabelText('New name');
    expect(rename.value).toBe('main.py');
    fireEvent.change(rename, { target: { value: 'app.py' } });
    fireEvent.submit(rename.closest('form'));
    expect(a.rename).toHaveBeenCalledWith(expect.objectContaining({ path: 'main.py' }), 'app.py');

    rerender(<FileTree tree={SAMPLE_WORKSPACE.tree} name="Demo" state={{ expanded: new Set(), activePath: null, dirty: new Set(), editing: { mode: 'file', parent: '' } }} actions={a} />);
    const rootInput = screen.getByLabelText('filename.py');
    fireEvent.change(rootInput, { target: { value: 'x.py' } });
    fireEvent.submit(rootInput.closest('form'));
    expect(a.create).toHaveBeenCalledWith('file', '', 'x.py');
  });
});

describe('EditorTabs', () => {
  it('renders tabs with dirty markers and handles select/close', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(<EditorTabs tabs={['main.py', 'utils/helpers.py', 'README']} activePath="main.py" dirty={new Set(['utils/helpers.py'])} onSelect={onSelect} onClose={onClose} />);
    expect(screen.getByRole('tab', { name: /main\.py/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /helpers\.py/ }).querySelector('.tree-dirty')).toBeTruthy();
    fireEvent.click(screen.getByText('helpers.py'));
    expect(onSelect).toHaveBeenCalledWith('utils/helpers.py');
    fireEvent.click(screen.getByLabelText('Close README'));
    expect(onClose).toHaveBeenCalledWith('README');
    fireEvent.mouseDown(screen.getByRole('tab', { name: /main\.py/ }), { button: 1 });
    expect(onClose).toHaveBeenCalledWith('main.py');
    fireEvent.mouseDown(screen.getByRole('tab', { name: /main\.py/ }), { button: 0 });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('shows a hint when nothing is open', () => {
    render(<EditorTabs tabs={[]} activePath={null} dirty={new Set()} onSelect={() => {}} onClose={() => {}} />);
    expect(screen.getByText(/Open a file from the explorer/)).toBeInTheDocument();
  });
});

describe('FileTree (read-only)', () => {
  it('hides every mutating control for viewers', () => {
    const a = actions();
    render(<FileTree tree={SAMPLE_WORKSPACE.tree} name="Demo" state={{ expanded: new Set(['utils']), activePath: null, dirty: new Set(), editing: null, readOnly: true }} actions={a} />);
    expect(screen.getByText('view only')).toBeInTheDocument();
    expect(screen.queryByLabelText('New file')).toBeNull();
    expect(screen.queryByLabelText('Rename main.py')).toBeNull();
    expect(screen.queryByLabelText('Delete utils')).toBeNull();
    fireEvent.click(screen.getByText('main.py'));
    expect(a.open).toHaveBeenCalledWith('main.py');
    render(<FileTree tree={[]} name="Empty" state={{ expanded: new Set(), activePath: null, dirty: new Set(), editing: null, readOnly: true }} actions={a} />);
    expect(screen.getByText(/has no files yet/)).toBeInTheDocument();
  });
});
