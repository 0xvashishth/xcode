import { AlertIcon, XIcon } from '../Icons.jsx';

export function StatusBar({ cursor, language, problems = [], lintStatus, runtime, onProblemsClick, collab }) {
  const errors = problems.filter((p) => p.severity === 'error').length;
  const warnings = problems.filter((p) => p.severity === 'warning').length;
  return (
    <div className="status-bar mono" data-testid="status-bar">
      <button type="button" className="status-item status-problems" onClick={onProblemsClick} title="Show problems">
        <XIcon width={12} height={12} /> {errors}
        <AlertIcon width={12} height={12} /> {warnings}
      </button>
      <span className="status-item">
        {lintStatus === 'checking' ? 'Checking…' : lintStatus === 'unsupported' ? 'Diagnostics off' : lintStatus === 'ok' ? 'Diagnostics on' : ''}
      </span>
      {collab && collab.status !== 'off' && (
        <span className={`status-item status-collab status-collab-${collab.status}`} data-testid="status-collab">
          {collab.status === 'connected' ? `Live · ${collab.peers.length + 1} editing` : collab.status === 'error' ? 'Collaboration offline' : 'Connecting…'}
        </span>
      )}
      <span className="status-spacer" />
      <span className="status-item">
        Ln {cursor.line}, Col {cursor.column}
      </span>
      <span className="status-item">Spaces: 4</span>
      <span className="status-item">UTF-8</span>
      <span className="status-item status-lang">{language.label}</span>
      <span className={`status-item status-runtime ${runtime?.available === false ? 'off' : 'on'}`}>
        {runtime?.available === false ? 'runtime offline' : 'runtime ready'}
      </span>
    </div>
  );
}
