import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { renderWithProviders, mockFetch, SAMPLE_USER } from '../test/utils.jsx';
import { Settings } from './Settings.jsx';

const presets = [
  { id: 'openai', label: 'OpenAI', provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', keyRequired: true, keyHint: 'sk-…', docs: 'https://platform.openai.com/api-keys', models: ['gpt-4o-mini', 'gpt-4o'] },
  { id: 'ollama', label: 'Ollama (local)', provider: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'llama3.1', keyRequired: false, keyHint: 'not needed', docs: '', models: [] },
];
const unconfigured = { configured: false, preset: 'openai', provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', temperature: 0.2, maxTokens: 1024, systemPrompt: '', enabled: true, inlineCompletions: false, hasApiKey: false, apiKeyMasked: '', updatedAt: null };

const render = (route = '/settings') => renderWithProviders(<Routes><Route path="/settings" element={<Settings />} /><Route path="/" element={<div>home</div>} /></Routes>, { route, user: SAMPLE_USER });

describe('Settings page', () => {
  it('switches tabs through the query string', async () => {
    mockFetch({ '/ai/presets': { presets }, '/ai/settings': unconfigured });
    render('/settings?tab=editor');
    expect(screen.getByRole('tab', { name: /Editor/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Theme')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'dracula' } });
    expect(JSON.parse(window.localStorage.getItem('xcode:editor')).theme).toBe('dracula');
    fireEvent.click(screen.getByText('Reset to defaults'));
    expect(JSON.parse(window.localStorage.getItem('xcode:editor')).theme).toBe('xcode-dark');

    fireEvent.click(screen.getByRole('tab', { name: /Account/ }));
    expect(screen.getByText('grace')).toBeInTheDocument();
    expect(screen.getByText('grace@example.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /AI assistant/ }));
    expect(await screen.findByLabelText('Provider preset')).toBeInTheDocument();
  });

  it('defaults to the AI tab for unknown tabs', async () => {
    mockFetch({ '/ai/presets': { presets }, '/ai/settings': unconfigured });
    render('/settings?tab=nope');
    expect(screen.getByRole('tab', { name: /AI assistant/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('not configured')).toBeInTheDocument();
  });

  it('saves AI settings, applies presets, tests the connection and removes the key', async () => {
    let stored = { ...unconfigured };
    const fetchMock = mockFetch({
      '/ai/presets': { presets },
      '/ai/settings': () => stored,
      'PUT /ai/settings': (init) => {
        const body = JSON.parse(init.body);
        stored = { ...stored, ...body, apiKey: undefined, hasApiKey: Boolean(body.apiKey) || stored.hasApiKey, apiKeyMasked: body.apiKey ? 'sk-…7890' : stored.apiKeyMasked, configured: true };
        return stored;
      },
      'DELETE /ai/settings/key': () => {
        stored = { ...stored, hasApiKey: false, apiKeyMasked: '', configured: false };
        return stored;
      },
      'POST /ai/test': { ok: true, model: 'gpt-4o-mini', latencyMs: 123, reply: 'OK' },
    });
    render('/settings?tab=ai');
    const preset = await screen.findByLabelText('Provider preset');
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeDisabled();
    expect(screen.getByRole('link', { name: /Where do I get a key/ })).toHaveAttribute('href', 'https://platform.openai.com/api-keys');

    fireEvent.change(preset, { target: { value: 'ollama' } });
    expect(screen.getByLabelText('Base URL').value).toBe('http://localhost:11434/v1');
    expect(screen.getByLabelText('Model').value).toBe('llama3.1');
    expect(screen.getByText(/optional for this provider/)).toBeInTheDocument();
    fireEvent.change(preset, { target: { value: 'openai' } });
    fireEvent.change(preset, { target: { value: 'ghost' } }); // unknown: ignored
    expect(screen.getByLabelText('Model').value).toBe('gpt-4o-mini');

    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'sk-1234567890' } });
    fireEvent.change(screen.getByLabelText('Max response tokens'), { target: { value: '512' } });
    fireEvent.change(screen.getByLabelText(/Temperature/), { target: { value: '0.7' } });
    fireEvent.change(screen.getByLabelText(/Custom instructions/), { target: { value: 'Be terse' } });
    fireEvent.click(screen.getByLabelText(/Inline ghost-text completions/));
    fireEvent.change(screen.getByLabelText('API flavour'), { target: { value: 'openai' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('configured')).toBeInTheDocument();
    const body = JSON.parse(fetchMock.mock.calls.find((c) => c[1]?.method === 'PUT')[1].body);
    expect(body).toMatchObject({ apiKey: 'sk-1234567890', maxTokens: 512, temperature: 0.7, systemPrompt: 'Be terse', inlineCompletions: true, preset: 'openai' });
    expect(screen.getByLabelText('API key')).toHaveAttribute('placeholder', expect.stringContaining('sk-…7890'));

    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    expect(await screen.findByText(/Connected to gpt-4o-mini in 123 ms/)).toBeInTheDocument();

    // saving again without a key keeps it (apiKey omitted from the payload)
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(fetchMock.mock.calls.filter((c) => c[1]?.method === 'PUT')).toHaveLength(2));
    expect(JSON.parse(fetchMock.mock.calls.filter((c) => c[1]?.method === 'PUT')[1][1].body).apiKey).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Remove key' }));
    expect(await screen.findByText('API key removed')).toBeInTheDocument();
    expect(screen.getByText('not configured')).toBeInTheDocument();
  });

  it('shows validation, save, test and load errors', async () => {
    mockFetch({
      '/ai/presets': { presets },
      '/ai/settings': { ...unconfigured, configured: true, hasApiKey: true, apiKeyMasked: 'sk-…1234' },
      'PUT /ai/settings': { __status: 400, error: 'Validation failed', details: { baseUrl: 'Base URL must start with http:// or https://', model: 'Model is required' } },
      'POST /ai/test': { __status: 502, error: 'Provider returned HTTP 401: bad key' },
      'DELETE /ai/settings/key': { __status: 500, error: 'cannot remove' },
    });
    const { unmount } = render('/settings?tab=ai');
    fireEvent.click(await screen.findByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Base URL must start with http:// or https://')).toBeInTheDocument();
    expect(screen.getByText('Model is required')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Base URL'), { target: { value: 'https://x' } });
    expect(screen.queryByText('Base URL must start with http:// or https://')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    expect(await screen.findByText(/Provider returned HTTP 401: bad key/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove key' }));
    expect(await screen.findByText('cannot remove')).toBeInTheDocument();

    mockFetch({ '/ai/presets': { presets }, '/ai/settings': { ...unconfigured }, 'PUT /ai/settings': { __status: 500, error: 'disk full' } });
    unmount();
    render('/settings?tab=ai');
    fireEvent.click(await screen.findByRole('button', { name: 'Save settings' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('disk full');
  });

  it('reports when settings cannot be loaded', async () => {
    mockFetch({ '/ai/presets': { __status: 500, error: 'presets down' }, '/ai/settings': { __status: 500, error: 'presets down' } });
    render('/settings?tab=ai');
    expect(await screen.findByRole('alert')).toHaveTextContent('presets down');
  });

  it('logs out from the account tab (everywhere, with confirmation)', async () => {
    const fetchMock = mockFetch({ '/ai/presets': { presets }, '/ai/settings': unconfigured, 'POST /auth/logout-all': { ok: true }, 'POST /auth/logout': { ok: true } });
    const { unmount } = render('/settings?tab=account');
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: 'Log out everywhere' }));
    expect(fetchMock.mock.calls.some((c) => c[0].endsWith('/logout-all'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Log out everywhere' }));
    expect(await screen.findByText('home')).toBeInTheDocument();
    unmount();

    mockFetch({ '/ai/presets': { presets }, '/ai/settings': unconfigured, 'POST /auth/logout-all': { __status: 500, error: 'nope' }, 'POST /auth/logout': { ok: true } });
    render('/settings?tab=account');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Log out everywhere' }));
    expect(await screen.findByText('nope')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(await screen.findByText('home')).toBeInTheDocument();
  });
});
