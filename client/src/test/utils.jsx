import { render } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ToastProvider } from '../hooks/useToast.jsx';
import { AuthProvider } from '../lib/auth.jsx';

/**
 * Render a component inside the router + toast + auth providers.
 * `user`: null (anonymous, default), a user object (signed in), or 'fetch' to resolve /auth/me.
 */
export function renderWithProviders(ui, { route = '/', path, user = null, ...options } = {}) {
  const content = path ? (
    <Routes>
      <Route path={path} element={ui} />
      <Route path="*" element={<div data-testid="route-fallback">fallback</div>} />
    </Routes>
  ) : (
    ui
  );
  const Wrapper = ({ children }) => (
    <MemoryRouter initialEntries={[route]}>
      <ToastProvider>
        <AuthProvider initialUser={user === 'fetch' ? undefined : user}>{children}</AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
  return render(content, { wrapper: Wrapper, ...options });
}

/** Build a fetch mock from a route table. Keys are "METHOD /path" or "/path". */
export function mockFetch(routes) {
  const fn = vi.fn(async (url, init = {}) => {
    const method = (init.method ?? 'GET').toUpperCase();
    const path = String(url).replace(/^\/api/, '');
    const handler = routes[`${method} ${path}`] ?? routes[path];
    if (!handler) {
      return jsonResponse({ error: `Route ${method} ${path} not found` }, 404);
    }
    const result = typeof handler === 'function' ? await handler(init, path) : handler;
    if (result instanceof Response) return result;
    return jsonResponse(result, result?.__status ?? 200);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

export function jsonResponse(body, status = 200) {
  const text = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  };
}

export const SAMPLE_QUIZZES = [
  { id: 1, slug: 'python', title: 'Python', description: 'Py basics', icon: 'python', accent: '#3b82f6', questionCount: 2, attemptCount: 0, averageScore: null },
  { id: 2, slug: 'c', title: 'C Language', description: 'C basics', icon: 'c', accent: '#06b6d4', questionCount: 1, attemptCount: 3, averageScore: 66 },
];

export const SAMPLE_QUIZ = {
  ...SAMPLE_QUIZZES[0],
  questions: [
    { id: 11, text: 'What prints?', choices: ['print', 'echo', 'say', 'log'] },
    { id: 12, text: 'File extension?', choices: ['.py', '.js', '.c', '.rb'] },
  ],
};

export const SAMPLE_LANGUAGES = [
  { id: 'c', label: 'C', extension: 'c', filename: 'main.c', compiled: true, lint: true, available: true },
  { id: 'cpp', label: 'C++', extension: 'cpp', filename: 'main.cpp', compiled: true, lint: true, available: true },
  { id: 'python', label: 'Python', extension: 'py', filename: 'main.py', compiled: false, lint: true, available: true },
  { id: 'javascript', label: 'JavaScript', extension: 'js', filename: 'main.js', compiled: false, lint: true, available: true },
  { id: 'typescript', label: 'TypeScript', extension: 'ts', filename: 'main.ts', compiled: false, lint: true, available: true },
  { id: 'php', label: 'PHP', extension: 'php', filename: 'main.php', compiled: false, lint: true, available: false },
  { id: 'java', label: 'Java', extension: 'java', filename: 'Main.java', compiled: true, lint: true, available: true },
  { id: 'go', label: 'Go', extension: 'go', filename: 'main.go', compiled: true, lint: true, available: false },
  { id: 'lua', label: 'Lua', extension: 'lua', filename: 'main.lua', compiled: false, lint: false, available: true },
];

export const SAMPLE_USER = { id: 1, username: 'grace', email: 'grace@example.com', createdAt: '2024-01-01T00:00:00Z' };

export const SAMPLE_WORKSPACE = {
  id: 7,
  name: 'Demo project',
  entry: 'main.py',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-02T00:00:00Z',
  fileCount: 3,
  role: 'owner',
  shared: false,
  files: [
    { path: 'main.py', kind: 'file', size: 40, updatedAt: '2024-01-02T00:00:00Z' },
    { path: 'utils', kind: 'folder', size: 0, updatedAt: '2024-01-02T00:00:00Z' },
    { path: 'utils/__init__.py', kind: 'file', size: 0, updatedAt: '2024-01-02T00:00:00Z' },
    { path: 'utils/helpers.py', kind: 'file', size: 20, updatedAt: '2024-01-02T00:00:00Z' },
    { path: 'notes.txt', kind: 'file', size: 5, updatedAt: '2024-01-02T00:00:00Z' },
  ],
  tree: [
    {
      path: 'utils',
      name: 'utils',
      kind: 'folder',
      children: [
        { path: 'utils/__init__.py', name: '__init__.py', kind: 'file', size: 0 },
        { path: 'utils/helpers.py', name: 'helpers.py', kind: 'file', size: 20 },
      ],
    },
    { path: 'main.py', name: 'main.py', kind: 'file', size: 40 },
    { path: 'notes.txt', name: 'notes.txt', kind: 'file', size: 5 },
  ],
};

export const SAMPLE_FILES = {
  'main.py': 'from utils.helpers import add\nprint(add(1, 2))\n',
  'utils/__init__.py': '',
  'utils/helpers.py': 'def add(a, b):\n    return a + b\n',
  'notes.txt': 'hello',
};
