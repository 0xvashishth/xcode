import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, mockFetch, SAMPLE_QUIZZES, SAMPLE_QUIZ, SAMPLE_LANGUAGES } from '../test/utils.jsx';
import { Landing } from './Landing.jsx';
import { Quizzes } from './Quizzes.jsx';
import { Quiz } from './Quiz.jsx';
import { Playground } from './Playground.jsx';
import { NotFound } from './NotFound.jsx';
import App from '../App.jsx';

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
      'POST /snippets': (init) => ({ id: 'abc12345', ...JSON.parse(init.body), createdAt: 'now' }),
      '/snippets/abc12345': { id: 'abc12345', language: 'c', code: 'int main(){}', stdin: 'shared-in', title: 'Shared', createdAt: 'now' },
      '/snippets/nope': { __status: 404, error: 'Snippet "nope" not found' },
      ...overrides,
    });
  }

  it('runs code with stdin and shows the output', async () => {
    const fetchMock = playgroundRoutes();
    renderWithProviders(<Playground />, { route: '/playground', path: '/playground' });
    await screen.findByRole('tab', { name: 'C' });
    expect(screen.getByRole('tab', { name: 'Python' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.change(screen.getByLabelText('Standard input'), { target: { value: 'data' } });
    fireEvent.click(screen.getByRole('button', { name: /^Run/ }));
    expect(await screen.findByText('ran python with data')).toBeInTheDocument();
    expect(screen.getByText('Exit 0')).toBeInTheDocument();
    const body = JSON.parse(fetchMock.mock.calls.find((c) => c[0] === '/api/execute')[1].body);
    expect(body.language).toBe('python');
    expect(body.code).toContain('fib');
  });

  it('runs via Ctrl+Enter and shows execution errors', async () => {
    playgroundRoutes({ 'POST /execute': { __status: 503, error: 'runtime missing' } });
    renderWithProviders(<Playground />, { route: '/playground', path: '/playground' });
    await screen.findByRole('tab', { name: 'C' });
    fireEvent.keyDown(screen.getByTestId('ace-editor'), { key: 'Enter', ctrlKey: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('runtime missing');
  });

  it('switches languages, keeps drafts per language, and persists preferences', async () => {
    playgroundRoutes();
    renderWithProviders(<Playground />, { route: '/playground', path: '/playground' });
    await screen.findByRole('tab', { name: 'C' });
    const editor = screen.getByTestId('ace-editor');
    fireEvent.change(editor, { target: { value: 'print("edited")' } });
    fireEvent.click(screen.getByRole('tab', { name: 'C++' }));
    expect(screen.getByTestId('ace-editor')).toHaveAttribute('data-mode', 'c_cpp');
    expect(screen.getByTestId('ace-editor').value).toContain('#include <iostream>');
    fireEvent.click(screen.getByRole('tab', { name: 'Python' }));
    expect(screen.getByTestId('ace-editor').value).toBe('print("edited")');
    fireEvent.click(screen.getByRole('tab', { name: 'Python' })); // no-op re-click

    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'monokai' } });
    fireEvent.change(screen.getByLabelText('Font'), { target: { value: '20' } });
    expect(screen.getByTestId('ace-editor')).toHaveAttribute('data-theme', 'monokai');
    expect(screen.getByTestId('ace-editor')).toHaveAttribute('data-fontsize', '20');
    expect(JSON.parse(window.localStorage.getItem('xcode:theme'))).toBe('monokai');
    expect(JSON.parse(window.localStorage.getItem('xcode:language'))).toBe('python');

    fireEvent.click(screen.getByLabelText('Reset code'));
    expect(screen.getByTestId('ace-editor').value).toContain('fib');
  });

  it('disables running for unavailable runtimes', async () => {
    playgroundRoutes();
    renderWithProviders(<Playground />, { route: '/playground', path: '/playground' });
    await screen.findByRole('tab', { name: /PHP/ });
    fireEvent.click(screen.getByRole('tab', { name: /PHP/ }));
    expect(screen.getByRole('alert')).toHaveTextContent(/PHP runtime is not installed/);
    expect(screen.getByRole('button', { name: /^Run/ })).toBeDisabled();
  });

  it('shares a snippet and copies the link', async () => {
    playgroundRoutes();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    renderWithProviders(<Playground />, { route: '/playground', path: '/playground/:snippetId?' });
    await screen.findByRole('tab', { name: 'C' });
    fireEvent.change(screen.getByLabelText('Snippet title'), { target: { value: 'My snippet' } });
    fireEvent.click(screen.getByText('Share'));
    expect(await screen.findByRole('status')).toHaveTextContent(/abc12345/);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/playground/abc12345'));
    expect(screen.getAllByRole('status').some((el) => el.textContent.includes('copied'))).toBe(true);
    fireEvent.click(screen.getByText('Copy'));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
  });

  it('falls back gracefully when the clipboard is unavailable or sharing fails', async () => {
    playgroundRoutes();
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: undefined });
    renderWithProviders(<Playground />, { route: '/playground', path: '/playground/:snippetId?' });
    await screen.findByRole('tab', { name: 'C' });
    fireEvent.click(screen.getByText('Share'));
    await waitFor(() => expect(screen.getAllByRole('status').some((el) => el.textContent.includes('Share link ready'))).toBe(true));

    playgroundRoutes({ 'POST /snippets': { __status: 400, error: 'code too large' } });
    fireEvent.click(screen.getByText('Share'));
    await waitFor(() => expect(screen.getAllByRole('status').some((el) => el.textContent.includes('code too large'))).toBe(true));
  });

  it('loads a shared snippet from the URL', async () => {
    playgroundRoutes();
    renderWithProviders(<Playground />, { route: '/playground/abc12345', path: '/playground/:snippetId' });
    await waitFor(() => expect(screen.getByTestId('ace-editor').value).toBe('int main(){}'));
    expect(screen.getByRole('tab', { name: 'C' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Standard input').value).toBe('shared-in');
    expect(screen.getByLabelText('Snippet title').value).toBe('Shared');
    expect(screen.getByRole('status')).toHaveTextContent('abc12345');
  });

  it('redirects to the plain playground for unknown snippets', async () => {
    playgroundRoutes();
    renderWithProviders(<Playground />, { route: '/playground/nope', path: '/playground/:snippetId?' });
    await waitFor(() => expect(screen.getAllByRole('status').some((el) => el.textContent.includes('not found'))).toBe(true));
  });

  it('toggles fullscreen', async () => {
    playgroundRoutes();
    const requestFullscreen = vi.fn();
    const exitFullscreen = vi.fn();
    Element.prototype.requestFullscreen = requestFullscreen;
    document.exitFullscreen = exitFullscreen;
    renderWithProviders(<Playground />, { route: '/playground', path: '/playground' });
    await screen.findByRole('tab', { name: 'C' });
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
    fireEvent.click(within(nav).getByRole('link', { name: 'About' }));
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    fireEvent.click(within(nav).getByRole('link', { name: 'Playground' }));
    expect(await screen.findByRole('tab', { name: 'C' }, { timeout: 5000 })).toBeInTheDocument();
  });
});
