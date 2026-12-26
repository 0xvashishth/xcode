import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, mockFetch, SAMPLE_QUIZZES, SAMPLE_QUIZ, SAMPLE_LANGUAGES, SAMPLE_USER } from '../test/utils.jsx';
import { Landing } from './Landing.jsx';
import { Quizzes } from './Quizzes.jsx';
import { Quiz } from './Quiz.jsx';
import { Playground } from './Playground.jsx';
import { NotFound } from './NotFound.jsx';
import App from '../App.jsx';
import { __test as monacoReact } from '@monaco-editor/react';

const baseRoutes = {
  '/quizzes': { quizzes: SAMPLE_QUIZZES },
  '/stats': { quizzes: 2, questions: 3, attempts: 1, executions: 4 },
  '/languages': { languages: SAMPLE_LANGUAGES },
};

describe('Landing page', () => {
  it('loads quizzes, stats and runtimes from the API', async () => {
    mockFetch(baseRoutes);
    renderWithProviders(<Landing />);
    expect(await screen.findByTestId('quiz-card-python')).toBeInTheDocument();
    expect(screen.getAllByText('offline').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('degrades gracefully when the API is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('down'); }));
    const { container } = renderWithProviders(<Landing />);
    await waitFor(() => expect(container.querySelectorAll('.quiz-skeleton')).toHaveLength(0));
    expect(screen.queryByTestId('quiz-card-python')).toBeNull();
    expect(screen.getByText('Quiz questions')).toBeInTheDocument();
  });
});

describe('Quizzes page', () => {
  it('lists quizzes', async () => {
    mockFetch(baseRoutes);
    renderWithProviders(<Quizzes />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading quizzes');
    expect(await screen.findByTestId('quiz-card-c')).toBeInTheDocument();
    expect(screen.getByTestId('quiz-card-python')).toBeInTheDocument();
  });

  it('shows an error with retry', async () => {
    let calls = 0;
    mockFetch({
      '/quizzes': () => {
        calls += 1;
        return calls === 1 ? { __status: 500, error: 'DB exploded' } : { quizzes: SAMPLE_QUIZZES };
      },
    });
    renderWithProviders(<Quizzes />);
    expect(await screen.findByRole('alert')).toHaveTextContent('DB exploded');
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByTestId('quiz-card-c')).toBeInTheDocument();
  });
});

describe('Quiz page', () => {
  function quizRoutes(overrides = {}) {
    const attempts = [];
    return mockFetch({
      '/quizzes/python': SAMPLE_QUIZ,
      '/quizzes/python/attempts?limit=10': () => ({ attempts }),
      'POST /quizzes/python/submit': (init) => {
        const body = JSON.parse(init.body);
        const correct = { 11: 'print', 12: '.py' };
        const results = SAMPLE_QUIZ.questions.map((q) => ({
          questionId: q.id,
          given: body.answers[q.id] ?? null,
          correctAnswer: correct[q.id],
          correct: body.answers[q.id] === correct[q.id],
        }));
        const score = results.filter((r) => r.correct).length;
        const attempt = { id: attempts.length + 1, player: body.player || 'Anonymous', score, total: 2, percentage: score * 50, createdAt: '2024-01-01T00:00:00Z' };
        attempts.push(attempt);
        return { attemptId: attempt.id, quiz: 'python', player: attempt.player, score, total: 2, percentage: score * 50, results };
      },
      '/quizzes/missing': { __status: 404, error: 'Quiz "missing" not found' },
      ...overrides,
    });
  }

  it('plays through a quiz, grades it and updates the leaderboard', async () => {
    const fetchMock = quizRoutes();
    renderWithProviders(<Quiz />, { route: '/quizzes/python', path: '/quizzes/:slug' });
    expect(await screen.findByText('What prints?')).toBeInTheDocument();
    expect(screen.getByText('Question 1 of 2')).toBeInTheDocument();
    expect(screen.getByText(/No attempts yet/)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Your name/), 'Grace');
    expect(screen.getByText('Previous').closest('button')).toBeDisabled();

    await user.click(screen.getByText('print'));
    expect(await screen.findByText('File extension?')).toBeInTheDocument();
    expect(screen.getByText('Question 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');

    // go back and forward again
    await user.click(screen.getByText('Previous'));
    expect(await screen.findByText('What prints?')).toBeInTheDocument();
    expect(screen.getByText('print').closest('button')).toHaveClass('selected');
    await user.click(screen.getByText('print'));
    await user.click(await screen.findByText('.js'));

    const score = await screen.findByTestId('score-card');
    expect(within(score).getByText(/You scored 1 \/ 2/)).toBeInTheDocument();
    expect(within(score).getByText(/Nice work, Grace/)).toBeInTheDocument();
    const submitCall = fetchMock.mock.calls.find((c) => c[0].endsWith('/submit'));
    expect(JSON.parse(submitCall[1].body)).toEqual({ answers: { 11: 'print', 12: '.js' }, player: 'Grace' });
    expect(JSON.parse(window.localStorage.getItem('xcode:player'))).toBe('Grace');

    const board = screen.getByLabelText('Leaderboard');
    expect(await within(board).findByText('Grace')).toBeInTheDocument();
    expect(within(board).getByText('Grace').closest('li')).toHaveClass('me');

    await user.click(screen.getByText(/Play again/));
    expect(await screen.findByText('What prints?')).toBeInTheDocument();
    expect(screen.queryByTestId('score-card')).toBeNull();
  });

  it('shows a not-found state for unknown quizzes', async () => {
    quizRoutes();
    renderWithProviders(<Quiz />, { route: '/quizzes/missing', path: '/quizzes/:slug' });
    expect(await screen.findByText('Quiz not found')).toBeInTheDocument();
    expect(screen.queryByText('Try again')).toBeNull();
    expect(screen.getByRole('link', { name: /Back to quizzes/ })).toHaveAttribute('href', '/quizzes');
  });

  it('shows a retryable error for server failures', async () => {
    quizRoutes({ '/quizzes/python': { __status: 500, error: 'boom' } });
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    renderWithProviders(<Quiz />, { route: '/quizzes/python', path: '/quizzes/:slug' });
    expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Try again'));
    expect(reload).toHaveBeenCalled();
  });

  it('surfaces grading failures', async () => {
    quizRoutes({ 'POST /quizzes/python/submit': { __status: 500, error: 'grading down' } });
    renderWithProviders(<Quiz />, { route: '/quizzes/python', path: '/quizzes/:slug' });
    fireEvent.click(await screen.findByText('print'));
    fireEvent.click(await screen.findByText('.py'));
    expect(await screen.findByRole('alert')).toHaveTextContent('grading down');
  });
});

describe('Playground page', () => {
  function playgroundRoutes(overrides = {}) {
    return mockFetch({
      '/languages': { languages: SAMPLE_LANGUAGES },
      'POST /execute': (init) => {
        const body = JSON.parse(init.body);
        return { language: body.language, phase: 'run', ok: true, stdout: `ran ${body.language} with ${body.stdin}`, stderr: '', exitCode: 0, durationMs: 8 };
      },
      'POST /lint': (init) => {
        const body = JSON.parse(init.body);
        return {
          language: body.language,
          supported: body.language !== 'lua',
          diagnostics: body.code.includes('oops') ? [{ line: 1, column: 1, severity: 'error', message: 'unexpected oops', source: 'fake' }] : [],
        };
      },
      'POST /snippets': (init) => ({ id: 'abc12345', ...JSON.parse(init.body), createdAt: 'now' }),
      '/snippets/abc12345': { id: 'abc12345', language: 'c', code: 'int main(){}', stdin: 'shared-in', title: 'Shared', createdAt: 'now' },
      '/snippets/nope': { __status: 404, error: 'Snippet "nope" not found' },
      ...overrides,
    });
  }

  const renderPlayground = (route = '/playground') =>
    renderWithProviders(<Playground />, { route, path: '/playground/:snippetId?' });

  const languageSelect = () => screen.getByLabelText('Language');
  const runButton = () => screen.getByRole('button', { name: /^Run/ });

  it('runs code with stdin and shows the output', async () => {
    const fetchMock = playgroundRoutes();
    renderPlayground();
    await waitFor(() => expect(languageSelect().value).toBe('python'));
    fireEvent.change(screen.getByLabelText('Standard input'), { target: { value: 'data' } });
    fireEvent.click(runButton());
    expect(await screen.findByText('ran python with data')).toBeInTheDocument();
    expect(screen.getByText('Exit 0')).toBeInTheDocument();
    const body = JSON.parse(fetchMock.mock.calls.find((c) => c[0] === '/api/execute')[1].body);
    expect(body.language).toBe('python');
    expect(body.code).toContain('fib');
  });

  it('runs via Ctrl+Enter and shows execution errors', async () => {
    playgroundRoutes({ 'POST /execute': { __status: 503, error: 'runtime missing' } });
    renderPlayground();
    await waitFor(() => expect(languageSelect()).toBeInTheDocument());
    fireEvent.keyDown(screen.getByTestId('monaco-editor'), { key: 'Enter', ctrlKey: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('runtime missing');
  });

  it('switches languages, keeps drafts per language, and persists editor settings', async () => {
    playgroundRoutes();
    renderPlayground();
    await waitFor(() => expect(languageSelect()).toBeInTheDocument());
    fireEvent.change(screen.getByTestId('monaco-editor'), { target: { value: 'print("edited")' } });
    fireEvent.change(languageSelect(), { target: { value: 'cpp' } });
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-language', 'cpp');
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-path', 'cpp/main.cpp');
    expect(screen.getByTestId('monaco-editor').value).toContain('#include <iostream>');
    fireEvent.change(languageSelect(), { target: { value: 'python' } });
    expect(screen.getByTestId('monaco-editor').value).toBe('print("edited")');
    fireEvent.change(languageSelect(), { target: { value: 'python' } }); // no-op

    fireEvent.click(screen.getByLabelText('Editor settings'));
    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'monokai' } });
    fireEvent.change(screen.getByLabelText('Font size'), { target: { value: '20' } });
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-theme', 'monokai');
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-fontsize', '20');
    expect(JSON.parse(window.localStorage.getItem('xcode:editor')).theme).toBe('monokai');
    fireEvent.click(screen.getByText('Reset to defaults'));
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-theme', 'xcode-dark');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByLabelText('Theme')).toBeNull();

    fireEvent.click(screen.getByLabelText('Keyboard shortcuts'));
    expect(screen.getByText('Run program')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText('Run program')).toBeNull();

    fireEvent.click(screen.getByLabelText('Reset code'));
    expect(screen.getByTestId('monaco-editor').value).toContain('fib');
  });

  it('shows server diagnostics in the problems tab and jumps to them', async () => {
    playgroundRoutes();
    renderPlayground();
    await waitFor(() => expect(languageSelect()).toBeInTheDocument());
    fireEvent.change(languageSelect(), { target: { value: 'c' } });
    fireEvent.change(screen.getByTestId('monaco-editor'), { target: { value: 'int oops' } });
    expect(await screen.findByText('1 error', {}, { timeout: 3000 })).toBeInTheDocument();
    fireEvent.click(screen.getByText('1 error'));
    expect(screen.getByRole('tab', { name: /Problems/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByText('unexpected oops'));
    expect(monacoReact.lastEditor.revealLineInCenter).toHaveBeenCalledWith(1);
    fireEvent.click(screen.getByTitle('Show problems'));
    fireEvent.click(screen.getByRole('tab', { name: 'Output' }));
    expect(screen.getByRole('tab', { name: 'Output' })).toHaveAttribute('aria-selected', 'true');
  });

  it('reports unsupported diagnostics and offline runtimes', async () => {
    playgroundRoutes();
    renderPlayground();
    await waitFor(() => expect(languageSelect()).toBeInTheDocument());
    fireEvent.change(languageSelect(), { target: { value: 'lua' } });
    fireEvent.click(screen.getByRole('tab', { name: /Problems/ }));
    expect(screen.getByText(/not available for this language/)).toBeInTheDocument();

    fireEvent.change(languageSelect(), { target: { value: 'go' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Go runtime is not installed/);
    expect(runButton()).toBeDisabled();
    expect(screen.getByText('runtime offline')).toBeInTheDocument();
    expect(screen.getByText('Go (offline)')).toBeInTheDocument();
  });

  it('uses editor actions from the toolbar and copies / downloads code', async () => {
    playgroundRoutes();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    const createObjectURL = vi.fn(() => 'blob:x');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderPlayground();
    await waitFor(() => expect(languageSelect()).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText('Format document'));
    fireEvent.click(screen.getByLabelText('Find and replace'));
    fireEvent.click(screen.getByLabelText('Command palette'));
    expect(monacoReact.lastEditor.getAction).toHaveBeenCalledWith('editor.action.formatDocument');
    expect(monacoReact.lastEditor.getAction).toHaveBeenCalledWith('actions.find');
    expect(monacoReact.lastEditor.getAction).toHaveBeenCalledWith('editor.action.quickCommand');

    fireEvent.click(screen.getByLabelText('Copy code'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('fib')));
    expect(await screen.findByText('Code copied')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Download file'));
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(await screen.findByText('Downloaded main.py')).toBeInTheDocument();
    click.mockRestore();
  });

  it('shares a snippet (button and Ctrl+S) and copies the link', async () => {
    playgroundRoutes();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    renderPlayground();
    await waitFor(() => expect(languageSelect()).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Snippet title'), { target: { value: 'My snippet' } });
    fireEvent.keyDown(screen.getByTestId('monaco-editor'), { key: 's', ctrlKey: true });
    expect(await screen.findByRole('status')).toHaveTextContent(/abc12345/);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/playground/abc12345'));
    expect(screen.getAllByRole('status').some((el) => el.textContent.includes('copied'))).toBe(true);
    fireEvent.click(screen.getByText('Copy'));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
  });

  it('falls back gracefully when the clipboard is unavailable or sharing fails', async () => {
    playgroundRoutes();
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: undefined });
    renderPlayground();
    await waitFor(() => expect(languageSelect()).toBeInTheDocument());
    fireEvent.click(screen.getByText('Share'));
    await waitFor(() => expect(screen.getAllByRole('status').some((el) => el.textContent.includes('Share link ready'))).toBe(true));

    playgroundRoutes({ 'POST /snippets': { __status: 400, error: 'code too large' } });
    fireEvent.click(screen.getByText('Share'));
    await waitFor(() => expect(screen.getAllByRole('status').some((el) => el.textContent.includes('code too large'))).toBe(true));
  });

  it('loads a shared snippet from the URL', async () => {
    playgroundRoutes();
    renderPlayground('/playground/abc12345');
    await waitFor(() => expect(screen.getByTestId('monaco-editor').value).toBe('int main(){}'));
    expect(languageSelect().value).toBe('c');
    expect(screen.getByLabelText('Standard input').value).toBe('shared-in');
    expect(screen.getByLabelText('Snippet title').value).toBe('Shared');
    expect(screen.getByRole('status')).toHaveTextContent('abc12345');
  });

  it('redirects to the plain playground for unknown snippets', async () => {
    playgroundRoutes();
    renderPlayground('/playground/nope');
    await waitFor(() => expect(screen.getAllByRole('status').some((el) => el.textContent.includes('not found'))).toBe(true));
  });

  it('opens the AI assistant with the editor context and applies replies', async () => {
    const fetchMock = playgroundRoutes({
      '/ai/settings': { configured: true, enabled: true, inlineCompletions: true, model: 'm' },
      'POST /ai/chat': { message: { role: 'assistant', content: 'Try this:\n```python\nprint("from ai")\n```' } },
      'POST /ai/complete': { completion: 'ghost' },
    });
    renderWithProviders(<Playground />, { route: '/playground', path: '/playground/:snippetId?', user: SAMPLE_USER });
    await waitFor(() => expect(languageSelect()).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /AI/ }));
    expect(screen.getByTestId('ai-panel')).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('xcode:assistant'))).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Explain' }));
    expect(await screen.findByText('Try this:')).toBeInTheDocument();
    const body = JSON.parse(fetchMock.mock.calls.find((c) => c[0] === '/api/ai/chat')[1].body);
    expect(body.context).toMatchObject({ language: 'python', path: 'main.py', selection: 'def', diagnostics: [] });
    expect(body.context.code).toContain('fib');
    fireEvent.click(screen.getByText('Insert'));
    expect(monacoReact.lastEditor.executeEdits).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Replace file'));
    expect(screen.getByTestId('monaco-editor').value).toBe('print("from ai")');
    // inline completions are wired to the API when enabled in settings
    const { provideInlineCompletions } = await import('../lib/monaco/inlineCompletions.js');
    const { resetInlineCompletions } = await import('../lib/monaco/inlineCompletions.js');
    const result = await provideInlineCompletions(monacoReact.lastMonaco, monacoReact.lastEditor.getModel(), { lineNumber: 2, column: 5 }, { isCancellationRequested: false, onCancellationRequested: () => {} });
    expect(result.items[0].insertText).toBe('ghost');
    expect(JSON.parse(fetchMock.mock.calls.find((c) => c[0] === '/api/ai/complete')[1].body)).toMatchObject({ language: 'python', path: 'main.py' });
    resetInlineCompletions();
    fireEvent.click(screen.getByLabelText('Close assistant'));
    expect(screen.queryByTestId('ai-panel')).toBeNull();
  });

  it('toggles fullscreen', async () => {
    playgroundRoutes();
    const requestFullscreen = vi.fn();
    const exitFullscreen = vi.fn();
    Element.prototype.requestFullscreen = requestFullscreen;
    document.exitFullscreen = exitFullscreen;
    renderPlayground();
    await waitFor(() => expect(languageSelect()).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText('Toggle fullscreen'));
    expect(requestFullscreen).toHaveBeenCalled();
    Object.defineProperty(document, 'fullscreenElement', { value: document.body, configurable: true });
    fireEvent.click(screen.getByLabelText('Toggle fullscreen'));
    expect(exitFullscreen).toHaveBeenCalled();
    Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
  });
});

describe('NotFound & App', () => {
  it('renders the 404 page', () => {
    renderWithProviders(<NotFound />);
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back home' })).toHaveAttribute('href', '/');
  });

  it('routes between pages and opens the contact modal', async () => {
    mockFetch(baseRoutes);
    renderWithProviders(<App />, { route: '/nowhere' });
    expect(screen.getByText('404')).toBeInTheDocument();
    const nav = screen.getByLabelText('Primary');
    fireEvent.click(within(nav).getByRole('link', { name: 'Quizzes' }));
    expect(await screen.findByTestId('quiz-card-c')).toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalled();
    fireEvent.click(screen.getAllByText('Contact')[0]);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Cancel'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('scrolls to anchors and lazy-loads the playground', async () => {
    mockFetch(baseRoutes);
    renderWithProviders(<App />, { route: '/' });
    await screen.findByTestId('quiz-card-c');
    const nav = screen.getByLabelText('Primary');
    fireEvent.click(within(nav).getByRole('link', { name: 'Features' }));
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    fireEvent.click(within(nav).getByRole('link', { name: 'Playground' }));
    expect(await screen.findByLabelText('Language', {}, { timeout: 15000 })).toBeInTheDocument();
  });
});
