import { describe, it, expect, vi } from 'vitest';
import { api, request, ApiError, API_BASE } from './api.js';
import { jsonResponse } from '../test/utils.jsx';

describe('api client', () => {
  it('uses /api as the default base', () => {
    expect(API_BASE).toBe('/api');
  });

  it('performs GET requests and parses JSON', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.health()).resolves.toEqual({ status: 'ok' });
    expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.objectContaining({ method: 'GET' }));
    expect(fetchMock.mock.calls[0][1].headers).toBeUndefined();
  });

  it('sends JSON bodies for POST requests', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    await api.execute({ language: 'c', code: 'x' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/execute');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual({ language: 'c', code: 'x' });
  });

  it('unwraps list endpoints', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (url.includes('languages')) return jsonResponse({ languages: [1] });
        if (url.includes('attempts')) return jsonResponse({ attempts: [2] });
        if (url.includes('templates')) return jsonResponse({ templates: [4] });
        if (url.includes('workspaces')) return jsonResponse({ workspaces: [5] });
        if (url.includes('auth/me')) return jsonResponse({ user: { id: 6 } });
        if (url.includes('ai/presets')) return jsonResponse({ presets: [7] });
        return jsonResponse({ quizzes: [3] });
      }),
    );
    await expect(api.languages()).resolves.toEqual([1]);
    await expect(api.attempts('c', 5)).resolves.toEqual([2]);
    await expect(api.templates()).resolves.toEqual([4]);
    await expect(api.workspaces()).resolves.toEqual([5]);
    await expect(api.me()).resolves.toEqual({ id: 6 });
    await expect(api.aiPresets()).resolves.toEqual([7]);
    await expect(api.quizzes()).resolves.toEqual([3]);
    expect(fetch).toHaveBeenLastCalledWith('/api/quizzes', expect.anything());
    await api.attempts('a b');
    expect(fetch).toHaveBeenLastCalledWith('/api/quizzes/a%20b/attempts?limit=10', expect.anything());
  });

  it('encodes path parameters', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    await api.quiz('c++');
    await api.submitQuiz('c++', { answers: {} });
    await api.snippet('ab/cd');
    await api.saveSnippet({ language: 'c', code: 'x' });
    await api.lint({ language: 'c', code: 'x' });
    await api.stats();
    await api.workspace(7);
    await api.updateWorkspace(7, { name: 'n' });
    await api.deleteWorkspace(7);
    await api.readFile(7, 'a b/c.py');
    await api.saveFile(7, { path: 'x', content: '' });
    await api.createFolder(7, 'd');
    await api.movePath(7, { from: 'a', to: 'b' });
    await api.deletePath(7, 'd/e');
    await api.runWorkspace(7, { entry: 'x' });
    await api.lintWorkspace(7, { path: 'x' });
    await api.createWorkspace({ name: 'n' });
    await api.signup({});
    await api.login({});
    await api.logout();
    await api.logoutAll();
    await api.aiSettings();
    await api.saveAiSettings({ model: 'm' });
    await api.clearAiKey();
    await api.aiTest();
    await api.aiChat({ messages: [] });
    await api.aiComplete({ prefix: 'x' });
    await api.workspaceShares(7);
    await api.shareWorkspace(7, { user: 'bob', role: 'viewer' });
    await api.unshareWorkspace(7, 2);
    await api.leaveWorkspace(7);
    await api.createShareLink(7, 'editor');
    await api.revokeShareLink(7, 'tok');
    await api.inspectShareLink('tok');
    await api.joinShareLink('tok');
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/api/quizzes/c%2B%2B',
      '/api/quizzes/c%2B%2B/submit',
      '/api/snippets/ab%2Fcd',
      '/api/snippets',
      '/api/lint',
      '/api/stats',
      '/api/workspaces/7',
      '/api/workspaces/7',
      '/api/workspaces/7',
      '/api/workspaces/7/files?path=a%20b%2Fc.py',
      '/api/workspaces/7/files',
      '/api/workspaces/7/folders',
      '/api/workspaces/7/files/move',
      '/api/workspaces/7/files?path=d%2Fe',
      '/api/workspaces/7/run',
      '/api/workspaces/7/lint',
      '/api/workspaces',
      '/api/auth/signup',
      '/api/auth/login',
      '/api/auth/logout',
      '/api/auth/logout-all',
      '/api/ai/settings',
      '/api/ai/settings',
      '/api/ai/settings/key',
      '/api/ai/test',
      '/api/ai/chat',
      '/api/ai/complete',
      '/api/workspaces/7/shares',
      '/api/workspaces/7/shares',
      '/api/workspaces/7/shares/2',
      '/api/workspaces/7/leave',
      '/api/workspaces/7/share-links',
      '/api/workspaces/7/share-links/tok',
      '/api/workspaces/join/tok',
      '/api/workspaces/join/tok',
    ]);
    const calls = fetchMock.mock.calls;
    expect(calls.find((c) => c[0] === '/api/workspaces/7/shares/2')[1].method).toBe('DELETE');
    expect(JSON.parse(calls.find((c) => c[0] === '/api/workspaces/7/share-links')[1].body)).toEqual({ role: 'editor' });
    expect(calls.find((c) => c[0] === '/api/workspaces/7/share-links/tok')[1].method).toBe('DELETE');
    expect(calls.filter((c) => c[0] === '/api/workspaces/join/tok').map((c) => c[1].method)).toEqual(['GET', 'POST']);
    expect(fetchMock.mock.calls[22][1].method).toBe('PUT');
    expect(fetchMock.mock.calls[23][1].method).toBe('DELETE');
    expect(fetchMock.mock.calls[7][1].method).toBe('PATCH');
    expect(fetchMock.mock.calls[8][1].method).toBe('DELETE');
    expect(fetchMock.mock.calls[10][1].method).toBe('PUT');
    expect(JSON.parse(fetchMock.mock.calls[11][1].body)).toEqual({ path: 'd' });
  });

  it('throws ApiError with server message and details', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: 'Validation failed', details: { name: 'x' } }, 400)));
    const error = await request('/snippets', { method: 'POST', body: {} }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.message).toBe('Validation failed');
    expect(error.details).toEqual({ name: 'x' });
  });

  it('falls back to a generic message for non-JSON error bodies', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 502, text: async () => 'Bad gateway' })));
    const error = await request('/x').catch((e) => e);
    expect(error.message).toBe('Bad gateway');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, text: async () => '' })));
    const empty = await request('/x').catch((e) => e);
    expect(empty.message).toBe('Request failed (500)');
  });

  it('returns null for empty successful bodies', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 204, text: async () => '' })));
    await expect(request('/x')).resolves.toBeNull();
  });

  it('wraps network failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const error = await request('/x').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(error.message).toMatch(/Unable to reach/);
  });

  it('re-throws abort errors untouched', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn(async () => { throw abort; }));
    await expect(request('/x')).rejects.toBe(abort);
  });
});
