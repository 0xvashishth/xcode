import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../../lib/api.js';
import { useToast } from '../../hooks/useToast.jsx';
import { XIcon, TrashIcon, CopyIcon, UsersIcon } from '../Icons.jsx';
import '../ContactModal.css';
import './ide.css';

/** Owner-only dialog: manage members (view / edit) and invite links. */
export function ShareDialog({ open, onClose, workspaceId, workspaceName }) {
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [role, setRole] = useState('editor');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setError('');
    api
      .workspaceShares(workspaceId, { signal: controller.signal })
      .then(setData)
      .catch((err) => err.name !== 'AbortError' && setError(err.message));
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      controller.abort();
      document.removeEventListener('keydown', onKey);
    };
  }, [open, workspaceId, onClose]);

  const run = async (fn, success) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      setData(await api.workspaceShares(workspaceId));
      if (success) toast(success, { tone: 'success' });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const addMember = (e) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    run(() => api.shareWorkspace(workspaceId, { user: identifier.trim(), role }), `Shared with ${identifier.trim()}`).then(() => setIdentifier(''));
  };

  const linkUrl = (token) => `${window.location.origin}/join/${token}`;
  const copy = (text) =>
    navigator.clipboard
      ?.writeText(text)
      .then(() => toast('Link copied', { tone: 'success' }))
      .catch(() => toast('Copy failed', { tone: 'error' }));

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} data-testid="share-backdrop">
          <motion.div
            className="modal card share-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-title"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="modal-close btn btn-icon" aria-label="Close" onClick={onClose}>
              <XIcon />
            </button>
            <h3 id="share-title">
              <UsersIcon width={18} height={18} /> Share “{workspaceName}”
            </h3>
            <p className="muted modal-sub">Collaborators edit files together in real time. Viewers can read and run, but not change anything.</p>

            <form className="share-add" onSubmit={addMember}>
              <input className="input" aria-label="Username or email" placeholder="username or email" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
              <select className="select" aria-label="Role for new member" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="editor">Can edit</option>
                <option value="viewer">View only</option>
              </select>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !identifier.trim()}>
                Add
              </button>
            </form>

            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}

            {!data && !error && <p className="muted">Loading…</p>}
            {data && (
              <>
                <h4 className="share-section">People with access</h4>
                <ul className="share-list">
                  <li>
                    <span className="share-avatar" style={{ background: 'var(--accent)' }}>
                      {data.owner.username.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="share-name">
                      {data.owner.username} <span className="muted">(you)</span>
                    </span>
                    <span className="badge">owner</span>
                  </li>
                  {data.members.map((m) => (
                    <li key={m.userId}>
                      <span className="share-avatar">{m.username.slice(0, 2).toUpperCase()}</span>
                      <span className="share-name">
                        {m.username} <span className="muted">{m.email}</span>
                      </span>
                      <select
                        className="select share-role"
                        aria-label={`Role for ${m.username}`}
                        value={m.role}
                        onChange={(e) => run(() => api.shareWorkspace(workspaceId, { user: m.username, role: e.target.value }), `${m.username} can now ${e.target.value === 'editor' ? 'edit' : 'view'}`)}
                        disabled={busy}
                      >
                        <option value="editor">Can edit</option>
                        <option value="viewer">View only</option>
                      </select>
                      <button type="button" className="btn btn-icon" aria-label={`Remove ${m.username}`} title="Remove access" disabled={busy} onClick={() => run(() => api.unshareWorkspace(workspaceId, m.userId), `${m.username} removed`)}>
                        <TrashIcon width={15} height={15} />
                      </button>
                    </li>
                  ))}
                  {data.members.length === 0 && <li className="muted share-empty">Nobody else has access yet.</li>}
                </ul>

                <h4 className="share-section">Invite links</h4>
                <div className="share-link-actions">
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(() => api.createShareLink(workspaceId, 'editor'), 'Edit link created')}>
                    New edit link
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => run(() => api.createShareLink(workspaceId, 'viewer'), 'View link created')}>
                    New view-only link
                  </button>
                </div>
                <ul className="share-list">
                  {data.links.map((l) => (
                    <li key={l.token}>
                      <span className={`badge ${l.role === 'editor' ? 'badge-accent' : ''}`}>{l.role === 'editor' ? 'can edit' : 'view only'}</span>
                      <code className="mono share-link">{linkUrl(l.token)}</code>
                      <button type="button" className="btn btn-icon" aria-label="Copy link" title="Copy link" onClick={() => copy(linkUrl(l.token))}>
                        <CopyIcon width={15} height={15} />
                      </button>
                      <button type="button" className="btn btn-icon" aria-label="Revoke link" title="Revoke" disabled={busy} onClick={() => run(() => api.revokeShareLink(workspaceId, l.token), 'Link revoked')}>
                        <TrashIcon width={15} height={15} />
                      </button>
                    </li>
                  ))}
                  {data.links.length === 0 && <li className="muted share-empty">No invite links. Anyone with a link can join with the link’s role.</li>}
                </ul>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
