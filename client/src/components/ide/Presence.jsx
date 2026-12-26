import './ide.css';

const STATUS_LABEL = {
  off: 'Solo',
  connecting: 'Connecting…',
  syncing: 'Syncing…',
  connected: 'Live',
  error: 'Offline',
};

/** Collaboration status dot + avatars of the people in the current file. */
export function Presence({ status, peers = [], user }) {
  const label = STATUS_LABEL[status] ?? status;
  return (
    <div className="presence" data-testid="presence" title={status === 'connected' ? `Live collaboration: ${peers.length + 1} in this file` : label}>
      <span className={`presence-dot presence-${status}`} />
      <span className="presence-label">{label}</span>
      {status === 'connected' && (
        <span className="presence-avatars" aria-label="Collaborators in this file">
          {user && (
            <span className="presence-avatar" style={{ background: 'var(--accent)' }} title={`${user.username} (you)`}>
              {user.username.slice(0, 2).toUpperCase()}
            </span>
          )}
          {peers.slice(0, 6).map((p) => (
            <span key={p.clientId} className="presence-avatar" style={{ background: p.color }} title={`${p.name}${p.role ? ` · ${p.role}` : ''}`}>
              {String(p.name ?? '?').slice(0, 2).toUpperCase()}
            </span>
          ))}
          {peers.length > 6 && <span className="presence-avatar more">+{peers.length - 6}</span>}
        </span>
      )}
    </div>
  );
}
