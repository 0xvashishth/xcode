import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createDatabase } from '../src/db/connection.js';
import { createAuthService } from '../src/services/authService.js';
import {
  BASE_SYSTEM_PROMPT,
  buildSystemPrompt,
  cleanCompletion,
  createAiService,
  decrypt,
  deriveKey,
  encrypt,
  maskKey,
  normaliseMessages,
  validateAiSettings,
} from '../src/services/aiService.js';
import { PROVIDERS, PRESETS, findPreset } from '../src/services/aiProviders.js';
import { testApp, signupAgent } from './helpers.js';

const jsonResponse = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const openaiReply = (content = 'Sure!') => jsonResponse({ choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 }, model: 'gpt-4o-mini-2024' });

describe('crypto helpers', () => {
  it('round-trips and masks', () => {
    const key = deriveKey('secret');
    const enc = encrypt('sk-abcdefghijklmnop', key);
    expect(enc).toMatch(/^v1:/);
    expect(enc).not.toContain('sk-abc');
    expect(decrypt(enc, key)).toBe('sk-abcdefghijklmnop');
    expect(encrypt('', key)).toBe('');
    expect(decrypt('', key)).toBe('');
    expect(() => decrypt('garbage', key)).toThrow(/Unrecognised/);
    expect(() => decrypt(enc, deriveKey('other'))).toThrow();
    expect(maskKey('sk-abcdefghijklmnop')).toBe('sk-…mnop');
    expect(maskKey('short')).toBe('••••••••');
    expect(maskKey('')).toBe('');
  });
});

