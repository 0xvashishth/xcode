import { useEffect, useRef, useState } from 'react';
import { languageForPath } from '../../lib/languages.js';
import { ChevronIcon, EditIcon, FilePlusIcon, FolderIcon, FolderOpenIcon, FolderPlusIcon, TrashIcon } from '../Icons.jsx';
import './ide.css';

/** Inline text input used for "new file", "new folder" and "rename". */
function InlineInput({ initial = '', placeholder, onSubmit, onCancel }) {
  const [value, setValue] = useState(initial);
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <form
      className="tree-inline"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value.trim());
        else onCancel();
      }}
    >
      <input
        ref={ref}
        className="input"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onBlur={onCancel}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      />
    </form>
  );
}

function TreeNode({ node, depth, state, actions }) {
  const isFolder = node.kind === 'folder';
  const expanded = state.expanded.has(node.path);
  const active = state.activePath === node.path;
  const dirty = state.dirty.has(node.path);
  const editing = state.editing?.path === node.path && state.editing.mode === 'rename';
  const creatingHere = state.editing?.mode !== 'rename' && state.editing?.parent === node.path;
  const language = !isFolder ? languageForPath(node.path) : null;

  return (
    <li>
      <div
        className={`tree-row${active ? ' active' : ''}`}
        style={{ '--depth': depth }}
        role="treeitem"
        aria-expanded={isFolder ? expanded : undefined}
        aria-selected={active}
      >
        {editing ? (
          <InlineInput
            initial={node.name}
            placeholder="New name"
            onSubmit={(name) => actions.rename(node, name)}
            onCancel={actions.cancelEdit}
          />
        ) : (
          <>
            <button type="button" className="tree-label" onClick={() => (isFolder ? actions.toggle(node.path) : actions.open(node.path))} title={node.path}>
              {isFolder ? (
                <>
                  <ChevronIcon width={14} height={14} className={`tree-chevron${expanded ? ' open' : ''}`} />
                  {expanded ? <FolderOpenIcon width={15} height={15} className="tree-folder-icon" /> : <FolderIcon width={15} height={15} className="tree-folder-icon" />}
                </>
              ) : (
                <span className="tree-dot" style={{ background: language?.color ?? 'var(--muted-2)' }} />
              )}
              <span className="tree-name">{node.name}</span>
              {dirty && <span className="tree-dirty" title="Unsaved changes" />}
            </button>
            {!state.readOnly && (
            <span className="tree-actions">
              {isFolder && (
                <>
                  <button type="button" className="tree-action" title="New file" aria-label={`New file in ${node.name}`} onClick={() => actions.startCreate('file', node.path)}>
                    <FilePlusIcon width={14} height={14} />
                  </button>
                  <button type="button" className="tree-action" title="New folder" aria-label={`New folder in ${node.name}`} onClick={() => actions.startCreate('folder', node.path)}>
                    <FolderPlusIcon width={14} height={14} />
                  </button>
                </>
              )}
              <button type="button" className="tree-action" title="Rename" aria-label={`Rename ${node.name}`} onClick={() => actions.startRename(node.path)}>
                <EditIcon width={14} height={14} />
              </button>
              <button type="button" className="tree-action danger" title="Delete" aria-label={`Delete ${node.name}`} onClick={() => actions.remove(node)}>
                <TrashIcon width={14} height={14} />
              </button>
            </span>
            )}
          </>
        )}
      </div>
      {isFolder && (expanded || creatingHere) && (
        <ul role="group">
          {creatingHere && (
            <li>
              <div className="tree-row" style={{ '--depth': depth + 1 }}>
                <InlineInput
                  placeholder={state.editing.mode === 'file' ? 'filename.py' : 'folder name'}
                  onSubmit={(name) => actions.create(state.editing.mode, node.path, name)}
                  onCancel={actions.cancelEdit}
                />
              </div>
            </li>
          )}
          {node.children.map((child) => (
            <TreeNode key={child.path} node={child} depth={depth + 1} state={state} actions={actions} />
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Workspace file explorer.
 * `state`   = { expanded:Set, activePath, dirty:Set, editing:{mode,parent,path}|null }
 * `actions` = { open, toggle, startCreate, create, startRename, rename, remove, cancelEdit }
 */
export function FileTree({ tree, state, actions, name }) {
  const creatingAtRoot = state.editing && state.editing.mode !== 'rename' && state.editing.parent === '';
  return (
    <nav className="tree" aria-label="Files">
      <div className="tree-head">
        <span className="tree-title" title={name}>
          {name}
        </span>
        {state.readOnly ? (
          <span className="badge">view only</span>
        ) : (
          <span className="tree-head-actions">
            <button type="button" className="tree-action" title="New file" aria-label="New file" onClick={() => actions.startCreate('file', '')}>
              <FilePlusIcon width={15} height={15} />
            </button>
            <button type="button" className="tree-action" title="New folder" aria-label="New folder" onClick={() => actions.startCreate('folder', '')}>
              <FolderPlusIcon width={15} height={15} />
            </button>
          </span>
        )}
      </div>
      <ul role="tree" className="tree-list">
        {creatingAtRoot && (
          <li>
            <div className="tree-row" style={{ '--depth': 0 }}>
              <InlineInput
                placeholder={state.editing.mode === 'file' ? 'filename.py' : 'folder name'}
                onSubmit={(value) => actions.create(state.editing.mode, '', value)}
                onCancel={actions.cancelEdit}
              />
            </div>
          </li>
        )}
        {tree.map((node) => (
          <TreeNode key={node.path} node={node} depth={0} state={state} actions={actions} />
        ))}
        {tree.length === 0 && !creatingAtRoot && <li className="tree-empty muted">{state.readOnly ? 'This workspace has no files yet.' : 'No files yet. Create one above.'}</li>}
      </ul>
    </nav>
  );
}
