import { badRequest, conflict, notFound } from '../errors.js';
import { TEMPLATES } from '../data/templates.js';
import { transaction } from '../db/transaction.js';
import { normalizeWorkspacePath, dirname, isInside } from './paths.js';

const NAME_MAX = 60;

const mapWorkspace = (row) => ({
  id: row.id,
  name: row.name,
  entry: row.entry,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  fileCount: row.file_count ?? undefined,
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

export function createWorkspaceService(db, { maxWorkspacesPerUser = 50, maxFilesPerWorkspace = 200, maxFileSize = 256 * 1024 } = {}) {
  const listStmt = db.prepare(`
    SELECT w.*, (SELECT COUNT(*) FROM files f WHERE f.workspace_id = w.id AND f.kind = 'file') AS file_count
    FROM workspaces w WHERE w.user_id = ? ORDER BY w.updated_at DESC, w.id DESC`);
  const countStmt = db.prepare('SELECT COUNT(*) AS n FROM workspaces WHERE user_id = ?');
  const getStmt = db.prepare(`
    SELECT w.*, (SELECT COUNT(*) FROM files f WHERE f.workspace_id = w.id AND f.kind = 'file') AS file_count
    FROM workspaces w WHERE w.id = ? AND w.user_id = ?`);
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

  /** Every operation starts here: the workspace must exist AND belong to the user. */
  function requireWorkspace(userId, workspaceId) {
    const id = Number.parseInt(workspaceId, 10);
    const row = Number.isInteger(id) ? getStmt.get(id, userId) : undefined;
    if (!row) throw notFound('Workspace not found');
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

  return {
    list(userId) {
      return listStmt.all(userId).map(mapWorkspace);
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
      const row = requireWorkspace(userId, workspaceId);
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
      const row = requireWorkspace(userId, workspaceId);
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
      const row = requireWorkspace(userId, workspaceId);
      const relPath = normalizeWorkspacePath(relPathInput);
      const cleaned = checkContent(content);
      return transaction(db, () => writeFile(row.id, relPath, cleaned));
    },

    createFolder(userId, workspaceId, relPathInput) {
      const row = requireWorkspace(userId, workspaceId);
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
      const row = requireWorkspace(userId, workspaceId);
      const source = normalizeWorkspacePath(from);
      const target = normalizeWorkspacePath(to);
      if (source === target) return mapFile(fileStmt.get(row.id, source) ?? (() => { throw notFound(`"${source}" not found`); })());
      return transaction(db, () => {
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
    },

    /** Delete a file, or a folder with everything inside it. */
    removePath(userId, workspaceId, relPathInput) {
      const row = requireWorkspace(userId, workspaceId);
      const relPath = normalizeWorkspacePath(relPathInput);
      return transaction(db, () => {
        const node = fileStmt.get(row.id, relPath);
        if (!node) throw notFound(`"${relPath}" not found`);
        const affected = node.kind === 'folder' ? filesStmt.all(row.id).filter((f) => isInside(relPath, f.path)) : [node];
        affected.forEach((f) => deleteFileStmt.run(f.id));
        if (row.entry && isInside(relPath, row.entry)) updateStmt.run(row.name, '', row.id);
        touchStmt.run(row.id);
        return { removed: affected.map((f) => f.path) };
      });
    },

    /** All files with content – used to materialise the workspace for a run. */
    snapshot(userId, workspaceId) {
      const row = requireWorkspace(userId, workspaceId);
      return {
        workspace: mapWorkspace(row),
        files: filesStmt.all(row.id).filter((f) => f.kind === 'file').map((f) => ({ path: f.path, content: f.content })),
      };
    },
  };
}