describe('validateAiSettings', () => {
  it('applies preset/provider defaults', () => {
    expect(validateAiSettings({})).toMatchObject({ preset: 'openai', provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', temperature: 0.2, maxTokens: 1024, enabled: true, inlineCompletions: false, apiKey: undefined });
    expect(validateAiSettings({ preset: 'anthropic', provider: 'anthropic' })).toMatchObject({ baseUrl: 'https://api.anthropic.com', model: 'claude-3-5-haiku-latest' });
    expect(validateAiSettings({ preset: 'groq', provider: 'openai', baseUrl: 'https://api.groq.com/openai/v1' }).model).toBe('llama-3.3-70b-versatile');
    expect(validateAiSettings({ preset: 'custom', provider: 'openai', baseUrl: 'http://localhost:8080/v1/' }).model).toBe('gpt-4o-mini');
    expect(validateAiSettings({ apiKey: '  sk-123456789012  ' }).apiKey).toBe('sk-123456789012');
    expect(validateAiSettings({ apiKey: '' }).apiKey).toBeUndefined();
    expect(validateAiSettings({ temperature: '1.5', maxTokens: '200', enabled: 0, inlineCompletions: 1 })).toMatchObject({ temperature: 1.5, maxTokens: 200, enabled: false, inlineCompletions: true });
  });

  it('keeps current values when fields are omitted', () => {
    const current = { preset: 'gemini', provider: 'gemini', baseUrl: 'https://g/v1beta', model: 'gemini-x', temperature: 0.7, maxTokens: 512, systemPrompt: 'be nice', enabled: false, inlineCompletions: true };
    expect(validateAiSettings({ model: 'gemini-y' }, current)).toMatchObject({ ...current, model: 'gemini-y', apiKey: undefined });
  });

  it('reports every invalid field', () => {
    try {
      validateAiSettings({ preset: 'nope', provider: 'bad', baseUrl: 'ftp://x', model: 'x'.repeat(121), temperature: 3, maxTokens: 1, systemPrompt: 'x'.repeat(4001), apiKey: 'has space' });
      throw new Error('should throw');
    } catch (error) {
      expect(error.status).toBe(400);
      expect(Object.keys(error.details).sort()).toEqual(['apiKey', 'baseUrl', 'maxTokens', 'model', 'preset', 'provider', 'systemPrompt', 'temperature']);
    }
    expect(() => validateAiSettings({ baseUrl: `https://${'x'.repeat(300)}` })).toThrow();
    expect(() => validateAiSettings({ apiKey: 'k'.repeat(501) })).toThrow();
    expect(() => validateAiSettings({ preset: 'custom', model: '' }, { model: '' })).not.toThrow(); // falls back to provider default
  });
});

describe('providers', () => {
  const base = { apiKey: 'KEY', model: 'm', system: 'SYS', messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }, { role: 'user', content: 'more' }], temperature: 0.1, maxTokens: 99 };

  it('builds OpenAI-compatible requests and parses replies', () => {
    const req = PROVIDERS.openai.buildRequest({ ...base, baseUrl: 'https://api.openai.com/v1/' });
    expect(req.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(req.headers.Authorization).toBe('Bearer KEY');
    expect(req.body.messages[0]).toEqual({ role: 'system', content: 'SYS' });
    expect(req.body).toMatchObject({ model: 'm', temperature: 0.1, max_tokens: 99, stream: false });
    expect(PROVIDERS.openai.buildRequest({ ...base, baseUrl: 'http://localhost:11434/v1', apiKey: '', system: '' }).headers.Authorization).toBeUndefined();
    expect(PROVIDERS.openai.parseResponse({ choices: [{ message: { content: 'hello' } }], usage: { prompt_tokens: 1, completion_tokens: 2 }, model: 'x' })).toEqual({ content: 'hello', model: 'x', usage: { input: 1, output: 2 } });
    expect(PROVIDERS.openai.parseResponse({ choices: [{ message: { content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] } }] })).toMatchObject({ content: 'ab', model: null, usage: null });
    expect(() => PROVIDERS.openai.parseResponse({ choices: [] })).toThrow(/Unexpected response/);
    expect(PROVIDERS.openai.extractError({ error: { message: 'Incorrect API key' } }, 401)).toBe('Provider returned HTTP 401: Incorrect API key');
    expect(PROVIDERS.openai.extractError('gateway down', 502)).toBe('Provider returned HTTP 502: gateway down');
    expect(PROVIDERS.openai.extractError(null, 500)).toBe('Provider returned HTTP 500');
  });

  it('builds Anthropic requests and parses replies', () => {
    const req = PROVIDERS.anthropic.buildRequest({ ...base, baseUrl: 'https://api.anthropic.com' });
    expect(req.url).toBe('https://api.anthropic.com/v1/messages');
    expect(req.headers['x-api-key']).toBe('KEY');
    expect(req.headers['anthropic-version']).toBeTruthy();
    expect(req.body.system).toBe('SYS');
    expect(req.body.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(PROVIDERS.anthropic.buildRequest({ ...base, baseUrl: 'x', system: '' }).body.system).toBeUndefined();
    expect(PROVIDERS.anthropic.parseResponse({ content: [{ type: 'text', text: 'he' }, { type: 'tool_use' }, { type: 'text', text: 'llo' }], model: 'claude', usage: { input_tokens: 3, output_tokens: 4 } })).toEqual({ content: 'hello', model: 'claude', usage: { input: 3, output: 4 } });
    expect(() => PROVIDERS.anthropic.parseResponse({})).toThrow(/Unexpected response/);
  });

  it('builds Gemini requests and parses replies', () => {
    const req = PROVIDERS.gemini.buildRequest({ ...base, baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.0-flash' });
    expect(req.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent');
    expect(req.headers['x-goog-api-key']).toBe('KEY');
    expect(req.body.systemInstruction.parts[0].text).toBe('SYS');
    expect(req.body.contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    expect(req.body.generationConfig).toEqual({ temperature: 0.1, maxOutputTokens: 99 });
    expect(PROVIDERS.gemini.buildRequest({ ...base, baseUrl: 'x', system: '' }).body.systemInstruction).toBeUndefined();
    expect(PROVIDERS.gemini.parseResponse({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] } }], modelVersion: 'g', usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 2 } })).toEqual({ content: 'ab', model: 'g', usage: { input: 1, output: 2 } });
    expect(() => PROVIDERS.gemini.parseResponse({ promptFeedback: { blockReason: 'SAFETY' } })).toThrow(/blocked.*SAFETY/);
    expect(() => PROVIDERS.gemini.parseResponse({})).toThrow(/Unexpected response/);
  });

  it('ships presets that reference known providers', () => {
    expect(PRESETS.length).toBeGreaterThan(5);
    for (const preset of PRESETS) expect(PROVIDERS[preset.provider]).toBeTruthy();
    expect(findPreset('ollama')).toMatchObject({ keyRequired: false });
    expect(findPreset('nope')).toBeNull();
  });
});

