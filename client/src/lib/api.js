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
  quizzes: (opts) => request('/quizzes', opts).then((d) => d.quizzes),
  quiz: (slug, opts) => request(`/quizzes/${encodeURIComponent(slug)}`, opts),
  submitQuiz: (slug, payload, opts) =>
    request(`/quizzes/${encodeURIComponent(slug)}/submit`, { method: 'POST', body: payload, ...opts }),
  attempts: (slug, limit = 10, opts) =>
    request(`/quizzes/${encodeURIComponent(slug)}/attempts?limit=${limit}`, opts).then((d) => d.attempts),
  stats: (opts) => request('/stats', opts),
  contact: (payload, opts) => request('/contact', { method: 'POST', body: payload, ...opts }),
  saveSnippet: (payload, opts) => request('/snippets', { method: 'POST', body: payload, ...opts }),
  snippet: (id, opts) => request(`/snippets/${encodeURIComponent(id)}`, opts),
};
