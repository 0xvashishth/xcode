/**
 * Thin fetch wrapper around the xcode REST API.
 * Every function returns parsed JSON or throws an ApiError.
 */
export const API_BASE = import.meta.env.VITE_API_URL ?? '/api';

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export async function request(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      signal,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(0, 'Unable to reach the xcode API. Is the server running?');
  }

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    throw new ApiError(response.status, data?.error ?? `Request failed (${response.status})`, data?.details);
  }
  return data;
}

export const api = {
  health: (opts) => request('/health', opts),
  languages: (opts) => request('/languages', opts).then((d) => d.languages),
  execute: (payload, opts) => request('/execute', { method: 'POST', body: payload, ...opts }),
  lint: (payload, opts) => request('/lint', { method: 'POST', body: payload, ...opts }),
  quizzes: (opts) => request('/quizzes', opts).then((d) => d.quizzes),
  quiz: (slug, opts) => request(`/quizzes/${encodeURIComponent(slug)}`, opts),
  submitQuiz: (slug, payload, opts) =>
    request(`/quizzes/${encodeURIComponent(slug)}/submit`, { method: 'POST', body: payload, ...opts }),
  attempts: (slug, limit = 10, opts) =>
    request(`/quizzes/${encodeURIComponent(slug)}/attempts?limit=${limit}`, opts).then((d) => d.attempts),
  stats: (opts) => request('/stats', opts),
  saveSnippet: (payload, opts) => request('/snippets', { method: 'POST', body: payload, ...opts }),
  snippet: (id, opts) => request(`/snippets/${encodeURIComponent(id)}`, opts),

  // ── auth ───────────────────────────────────────────────────
  me: (opts) => request('/auth/me', opts).then((d) => d.user),
  signup: (payload, opts) => request('/auth/signup', { method: 'POST', body: payload, ...opts }),
  login: (payload, opts) => request('/auth/login', { method: 'POST', body: payload, ...opts }),
  logout: (opts) => request('/auth/logout', { method: 'POST', ...opts }),

  // ── workspaces ─────────────────────────────────────────────
  templates: (opts) => request('/workspaces/templates', opts).then((d) => d.templates),
  workspaces: (opts) => request('/workspaces', opts).then((d) => d.workspaces),
  createWorkspace: (payload, opts) => request('/workspaces', { method: 'POST', body: payload, ...opts }),
  workspace: (id, opts) => request(`/workspaces/${encodeURIComponent(id)}`, opts),
  updateWorkspace: (id, payload, opts) => request(`/workspaces/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload, ...opts }),
  deleteWorkspace: (id, opts) => request(`/workspaces/${encodeURIComponent(id)}`, { method: 'DELETE', ...opts }),
  readFile: (id, path, opts) => request(`/workspaces/${encodeURIComponent(id)}/files?path=${encodeURIComponent(path)}`, opts),
  saveFile: (id, payload, opts) => request(`/workspaces/${encodeURIComponent(id)}/files`, { method: 'PUT', body: payload, ...opts }),
  createFolder: (id, path, opts) => request(`/workspaces/${encodeURIComponent(id)}/folders`, { method: 'POST', body: { path }, ...opts }),
  movePath: (id, payload, opts) => request(`/workspaces/${encodeURIComponent(id)}/files/move`, { method: 'POST', body: payload, ...opts }),
  deletePath: (id, path, opts) => request(`/workspaces/${encodeURIComponent(id)}/files?path=${encodeURIComponent(path)}`, { method: 'DELETE', ...opts }),
  runWorkspace: (id, payload, opts) => request(`/workspaces/${encodeURIComponent(id)}/run`, { method: 'POST', body: payload, ...opts }),
  lintWorkspace: (id, payload, opts) => request(`/workspaces/${encodeURIComponent(id)}/lint`, { method: 'POST', body: payload, ...opts }),
  logoutAll: (opts) => request('/auth/logout-all', { method: 'POST', ...opts }),

  // ── sharing ────────────────────────────────────────────────
  workspaceShares: (id, opts) => request(`/workspaces/${encodeURIComponent(id)}/shares`, opts),
  shareWorkspace: (id, payload, opts) => request(`/workspaces/${encodeURIComponent(id)}/shares`, { method: 'POST', body: payload, ...opts }),
  unshareWorkspace: (id, userId, opts) => request(`/workspaces/${encodeURIComponent(id)}/shares/${encodeURIComponent(userId)}`, { method: 'DELETE', ...opts }),
  leaveWorkspace: (id, opts) => request(`/workspaces/${encodeURIComponent(id)}/leave`, { method: 'POST', body: {}, ...opts }),
  createShareLink: (id, role, opts) => request(`/workspaces/${encodeURIComponent(id)}/share-links`, { method: 'POST', body: { role }, ...opts }),
  revokeShareLink: (id, token, opts) => request(`/workspaces/${encodeURIComponent(id)}/share-links/${encodeURIComponent(token)}`, { method: 'DELETE', ...opts }),
  inspectShareLink: (token, opts) => request(`/workspaces/join/${encodeURIComponent(token)}`, opts),
  joinShareLink: (token, opts) => request(`/workspaces/join/${encodeURIComponent(token)}`, { method: 'POST', body: {}, ...opts }),

  // ── AI assistant ───────────────────────────────────────────
  aiPresets: (opts) => request('/ai/presets', opts).then((d) => d.presets),
  aiSettings: (opts) => request('/ai/settings', opts),
  saveAiSettings: (payload, opts) => request('/ai/settings', { method: 'PUT', body: payload, ...opts }),
  clearAiKey: (opts) => request('/ai/settings/key', { method: 'DELETE', ...opts }),
  aiTest: (opts) => request('/ai/test', { method: 'POST', body: {}, ...opts }),
  aiChat: (payload, opts) => request('/ai/chat', { method: 'POST', body: payload, ...opts }),
  aiComplete: (payload, opts) => request('/ai/complete', { method: 'POST', body: payload, ...opts }),
};
