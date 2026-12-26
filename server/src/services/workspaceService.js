import { randomBytes } from 'node:crypto';
import { badRequest, conflict, forbidden, notFound } from '../errors.js';
import { TEMPLATES } from '../data/templates.js';
import { transaction } from '../db/transaction.js';
import { normalizeWorkspacePath, dirname, isInside } from './paths.js';

const NAME_MAX = 60;

/** Access levels, lowest to highest. */
export const ROLES = ['viewer', 'editor', 'owner'];
export const roleAtLeast = (role, minimum) => ROLES.indexOf(role) >= ROLES.indexOf(minimum);
const SHARE_ROLES = ['viewer', 'editor'];

const mapWorkspace = (row) => ({
  id: row.id,
  name: row.name,
  entry: row.entry,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  fileCount: row.file_count ?? undefined,
  role: row.role ?? 'owner',
  owner: row.owner_username ? { id: row.user_id, username: row.owner_username } : undefined,
  shared: row.role ? row.role !== 'owner' : false,
});

const mapFile = (row, { withContent = false } = {}) => ({
  path: row.path,
  kind: row.kind,
  size: row.kind === 'file' ? Buffer.byteLength(row.content, 'utf8') : 0,
  updatedAt: row.updated_at,
  ...(withContent ? { content: row.content } : {}),
});

/** Build a nested tree from flat rows (folders first, then files, alphabetical). */
export function buildTree(rows) {
  const root = { path: '', kind: 'folder', children: [] };
  const byPath = new Map([['', root]]);
  const sorted = [...rows].sort((a, b) => a.path.localeCompare(b.path));
  for (const row of sorted) {
    const node = { path: row.path, name: row.path.split('/').pop(), kind: row.kind, size: row.size, updatedAt: row.updatedAt };
    if (row.kind === 'folder') node.children = [];
    byPath.set(row.path, node);
  }
  for (const [p, node] of byPath) {
    if (p === '') continue;
    const parent = byPath.get(dirname(p)) ?? root;
    parent.children.push(node);
  }
  const sortChildren = (node) => {
    node.children.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'folder' ? -1 : 1));
    node.children.forEach((c) => c.kind === 'folder' && sortChildren(c));
  };
  sortChildren(root);
  return root.children;
}

function cleanName(name) {
  const n = String(name ?? '').trim();
  if (!n) throw badRequest('Workspace name is required');
  if (n.length > NAME_MAX) throw badRequest(`Workspace name must be at most ${NAME_MAX} characters`);
  return n;
}

function cleanRole(role) {
  if (!SHARE_ROLES.includes(role)) throw badRequest(`Role must be one of ${SHARE_ROLES.join(', ')}`);
  return role;
}

/**
 * @param {object} options
 * @param {object} [options.hooks] optional callbacks used by the collaboration server to follow
 *   file changes made through the REST API: `{ fileSaved(wsId, path, content), pathMoved(wsId, from, to), pathRemoved(wsId, path) }`
 */
