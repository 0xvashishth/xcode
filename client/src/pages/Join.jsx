import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { api } from '../lib/api.js';
import { useToast } from '../hooks/useToast.jsx';
import { Loader, ErrorState } from '../components/Loader.jsx';
import { UsersIcon } from '../components/Icons.jsx';
import '../components/ide/ide.css';

/** Landing page for invite links: preview, then join with the link's role. */
export function Join() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api
      .inspectShareLink(token, { signal: controller.signal })
      .then(setInvite)
      .catch((err) => err.name !== 'AbortError' && setError(err.message));
    return () => controller.abort();
  }, [token]);

  const accept = async () => {
    setBusy(true);
    try {
      const result = await api.joinShareLink(token);
      toast(`You joined “${invite.workspaceName}” as ${result.role}`, { tone: 'success' });
      navigate(`/workspaces/${result.workspaceId}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="page container">
      {error && (
        <div className="join-card card">
          <ErrorState title="Invite not available" message={error} />
          <Link to="/workspaces" className="btn btn-sm">
            Back to workspaces
          </Link>
        </div>
      )}
      {!error && !invite && <Loader label="Checking invite…" />}
      {!error && invite && (
        <motion.div className="join-card card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <UsersIcon width={32} height={32} />
          <h1>Join “{invite.workspaceName}”</h1>
          <p className="muted">
            <strong>{invite.owner}</strong> invited you to collaborate {invite.role === 'editor' ? 'with edit access' : 'with view-only access'}.
          </p>
          <div className="join-actions">
            <button type="button" className="btn btn-primary" onClick={accept} disabled={busy}>
              {busy ? 'Joining…' : `Join as ${invite.role}`}
            </button>
            <Link to="/workspaces" className="btn btn-ghost">
              Not now
            </Link>
          </div>
        </motion.div>
      )}
    </div>
  );
}
