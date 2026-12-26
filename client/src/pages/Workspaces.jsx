import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../hooks/useToast.jsx';
import { Loader, ErrorState } from '../components/Loader.jsx';
import { formatDate, pluralize } from '../lib/format.js';
import { FolderIcon, PlusIcon, TrashIcon, ArrowRightIcon, UsersIcon, LogOutIcon } from '../components/Icons.jsx';
import './Workspaces.css';

export function Workspaces() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [workspaces, setWorkspaces] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [error, setError] = useState(null);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('python');
  const [creating, setCreating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    Promise.all([api.workspaces({ signal: controller.signal }), api.templates({ signal: controller.signal })])
      .then(([list, tpls]) => {
        setWorkspaces(list);
        setTemplates(tpls);
      })
      .catch((err) => err.name !== 'AbortError' && setError(err.message));
    return () => controller.abort();
  }, [reloadKey]);

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const ws = await api.createWorkspace({ name: name.trim(), template });
      setWorkspaces((list) => [ws, ...(list ?? [])]);
      setName('');
      toast(`Workspace "${ws.name}" created`, { tone: 'success' });
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setCreating(false);
    }
  };

  const remove = async (ws) => {
    if (!window.confirm(`Delete "${ws.name}" and all of its files? This cannot be undone.`)) return;
    try {
      await api.deleteWorkspace(ws.id);
      setWorkspaces((list) => list.filter((w) => w.id !== ws.id));
      toast('Workspace deleted', { tone: 'success' });
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  const leave = async (ws) => {
    if (!window.confirm(`Leave "${ws.name}"? You will need a new invite to get back in.`)) return;
    try {
      await api.leaveWorkspace(ws.id);
      setWorkspaces((list) => list.filter((w) => w.id !== ws.id));
      toast(`You left "${ws.name}"`, { tone: 'success' });
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  return (
    <div className="page container">
      <div className="page-head">
        <span className="eyebrow">Workspaces</span>
        <h1>
          Hello, <span className="gradient-text">{user?.username}</span>
        </h1>
        <p>Each workspace is a project with its own files and folders. Share one to edit together in real time, or run any file as the entry point.</p>
      </div>

      <form className="ws-create card" onSubmit={create}>
        <div className="field">
          <label htmlFor="ws-name">New workspace</label>
          <input id="ws-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="My project" maxLength={60} required />
        </div>
        <div className="field">
          <label htmlFor="ws-template">Template</label>
          <select id="ws-template" className="select" value={template} onChange={(e) => setTemplate(e.target.value)}>
            {(templates.length ? templates : [{ id: 'blank', label: 'Blank' }]).map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-primary" disabled={creating || !name.trim()}>
          <PlusIcon width={16} height={16} /> {creating ? 'Creating…' : 'Create'}
        </button>
      </form>

      {error && <ErrorState title="Could not load workspaces" message={error} onRetry={() => setReloadKey((k) => k + 1)} />}
      {!error && !workspaces && <Loader label="Loading workspaces…" />}
      {workspaces && workspaces.length === 0 && (
        <p className="muted ws-empty">No workspaces yet — create your first one above.</p>
      )}
      {workspaces && workspaces.length > 0 && (
        <motion.ul className="ws-grid" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }}>
          {workspaces.map((ws) => (
            <motion.li key={ws.id} className="ws-card card glow-card" variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } }}>
              <Link to={`/workspaces/${ws.id}`} className="ws-card-main" data-testid={`workspace-${ws.id}`}>
                <span className="ws-icon">{ws.shared ? <UsersIcon /> : <FolderIcon />}</span>
                <span className="ws-card-body">
                  <strong>
                    {ws.name}
                    {ws.shared && <span className={`badge role-badge ${ws.role === 'editor' ? 'badge-accent' : ''}`} style={{ marginLeft: '0.5rem' }}>{ws.role}</span>}
                  </strong>
                  <span className="muted">
                    {ws.shared ? `shared by ${ws.owner?.username} · ` : ''}
                    {pluralize(ws.fileCount ?? 0, 'file')} · {ws.entry ? `entry ${ws.entry}` : 'no entry file'} · updated {formatDate(ws.updatedAt)}
                  </span>
                </span>
                <ArrowRightIcon width={16} height={16} className="ws-arrow" />
              </Link>
              {ws.shared ? (
                <button type="button" className="btn btn-icon ws-delete" aria-label={`Leave ${ws.name}`} title="Leave workspace" onClick={() => leave(ws)}>
                  <LogOutIcon width={16} height={16} />
                </button>
              ) : (
                <button type="button" className="btn btn-icon ws-delete" aria-label={`Delete ${ws.name}`} onClick={() => remove(ws)}>
                  <TrashIcon width={16} height={16} />
                </button>
              )}
            </motion.li>
          ))}
        </motion.ul>
      )}
    </div>
  );
}
