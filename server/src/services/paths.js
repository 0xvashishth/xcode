import path from 'node:path';
import { badRequest } from '../errors.js';

/**
 * Workspace paths are always POSIX-style, relative to the workspace root and
 * never allowed to point outside of it. Every path coming from a client passes
 * through `normalizeWorkspacePath` before touching the database or the disk.
 */
export const MAX_PATH_LENGTH = 512;
export const MAX_DEPTH = 16;
const SEGMENT_RE = /^[A-Za-z0-9._()+-][A-Za-z0-9._ ()+-]*[A-Za-z0-9._()+-]$|^[A-Za-z0-9_()+-]$/;

export function normalizeWorkspacePath(input, { allowEmpty = false } = {}) {
  if (typeof input !== 'string') throw badRequest('Path must be a string');
  const raw = input.trim().replace(/^\/+|\/+$/g, '');
  if (raw === '') {
    if (allowEmpty) return '';
    throw badRequest('Path must not be empty');
  }
  if (raw.length > MAX_PATH_LENGTH) throw badRequest(`Path must be at most ${MAX_PATH_LENGTH} characters`);
  if (raw.includes('\\')) throw badRequest('Use "/" as the path separator');
  if (raw.includes('\0')) throw badRequest('Path contains an invalid character');
  const segments = raw.split('/');
  if (segments.length > MAX_DEPTH) throw badRequest(`Folders can be nested at most ${MAX_DEPTH} levels deep`);
  for (const segment of segments) {
    if (segment === '' ) throw badRequest('Path contains an empty segment');
    if (/^\.+$/.test(segment)) throw badRequest('Path must not contain "." or ".." segments');
    if (segment.length > 128) throw badRequest('A file or folder name must be at most 128 characters');
    if (!SEGMENT_RE.test(segment)) {
      throw badRequest(`"${segment}" is not a valid file or folder name (letters, digits, ". _ - ( ) +" and spaces only)`);
    }
  }
  return segments.join('/');
}

export function dirname(relPath) {
  const i = relPath.lastIndexOf('/');
  return i === -1 ? '' : relPath.slice(0, i);
}

export function basename(relPath) {
  const i = relPath.lastIndexOf('/');
  return i === -1 ? relPath : relPath.slice(i + 1);
}

export function extension(relPath) {
  const base = basename(relPath);
  const i = base.lastIndexOf('.');
  return i <= 0 ? '' : base.slice(i + 1).toLowerCase();
}

export function isInside(parent, child) {
  return parent === '' || child === parent || child.startsWith(`${parent}/`);
}

/**
 * Resolve an import specifier relative to the directory of the importing file.
 * Returns `{ ok: true, path }` when it stays inside the workspace, otherwise
 * `{ ok: false, reason }`.
 */
export function resolveRelative(fromDir, specifier) {
  if (typeof specifier !== 'string' || specifier.includes('\0')) return { ok: false, reason: 'invalid specifier' };
  const spec = specifier.trim();
  if (spec === '') return { ok: false, reason: 'empty specifier' };
  if (spec.startsWith('/') || /^[A-Za-z]:[\\/]/.test(spec) || spec.startsWith('\\\\')) {
    return { ok: false, reason: 'absolute paths are not allowed' };
  }
  if (spec.startsWith('~')) return { ok: false, reason: 'home-relative paths are not allowed' };
  if (/^[a-z]+:\/\//i.test(spec)) return { ok: false, reason: 'URLs are not allowed' };
  const joined = path.posix.normalize(path.posix.join(fromDir || '.', spec.replace(/\\/g, '/')));
  if (joined === '..' || joined.startsWith('../')) return { ok: false, reason: 'escapes the workspace' };
  return { ok: true, path: joined === '.' ? '' : joined };
}
