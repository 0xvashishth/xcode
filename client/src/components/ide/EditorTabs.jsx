import { languageForPath } from '../../lib/languages.js';
import { XIcon } from '../Icons.jsx';
import './ide.css';

/** Open-file tabs with dirty markers; middle-click or the × closes a tab. */
export function EditorTabs({ tabs, activePath, dirty, onSelect, onClose }) {
  if (tabs.length === 0) return <div className="tabs-bar tabs-empty muted">Open a file from the explorer to start editing.</div>;
  return (
    <div className="tabs-bar" role="tablist" aria-label="Open files">
      {tabs.map((path) => {
        const name = path.split('/').pop();
        const language = languageForPath(path);
        const isActive = path === activePath;
        return (
          <div
            key={path}
            role="tab"
            aria-selected={isActive}
            className={`file-tab-item${isActive ? ' active' : ''}`}
            title={path}
            onMouseDown={(e) => e.button === 1 && onClose(path)}
          >
            <button type="button" className="file-tab-select" onClick={() => onSelect(path)}>
              <span className="tree-dot" style={{ background: language?.color ?? 'var(--muted-2)' }} />
              <span>{name}</span>
              {dirty.has(path) && <span className="tree-dirty" title="Unsaved changes" />}
            </button>
            <button type="button" className="file-tab-close" aria-label={`Close ${name}`} onClick={() => onClose(path)}>
              <XIcon width={12} height={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
