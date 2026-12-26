import { AlertIcon, CheckIcon, InfoIcon, XIcon } from '../Icons.jsx';

const ICONS = { error: XIcon, warning: AlertIcon, info: InfoIcon };

/** List of diagnostics; clicking one moves the editor cursor there. */
export function ProblemsPanel({ problems = [], status = 'idle', onSelect }) {
  if (problems.length === 0) {
    return (
      <div className="problems-empty" data-testid="problems-empty">
        {status === 'checking' && (
          <>
            <span className="spinner spinner-sm" /> Checking syntax…
          </>
        )}
        {status === 'unsupported' && <>Live diagnostics are not available for this language on this server.</>}
        {status === 'error' && <>Could not reach the syntax checker.</>}
        {(status === 'ok' || status === 'idle') && (
          <>
            <CheckIcon width={16} height={16} className="ok" /> No problems detected.
          </>
        )}
      </div>
    );
  }
  return (
    <ul className="problems" aria-label="Problems">
      {problems.map((p, i) => {
        const Icon = ICONS[p.severity] ?? InfoIcon;
        return (
          <li key={`${p.line}-${p.column}-${i}`}>
            <button type="button" className={`problem problem-${p.severity}`} onClick={() => onSelect?.(p)}>
              <Icon width={14} height={14} />
              <span className="problem-message">{p.message}</span>
              <span className="problem-source mono">{p.source}</span>
              <span className="problem-pos mono">
                [{p.line}, {p.column}]
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