export function createWorkspaceService(db, { maxWorkspacesPerUser = 50, maxFilesPerWorkspace = 200, maxFileSize = 256 * 1024, hooks = {} } = {}) {
  const FILE_COUNT = "(SELECT COUNT(*) FROM files f WHERE f.workspace_id = w.id AND f.kind = 'file')";
  const listStmt = db.prepare(`
    SELECT w.*, ${FILE_COUNT} AS file_count, 'owner' AS role, u.username AS owner_username
    FROM workspaces w JOIN users u ON u.id = w.user_id WHERE w.user_id = ?
    UNION ALL
    SELECT w.*, ${FILE_COUNT} AS file_count, s.role AS role, u.username AS owner_username
    FROM workspace_shares s JOIN workspaces w ON w.id = s.workspace_id JOIN users u ON u.id = w.user_id WHERE s.user_id = ?
    ORDER BY updated_at DESC, id DESC`);
  const countStmt = db.prepare('SELECT COUNT(*) AS n FROM workspaces WHERE user_id = ?');
  const getStmt = db.prepare(`
    SELECT w.*, ${FILE_COUNT} AS file_count, u.username AS owner_username,
      CASE WHEN w.user_id = ? THEN 'owner' ELSE (SELECT role FROM workspace_shares s WHERE s.workspace_id = w.id AND s.user_id = ?) END AS role
    FROM workspaces w JOIN users u ON u.id = w.user_id WHERE w.id = ?`);
  const insertStmt = db.prepare('INSERT INTO workspaces (user_id, name, entry) VALUES (?, ?, ?)');
  const updateStmt = db.prepare("UPDATE workspaces SET name = ?, entry = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?");
  const touchStmt = db.prepare("UPDATE workspaces SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?");
  const deleteStmt = db.prepare('DELETE FROM workspaces WHERE id = ?');

  const filesStmt = db.prepare('SELECT * FROM files WHERE workspace_id = ? ORDER BY path');
  const fileStmt = db.prepare('SELECT * FROM files WHERE workspace_id = ? AND path = ?');
  const fileCountStmt = db.prepare("SELECT COUNT(*) AS n FROM files WHERE workspace_id = ? AND kind = 'file'");
  const insertFileStmt = db.prepare('INSERT INTO files (workspace_id, path, kind, content) VALUES (?, ?, ?, ?)');
  const updateContentStmt = db.prepare("UPDATE files SET content = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?");
  const deleteFileStmt = db.prepare('DELETE FROM files WHERE id = ?');
  const movePathStmt = db.prepare("UPDATE files SET path = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?");

  const sharesStmt = db.prepare('SELECT s.*, u.username, u.email FROM workspace_shares s JOIN users u ON u.id = s.user_id WHERE s.workspace_id = ? ORDER BY s.created_at');
  const shareStmt = db.prepare('SELECT * FROM workspace_shares WHERE workspace_id = ? AND user_id = ?');
  const upsertShareStmt = db.prepare('INSERT INTO workspace_shares (workspace_id, user_id, role) VALUES (?, ?, ?) ON CONFLICT(workspace_id, user_id) DO UPDATE SET role = excluded.role');
  const deleteShareStmt = db.prepare('DELETE FROM workspace_shares WHERE workspace_id = ? AND user_id = ?');
  const userLookupStmt = db.prepare('SELECT id, username, email FROM users WHERE username = ? OR email = ?');
  const linksStmt = db.prepare('SELECT * FROM share_links WHERE workspace_id = ? ORDER BY created_at');
  const linkStmt = db.prepare('SELECT l.*, w.name AS workspace_name, u.username AS owner_username, w.user_id AS owner_id FROM share_links l JOIN workspaces w ON w.id = l.workspace_id JOIN users u ON u.id = w.user_id WHERE l.token = ?');
  const insertLinkStmt = db.prepare('INSERT INTO share_links (token, workspace_id, role) VALUES (?, ?, ?)');
  const deleteLinkStmt = db.prepare('DELETE FROM share_links WHERE token = ? AND workspace_id = ?');

  /**
   * Every operation starts here: the workspace must exist AND the user must have at
   * least `minRole` on it. Unknown/inaccessible workspaces answer 404 (never 403) so
   * ids cannot be probed; insufficient role answers 403.
   */
  function requireWorkspace(userId, workspaceId, minRole = 'viewer') {
    const id = Number.parseInt(workspaceId, 10);
    const row = Number.isInteger(id) ? getStmt.get(userId, userId, id) : undefined;
    if (!row || !row.role) throw notFound('Workspace not found');
    if (!roleAtLeast(row.role, minRole)) throw forbidden(`This action requires ${minRole} access (you have ${row.role})`);
    return row;
  }

  function ensureFolders(workspaceId, relPath) {
    const segments = relPath.split('/');
    for (let i = 1; i < segments.length; i += 1) {
      const folder = segments.slice(0, i).join('/');
      const existing = fileStmt.get(workspaceId, folder);
      if (!existing) insertFileStmt.run(workspaceId, folder, 'folder', '');
      else if (existing.kind !== 'folder') throw conflict(`"${folder}" is a file, not a folder`);
    }
  }

  function checkContent(content) {
    if (typeof content !== 'string') throw badRequest('"content" must be a string');
    if (Buffer.byteLength(content, 'utf8') > maxFileSize) throw badRequest(`Files must be at most ${Math.round(maxFileSize / 1024)} KB`);
    if (content.includes('\0')) throw badRequest('Binary content is not supported');
    return content;
  }

  function writeFile(workspaceId, relPath, content) {
    const existing = fileStmt.get(workspaceId, relPath);
    if (existing?.kind === 'folder') throw conflict(`"${relPath}" is a folder`);
    if (existing) {
      updateContentStmt.run(content, existing.id);
    } else {
      if (fileCountStmt.get(workspaceId).n >= maxFilesPerWorkspace) {
        throw badRequest(`A workspace can contain at most ${maxFilesPerWorkspace} files`);
      }
      ensureFolders(workspaceId, relPath);
      insertFileStmt.run(workspaceId, relPath, 'file', content);
    }
    touchStmt.run(workspaceId);
    return mapFile(fileStmt.get(workspaceId, relPath), { withContent: true });
  }

  const mapShare = (row) => ({ userId: row.user_id, username: row.username, email: row.email, role: row.role, createdAt: row.created_at });
  const mapLink = (row) => ({ token: row.token, role: row.role, createdAt: row.created_at });

  return {
    requireWorkspace,

    /** Workspaces the user owns or that were shared with them. */
    list(userId) {
      return listStmt.all(userId, userId).map(mapWorkspace);
    },

    create(userId, { name, template = 'blank' } = {}) {
      const cleaned = cleanName(name);
      const tpl = TEMPLATES[template];
      if (!tpl) throw badRequest(`Unknown template "${template}"`);
      if (countStmt.get(userId).n >= maxWorkspacesPerUser) {
        throw badRequest(`You can have at most ${maxWorkspacesPerUser} workspaces`);
      }
      const id = transaction(db, () => {
        const { lastInsertRowid } = insertStmt.run(userId, cleaned, tpl.entry);
        for (const file of tpl.files) writeFile(lastInsertRowid, file.path, file.content);
        return Number(lastInsertRowid);
      });
      return this.get(userId, id);
    },

    get(userId, workspaceId) {
      const row = requireWorkspace(userId, workspaceId);
      const files = filesStmt.all(row.id).map((f) => mapFile(f));
      return { ...mapWorkspace(row), files, tree: buildTree(files) };
    },

    update(userId, workspaceId, { name, entry } = {}) {
      const row = requireWorkspace(userId, workspaceId, name === undefined ? 'editor' : 'owner');
      const nextName = name === undefined ? row.name : cleanName(name);
      let nextEntry = row.entry;
      if (entry !== undefined) {
        nextEntry = normalizeWorkspacePath(entry, { allowEmpty: true });
        if (nextEntry && fileStmt.get(row.id, nextEntry)?.kind !== 'file') throw badRequest('Entry must be an existing file');
      }
      updateStmt.run(nextName, nextEntry, row.id);
      return this.get(userId, row.id);
    },

    remove(userId, workspaceId) {
      const row = requireWorkspace(userId, workspaceId, 'owner');
      deleteStmt.run(row.id);
      return { id: row.id };
    },

    readFile(userId, workspaceId, relPathInput) {
      const row = requireWorkspace(userId, workspaceId);
      const relPath = normalizeWorkspacePath(relPathInput);
      const file = fileStmt.get(row.id, relPath);
      if (!file || file.kind !== 'file') throw notFound(`File "${relPath}" not found`);
      return mapFile(file, { withContent: true });
    },

    saveFile(userId, workspaceId, { path: relPathInput, content = '' } = {}) {
      const row = requireWorkspace(userId, workspaceId, 'editor');
      const relPath = normalizeWorkspacePath(relPathInput);
      const cleaned = checkContent(content);
      const saved = transaction(db, () => writeFile(row.id, relPath, cleaned));
      hooks.fileSaved?.(row.id, relPath, cleaned);
      return saved;
    },

    /** Used by the collaboration server: persist merged text without re-entering the hooks. */
    writeCollabContent(workspaceId, relPath, content) {
      const existing = fileStmt.get(workspaceId, relPath);
      if (!existing || existing.kind !== 'file') return false;
      updateContentStmt.run(checkContent(content), existing.id);
      touchStmt.run(workspaceId);
      return true;
    },

    createFolder(userId, workspaceId, relPathInput) {
      const row = requireWorkspace(userId, workspaceId, 'editor');
      const relPath = normalizeWorkspacePath(relPathInput);
      return transaction(db, () => {
        const existing = fileStmt.get(row.id, relPath);
        if (existing) throw conflict(`"${relPath}" already exists`);
        ensureFolders(row.id, relPath);
        insertFileStmt.run(row.id, relPath, 'folder', '');
        touchStmt.run(row.id);
        return mapFile(fileStmt.get(row.id, relPath));
      });
    },

    /** Rename/move a file or folder (folders move all their descendants). */
    move(userId, workspaceId, { from, to } = {}) {
      const row = requireWorkspace(userId, workspaceId, 'editor');
      const source = normalizeWorkspacePath(from);
      const target = normalizeWorkspacePath(to);
      if (source === target) return mapFile(fileStmt.get(row.id, source) ?? (() => { throw notFound(`"${source}" not found`); })());
      const result = transaction(db, () => {
        const node = fileStmt.get(row.id, source);
        if (!node) throw notFound(`"${source}" not found`);
        if (fileStmt.get(row.id, target)) throw conflict(`"${target}" already exists`);
        if (node.kind === 'folder' && isInside(source, target)) throw badRequest('Cannot move a folder inside itself');
        ensureFolders(row.id, target);
        const affected = node.kind === 'folder' ? filesStmt.all(row.id).filter((f) => isInside(source, f.path)) : [node];
        for (const f of affected) {
          movePathStmt.run(f.path === source ? target : `${target}${f.path.slice(source.length)}`, f.id);
        }
        if (row.entry && isInside(source, row.entry)) {
          updateStmt.run(row.name, `${target}${row.entry.slice(source.length)}`, row.id);
        }
        touchStmt.run(row.id);
        return mapFile(fileStmt.get(row.id, target));
      });
      hooks.pathMoved?.(row.id, source, target);
      return result;
    },

    /** Delete a file, or a folder with everything inside it. */
    removePath(userId, workspaceId, relPathInput) {
      const row = requireWorkspace(userId, workspaceId, 'editor');
      const relPath = normalizeWorkspacePath(relPathInput);
      const result = transaction(db, () => {
        const node = fileStmt.get(row.id, relPath);
        if (!node) throw notFound(`"${relPath}" not found`);
        const affected = node.kind === 'folder' ? filesStmt.all(row.id).filter((f) => isInside(relPath, f.path)) : [node];
        affected.forEach((f) => deleteFileStmt.run(f.id));
        if (row.entry && isInside(relPath, row.entry)) updateStmt.run(row.name, '', row.id);
        touchStmt.run(row.id);
        return { removed: affected.map((f) => f.path) };
      });
      hooks.pathRemoved?.(row.id, relPath);
      return result;
    },

    /** All files with content – used to materialise the workspace for a run. */
    snapshot(userId, workspaceId) {
      const row = requireWorkspace(userId, workspaceId);
      return {
        workspace: mapWorkspace(row),
        files: filesStmt.all(row.id).filter((f) => f.kind === 'file').map((f) => ({ path: f.path, content: f.content })),
      };
    },

    // ── sharing ───────────────────────────────────────────────
    /** Members and invite links (owner only). */
    shares(userId, workspaceId) {
      const row = requireWorkspace(userId, workspaceId, 'owner');
      return {
        owner: { id: row.user_id, username: row.owner_username },
        members: sharesStmt.all(row.id).map(mapShare),
        links: linksStmt.all(row.id).map(mapLink),
      };
    },

    /** Grant (or change) access for a user identified by username or email. */
    share(userId, workspaceId, { user: identifier, role } = {}) {
      const row = requireWorkspace(userId, workspaceId, 'owner');
      const cleanRoleValue = cleanRole(role);
      const lookup = String(identifier ?? '').trim();
      if (!lookup) throw badRequest('Provide a username or email to share with');
      const target = userLookupStmt.get(lookup, lookup.toLowerCase());
      if (!target) throw notFound(`No user found for "${lookup}"`);
      if (target.id === row.user_id) throw badRequest('You already own this workspace');
      upsertShareStmt.run(row.id, target.id, cleanRoleValue);
      return mapShare({ ...shareStmt.get(row.id, target.id), username: target.username, email: target.email });
    },

    unshare(userId, workspaceId, targetUserId) {
      const row = requireWorkspace(userId, workspaceId, 'owner');
      const id = Number.parseInt(targetUserId, 10);
      const changes = Number.isInteger(id) ? deleteShareStmt.run(row.id, id).changes : 0;
      if (!changes) throw notFound('That user does not have access to this workspace');
      hooks.accessRevoked?.(row.id, id);
      return { removed: id };
    },

    /** A member can leave a workspace that was shared with them. */
    leave(userId, workspaceId) {
      const row = requireWorkspace(userId, workspaceId);
      if (row.role === 'owner') throw badRequest('Owners cannot leave their own workspace – delete it instead');
      deleteShareStmt.run(row.id, userId);
      hooks.accessRevoked?.(row.id, userId);
      return { left: row.id };
    },

    createShareLink(userId, workspaceId, { role } = {}) {
      const row = requireWorkspace(userId, workspaceId, 'owner');
      const token = randomBytes(18).toString('base64url');
      insertLinkStmt.run(token, row.id, cleanRole(role));
      return mapLink(linksStmt.all(row.id).find((l) => l.token === token));
    },

    revokeShareLink(userId, workspaceId, token) {
      const row = requireWorkspace(userId, workspaceId, 'owner');
      if (!deleteLinkStmt.run(String(token), row.id).changes) throw notFound('Share link not found');
      return { revoked: token };
    },

    /** Preview what a link grants (no side effects). */
    inspectShareLink(token) {
      const link = linkStmt.get(String(token ?? ''));
      if (!link) throw notFound('This share link is invalid or has been revoked');
      return { workspaceId: link.workspace_id, workspaceName: link.workspace_name, owner: link.owner_username, role: link.role };
    },

    /** Redeem a link: grants the link's role to the current user. */
    joinByLink(userId, token) {
      const link = linkStmt.get(String(token ?? ''));
      if (!link) throw notFound('This share link is invalid or has been revoked');
      if (link.owner_id === userId) return { workspaceId: link.workspace_id, role: 'owner' };
      const existing = shareStmt.get(link.workspace_id, userId);
      // never downgrade an existing editor through a viewer link
      const role = existing && roleAtLeast(existing.role, link.role) ? existing.role : link.role;
      upsertShareStmt.run(link.workspace_id, userId, role);
      return { workspaceId: link.workspace_id, role };
    },
  };
}