describe('prompt helpers', () => {
  it('builds the system prompt from custom instructions and context', () => {
    const prompt = buildSystemPrompt('Answer in French.', {
      language: 'python',
      path: 'main.py',
      code: 'print(1)',
      selection: 'print(1)',
      diagnostics: [{ line: 1, column: 2, severity: 'error', message: 'bad' }],
      stdin: '42',
      output: { stdout: 'out', stderr: 'err', exitCode: 1, phase: 'run' },
      otherFiles: ['utils.py'],
    });
    expect(prompt.startsWith(BASE_SYSTEM_PROMPT)).toBe(true);
    expect(prompt).toContain('Answer in French.');
    expect(prompt).toContain('Language: python');
    expect(prompt).toContain('File: main.py');
    expect(prompt).toContain('```python\nprint(1)\n```');
    expect(prompt).toContain('- line 1, col 2: [error] bad');
    expect(prompt).toContain('stdout:\nout');
    expect(prompt).toContain('exit code: 1 (run)');
    expect(prompt).toContain('Other files in the workspace: utils.py');
    expect(buildSystemPrompt('', {})).toBe(BASE_SYSTEM_PROMPT);
    expect(buildSystemPrompt(undefined, { output: {} })).toBe(BASE_SYSTEM_PROMPT);
    expect(buildSystemPrompt('', { code: 'x'.repeat(30000) })).toMatch(/truncated 6000 characters/);
  });

  it('normalises and validates messages', () => {
    expect(normaliseMessages([{ role: 'user', content: 'hi', extra: 1 }])).toEqual([{ role: 'user', content: 'hi' }]);
    expect(() => normaliseMessages([])).toThrow(/non-empty/);
    expect(() => normaliseMessages('x')).toThrow(/non-empty/);
    expect(() => normaliseMessages([{ role: 'system', content: 'x' }])).toThrow(/role/);
    expect(() => normaliseMessages([{ role: 'user', content: '' }])).toThrow(/content/);
    expect(() => normaliseMessages([{ role: 'user', content: 'x'.repeat(16001) }])).toThrow(/too long/);
    expect(() => normaliseMessages([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }])).toThrow(/last message/);
    expect(() => normaliseMessages(Array.from({ length: 41 }, () => ({ role: 'user', content: 'x' })))).toThrow(/At most 40/);
  });

  it('cleans inline completions', () => {
    expect(cleanCompletion('```py\nreturn a + b\n```', 'def add(a, b):\n    ')).toBe('return a + b');
    expect(cleanCompletion('return a + b\n\n\n', '')).toBe('return a + b');
    expect(cleanCompletion('    x = 1<CURSOR>\n', 'y = 0\n    x = 1')).toBe('');
    expect(cleanCompletion(Array.from({ length: 20 }, (_, i) => `line${i}`).join('\n')).split('\n')).toHaveLength(12);
    expect(cleanCompletion('```\ncode\n```')).toBe('code');
    expect(cleanCompletion(null)).toBe('');
  });
});

