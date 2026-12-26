import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderWithProviders, mockFetch, SAMPLE_USER } from '../../test/utils.jsx';
import { Markdown } from './Markdown.jsx';
import { AssistantPanel, QUICK_ACTIONS } from './AssistantPanel.jsx';

describe('Markdown', () => {
  it('renders blocks with code actions', () => {
    const onInsert = vi.fn();
    const onReplace = vi.fn();
    const onCopy = vi.fn();
    render(<Markdown text={'## Heading\n\nSome **bold** and `code`.\n\n- item\n\n1. first\n\n```python\nprint(1)\n```'} onInsert={onInsert} onReplace={onReplace} onCopy={onCopy} />);
    expect(screen.getByRole('heading', { level: 4 })).toHaveTextContent('Heading');
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('code')).toHaveClass('md-inline-code');
    expect(screen.getAllByRole('list')).toHaveLength(2);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByText('Copy'));
    fireEvent.click(screen.getByText('Insert'));
    fireEvent.click(screen.getByText('Replace file'));
    expect(onCopy).toHaveBeenCalledWith('print(1)');
    expect(onInsert).toHaveBeenCalledWith('print(1)');
    expect(onReplace).toHaveBeenCalledWith('print(1)');
  });

  it('hides insert/replace when no handlers are given', () => {
    render(<Markdown text={'```\nx\n```\n*em*'} />);
    expect(screen.queryByText('Insert')).toBeNull();
    expect(screen.queryByText('Replace file')).toBeNull();
    expect(screen.getByText('code')).toBeInTheDocument();
    expect(screen.getByText('em').tagName).toBe('EM');
  });
});

describe('AssistantPanel', () => {
  const configured = { configured: true, enabled: true, model: 'gpt-4o-mini', inlineCompletions: false };

  it('renders nothing when closed and a sign-in prompt for anonymous users', () => {
    const { container, rerender } = renderWithProviders(<AssistantPanel open={false} onClose={() => {}} />);
    expect(container.querySelector('[data-testid=ai-panel]')).toBeNull();
    rerender(<AssistantPanel open onClose={() => {}} />);
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('points unconfigured users to the settings page', async () => {
    mockFetch({ '/ai/settings': { configured: false, enabled: true } });
    renderWithProviders(<AssistantPanel open onClose={() => {}} />, { user: SAMPLE_USER });
    expect(await screen.findByText(/Add a provider and API key/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open AI settings/ })).toHaveAttribute('href', '/settings?tab=ai');
  });

  it('reports a disabled assistant and settings load failures', async () => {
    mockFetch({ '/ai/settings': { configured: true, enabled: false } });
    const { unmount } = renderWithProviders(<AssistantPanel open onClose={() => {}} />, { user: SAMPLE_USER });
    expect(await screen.findByText(/disabled in your settings/)).toBeInTheDocument();
    unmount();
    mockFetch({ '/ai/settings': { __status: 500, error: 'settings exploded' } });
    renderWithProviders(<AssistantPanel open onClose={() => {}} />, { user: SAMPLE_USER });
    expect(await screen.findByText('settings exploded')).toBeInTheDocument();
  });

  it('chats with context, applies code actions and clears the conversation', async () => {
    const fetchMock = mockFetch({
      '/ai/settings': configured,
      'POST /ai/chat': (init) => {
        const body = JSON.parse(init.body);
        return { message: { role: 'assistant', content: `You said: ${body.messages.at(-1).content}\n\n\`\`\`python\nprint("ai")\n\`\`\`` }, model: 'gpt', usage: { input: 1, output: 2 } };
      },
    });
    const onInsert = vi.fn();
    const onReplace = vi.fn();
    const onClose = vi.fn();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    const getContext = () => ({ language: 'python', code: 'print(1)', diagnostics: [], output: null });
    renderWithProviders(<AssistantPanel open onClose={onClose} getContext={getContext} onInsert={onInsert} onReplace={onReplace} />, { user: SAMPLE_USER });
    expect(await screen.findByText(/Model:/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fix errors' })).toBeNull(); // no errors in context

    const input = screen.getByLabelText('Message the assistant');
    fireEvent.change(input, { target: { value: 'hello there' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('ai-typing')).toBeInTheDocument();
    expect(await screen.findByText('You said: hello there')).toBeInTheDocument();
    const chatCall = fetchMock.mock.calls.find((c) => c[0] === '/api/ai/chat');
    const body = JSON.parse(chatCall[1].body);
    expect(body.messages).toEqual([{ role: 'user', content: 'hello there' }]);
    expect(body.context).toEqual(getContext());

    fireEvent.click(screen.getByText('Insert'));
    fireEvent.click(screen.getByText('Replace file'));
    fireEvent.click(screen.getByText('Copy'));
    expect(onInsert).toHaveBeenCalledWith('print("ai")');
    expect(onReplace).toHaveBeenCalledWith('print("ai")');
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('print("ai")'));

    // quick action keeps the conversation history
    fireEvent.click(screen.getByRole('button', { name: 'Explain' }));
    expect(await screen.findByText(/You said: Explain what this code does/)).toBeInTheDocument();
    const second = JSON.parse(fetchMock.mock.calls.filter((c) => c[0] === '/api/ai/chat')[1][1].body);
    expect(second.messages).toHaveLength(3);
    expect(second.messages[1].role).toBe('assistant');

    // shift+enter does not send, empty input does not send
    fireEvent.change(input, { target: { value: 'x' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.submit(input.closest('form'));
    expect(fetchMock.mock.calls.filter((c) => c[0] === '/api/ai/chat')).toHaveLength(2);

    fireEvent.click(screen.getByLabelText('Clear conversation'));
    expect(screen.queryByTestId('ai-msg-user')).toBeNull();
    fireEvent.click(screen.getByLabelText('Close assistant'));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the Fix errors action when there are errors and surfaces provider failures', async () => {
    mockFetch({ '/ai/settings': configured, 'POST /ai/chat': { __status: 502, error: 'Provider returned HTTP 401: bad key' } });
    const getContext = () => ({ language: 'c', diagnostics: [{ severity: 'error', line: 1, column: 1, message: 'x' }], output: { stderr: 'boom', exitCode: 1 } });
    renderWithProviders(<AssistantPanel open onClose={() => {}} getContext={getContext} />, { user: SAMPLE_USER });
    const fix = await screen.findByRole('button', { name: 'Fix errors' });
    fireEvent.click(fix);
    expect(await screen.findByRole('alert')).toHaveTextContent('Provider returned HTTP 401: bad key');
    expect(screen.getByTestId('ai-msg-user')).toHaveTextContent(QUICK_ACTIONS.find((a) => a.id === 'fix').prompt);
    // errored replies are not replayed as history
    mockFetch({ '/ai/settings': configured, 'POST /ai/chat': (init) => ({ message: { role: 'assistant', content: `n=${JSON.parse(init.body).messages.length}` } }) });
    fireEvent.click(screen.getByRole('button', { name: 'Explain' }));
    expect(await screen.findByText('n=2')).toBeInTheDocument();
  });

  it('works without a context getter', async () => {
    mockFetch({ '/ai/settings': configured, 'POST /ai/chat': { message: { role: 'assistant', content: 'ok' } } });
    renderWithProviders(<AssistantPanel open onClose={() => {}} />, { user: SAMPLE_USER });
    fireEvent.click(await screen.findByRole('button', { name: 'Optimize' }));
    expect(await screen.findByText('ok')).toBeInTheDocument();
  });
});
