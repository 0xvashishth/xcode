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
        return jsonResponse({ quizzes: [3] });
      }),
    );
    await expect(api.languages()).resolves.toEqual([1]);
    await expect(api.attempts('c', 5)).resolves.toEqual([2]);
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
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/api/quizzes/c%2B%2B',
      '/api/quizzes/c%2B%2B/submit',
      '/api/snippets/ab%2Fcd',
      '/api/snippets',
      '/api/lint',
      '/api/stats',
    ]);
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