describe('aiService', () => {
  let db;
  let userId;
  let fetchImpl;
  let ai;

  beforeEach(() => {
    db = createDatabase(':memory:', { seed: false });
    userId = createAuthService(db).signup({ username: 'alice', email: 'alice@x.io', password: 'password123' }).user.id;
    fetchImpl = vi.fn(async () => openaiReply());
    ai = createAiService(db, { fetchImpl, secret: 'test-secret', now: (() => { let t = 1000; return () => (t += 25); })() });
  });

  it('stores settings encrypted and returns them masked', () => {
    expect(ai.getSettings(userId)).toMatchObject({ configured: false, hasApiKey: false, provider: 'openai' });
    const saved = ai.updateSettings(userId, { preset: 'openai', apiKey: 'sk-abcdefghijklmnop', systemPrompt: 'Be terse' });
    expect(saved).toMatchObject({ configured: true, hasApiKey: true, apiKeyMasked: 'sk-…mnop', systemPrompt: 'Be terse' });
    expect(saved.apiKey).toBeUndefined();
    const row = db.prepare('SELECT api_key_enc FROM ai_settings WHERE user_id = ?').get(userId);
    expect(row.api_key_enc).toMatch(/^v1:/);
    expect(row.api_key_enc).not.toContain('sk-abc');
    // omitting apiKey keeps the existing one
    expect(ai.updateSettings(userId, { model: 'gpt-4o' })).toMatchObject({ model: 'gpt-4o', hasApiKey: true });
    expect(ai.clearApiKey(userId)).toMatchObject({ hasApiKey: false, configured: false, apiKeyMasked: '' });
    // local providers do not need a key
    expect(ai.updateSettings(userId, { preset: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'llama3.1' }).configured).toBe(true);
    expect(ai.presets()).toBe(PRESETS);
  });

  it('generates and persists an encryption secret when none is configured', () => {
    const plain = createAiService(db, { fetchImpl });
    plain.updateSettings(userId, { apiKey: 'sk-1234567890123' });
    const secret = db.prepare("SELECT value FROM app_secrets WHERE key = 'ai_key_secret'").get().value;
    expect(secret).toHaveLength(64);
    const again = createAiService(db, { fetchImpl });
    expect(again.getSettings(userId).apiKeyMasked).toBe('sk-…0123');
    expect(db.prepare('SELECT COUNT(*) AS n FROM app_secrets').get().n).toBe(1);
  });

  it('refuses to chat until configured / enabled / keyed', async () => {
    await expect(ai.chat(userId, { messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({ status: 422, message: /not configured/ });
    ai.updateSettings(userId, { preset: 'openai', model: 'gpt-4o-mini' });
    await expect(ai.chat(userId, { messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({ status: 422, message: /API key is required/ });
    ai.updateSettings(userId, { apiKey: 'sk-1234567890123', enabled: false });
    await expect(ai.chat(userId, { messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({ status: 422, message: /disabled/ });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('chats with context through the configured provider', async () => {
    ai.updateSettings(userId, { preset: 'openai', apiKey: 'sk-1234567890123', systemPrompt: 'Be terse', temperature: 0.5, maxTokens: 333 });
    const result = await ai.chat(userId, { messages: [{ role: 'user', content: 'explain' }], context: { language: 'python', code: 'print(1)' } });
    expect(result).toMatchObject({ message: { role: 'assistant', content: 'Sure!' }, model: 'gpt-4o-mini-2024', usage: { input: 10, output: 5 } });
    expect(result.latencyMs).toBeGreaterThan(0);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer sk-1234567890123');
    const body = JSON.parse(init.body);
    expect(body.messages[0].content).toContain('Be terse');
    expect(body.messages[0].content).toContain('print(1)');
    expect(body.messages[1]).toEqual({ role: 'user', content: 'explain' });
    expect(body).toMatchObject({ temperature: 0.5, max_tokens: 333 });
    await expect(ai.chat(userId, { messages: [{ role: 'user', content: 'x' }], context: 'nope' })).rejects.toMatchObject({ status: 400 });
    expect((await ai.chat(userId, { messages: [{ role: 'user', content: 'x' }], context: null })).message.content).toBe('Sure!');
  });

  it('tests the connection', async () => {
    ai.updateSettings(userId, { preset: 'anthropic', provider: 'anthropic', apiKey: 'sk-ant-123456789' });
    fetchImpl.mockImplementation(async () => jsonResponse({ content: [{ type: 'text', text: 'OK' }], model: 'claude-3-5-haiku' }));
    const result = await ai.testConnection(userId);
    expect(result).toMatchObject({ ok: true, model: 'claude-3-5-haiku', reply: 'OK' });
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.max_tokens).toBe(16);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/messages');
  });

  it('maps provider failures to gateway errors', async () => {
    ai.updateSettings(userId, { preset: 'openai', apiKey: 'sk-1234567890123' });
    const msgs = [{ role: 'user', content: 'hi' }];
    fetchImpl.mockImplementationOnce(async () => jsonResponse({ error: { message: 'Incorrect API key provided' } }, 401));
    await expect(ai.chat(userId, { messages: msgs })).rejects.toMatchObject({ status: 502, message: 'Provider returned HTTP 401: Incorrect API key provided' });
    fetchImpl.mockImplementationOnce(async () => jsonResponse('<html>bad gateway</html>', 502));
    await expect(ai.chat(userId, { messages: msgs })).rejects.toMatchObject({ status: 502, message: /HTTP 502: <html>/ });
    fetchImpl.mockImplementationOnce(async () => jsonResponse({ weird: true }));
    await expect(ai.chat(userId, { messages: msgs })).rejects.toMatchObject({ status: 502, message: /Unexpected response format/ });
    fetchImpl.mockImplementationOnce(async () => { throw new TypeError('fetch failed'); });
    await expect(ai.chat(userId, { messages: msgs })).rejects.toMatchObject({ status: 502, message: /Could not reach the AI provider/ });
    fetchImpl.mockImplementationOnce(async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); });
    await expect(ai.chat(userId, { messages: msgs })).rejects.toMatchObject({ status: 504 });
    fetchImpl.mockImplementationOnce(async () => ({ ok: true, status: 200, text: async () => '' }));
    await expect(ai.chat(userId, { messages: msgs })).rejects.toMatchObject({ status: 502 });
  });

  it('aborts slow providers after the timeout', async () => {
    ai = createAiService(db, { secret: 's', timeoutMs: 20, fetchImpl: (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))) });
    ai.updateSettings(userId, { preset: 'openai', apiKey: 'sk-1234567890123' });
    await expect(ai.chat(userId, { messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({ status: 504 });
  });

  it('produces inline completions when enabled', async () => {
    ai.updateSettings(userId, { preset: 'openai', apiKey: 'sk-1234567890123' });
    await expect(ai.complete(userId, { language: 'python', prefix: 'def add(a, b):\n    ' })).rejects.toMatchObject({ status: 422, message: /Inline completions are disabled/ });
    ai.updateSettings(userId, { inlineCompletions: true, maxTokens: 2048, temperature: 0.9 });
    fetchImpl.mockImplementation(async () => openaiReply('```python\nreturn a + b\n```'));
    const result = await ai.complete(userId, { language: 'python', path: 'main.py', prefix: 'def add(a, b):\n    ', suffix: '\nprint(add(1, 2))' });
    expect(result).toMatchObject({ completion: 'return a + b', model: 'gpt-4o-mini-2024' });
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.messages[0].content).toContain('inline code completion engine');
    expect(body.messages[1].content).toContain('Language: python\nFile: main.py');
    expect(body.messages[1].content).toContain('def add(a, b):\n    <CURSOR>\nprint(add(1, 2))');
    expect(body.max_tokens).toBe(256);
    expect(body.temperature).toBe(0.3);
    await expect(ai.complete(userId, { prefix: '' })).rejects.toMatchObject({ status: 400 });
    await expect(ai.complete(userId, { prefix: 'x', suffix: 3 })).rejects.toMatchObject({ status: 400 });
    expect((await ai.complete(userId, { prefix: 'x' })).completion).toBe('return a + b');
  });
});

describe('AI API', () => {
  let app;
  let alice;
  let fetchImpl;

  beforeEach(async () => {
    fetchImpl = vi.fn(async () => openaiReply('hello from the model'));
    ({ app } = testApp({ config: { aiFetch: fetchImpl, aiSecret: 's', aiRateLimit: 3 } }));
    alice = await signupAgent(app);
  });

  it('exposes presets publicly but guards everything else', async () => {
    expect((await request(app).get('/api/ai/presets')).body.presets.length).toBe(PRESETS.length);
    for (const [method, path] of [['get', '/api/ai/settings'], ['put', '/api/ai/settings'], ['delete', '/api/ai/settings/key'], ['post', '/api/ai/test'], ['post', '/api/ai/chat'], ['post', '/api/ai/complete']]) {
      expect((await request(app)[method](path)).status, `${method} ${path}`).toBe(401);
    }
  });

  it('round-trips settings with a masked key', async () => {
    expect((await alice.agent.get('/api/ai/settings')).body.configured).toBe(false);
    const saved = await alice.agent.put('/api/ai/settings').send({ preset: 'gemini', provider: 'gemini', apiKey: 'AIza1234567890', model: 'gemini-2.0-flash' });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ configured: true, apiKeyMasked: 'AIz…7890', provider: 'gemini' });
    expect(JSON.stringify(saved.body)).not.toContain('AIza1234567890');
    expect((await alice.agent.put('/api/ai/settings').send({ temperature: 9 })).status).toBe(400);
    expect((await alice.agent.delete('/api/ai/settings/key')).body.hasApiKey).toBe(false);
  });

  it('chats, completes and tests through the configured provider', async () => {
    await alice.agent.put('/api/ai/settings').send({ preset: 'openai', apiKey: 'sk-1234567890123', inlineCompletions: true });
    const chat = await alice.agent.post('/api/ai/chat').send({ messages: [{ role: 'user', content: 'hi' }], context: { language: 'c' } });
    expect(chat.status).toBe(200);
    expect(chat.body.message.content).toBe('hello from the model');
    const complete = await alice.agent.post('/api/ai/complete').send({ prefix: 'int main() {' });
    expect(complete.body.completion).toBe('hello from the model');
    const test = await alice.agent.post('/api/ai/test');
    expect(test.body.ok).toBe(true);
    // 3 AI calls per window for this user: the fourth is rate limited
    expect((await alice.agent.post('/api/ai/test')).status).toBe(429);
    expect((await alice.agent.post('/api/ai/chat').send({})).status).toBe(429);
  });

  it('returns 422 when not configured and 502 on provider errors', async () => {
    expect((await alice.agent.post('/api/ai/chat').send({ messages: [{ role: 'user', content: 'hi' }] })).status).toBe(422);
    await alice.agent.put('/api/ai/settings').send({ preset: 'openai', apiKey: 'sk-1234567890123' });
    fetchImpl.mockImplementationOnce(async () => jsonResponse({ error: { message: 'quota' } }, 429));
    const res = await alice.agent.post('/api/ai/chat').send({ messages: [{ role: 'user', content: 'hi' }] });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/HTTP 429: quota/);
  });
});
