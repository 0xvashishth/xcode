import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { badGateway, badRequest, gatewayTimeout, unprocessable } from '../errors.js';
import { PROVIDERS, PRESETS, findPreset } from './aiProviders.js';

export { PROVIDERS, PRESETS };

// ── encryption of API keys at rest ──────────────────────────────────────────
export function deriveKey(secret) {
  return createHash('sha256').update(String(secret)).digest();
}

export function encrypt(plain, key) {
  if (!plain) return '';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}

export function decrypt(payload, key) {
  if (!payload) return '';
  const [version, iv, tag, data] = String(payload).split(':');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unrecognised encrypted payload');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}

/** "sk-abcdefghijklmnop" -> "sk-…mnop"; short keys are fully hidden. */
export function maskKey(key) {
  if (!key) return '';
  if (key.length <= 10) return '••••••••';
  return `${key.slice(0, 3)}…${key.slice(-4)}`;
}

// ── validation ──────────────────────────────────────────────────────────────
const LIMITS = { baseUrl: 300, model: 120, systemPrompt: 4000, apiKey: 500 };

export function validateAiSettings(payload = {}, current = null) {
  const errors = {};
  const preset = payload.preset === undefined ? (current?.preset ?? 'openai') : String(payload.preset);
  if (!findPreset(preset)) errors.preset = 'Unknown preset';

  const provider = payload.provider === undefined ? (current?.provider ?? findPreset(preset)?.provider ?? 'openai') : String(payload.provider);
  if (!PROVIDERS[provider]) errors.provider = `Provider must be one of ${Object.keys(PROVIDERS).join(', ')}`;

  let baseUrl = payload.baseUrl === undefined ? (current?.baseUrl ?? '') : String(payload.baseUrl).trim();
  if (baseUrl === '' && PROVIDERS[provider]) baseUrl = PROVIDERS[provider].defaultBaseUrl;
  if (baseUrl.length > LIMITS.baseUrl) errors.baseUrl = `Base URL must be at most ${LIMITS.baseUrl} characters`;
  else if (!/^https?:\/\/[^\s/]+/i.test(baseUrl)) errors.baseUrl = 'Base URL must start with http:// or https://';

  let model = payload.model === undefined ? (current?.model ?? '') : String(payload.model).trim();
  if (model === '' && PROVIDERS[provider]) model = findPreset(preset)?.provider === provider && findPreset(preset)?.model ? findPreset(preset).model : PROVIDERS[provider].defaultModel;
  if (model.length > LIMITS.model) errors.model = `Model must be at most ${LIMITS.model} characters`;
  if (!model) errors.model = 'Model is required';

  const temperature = payload.temperature === undefined ? (current?.temperature ?? 0.2) : Number(payload.temperature);
  if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) errors.temperature = 'Temperature must be between 0 and 2';

  const maxTokens = payload.maxTokens === undefined ? (current?.maxTokens ?? 1024) : Number.parseInt(payload.maxTokens, 10);
  if (!Number.isInteger(maxTokens) || maxTokens < 16 || maxTokens > 32000) errors.maxTokens = 'Max tokens must be between 16 and 32000';

  const systemPrompt = payload.systemPrompt === undefined ? (current?.systemPrompt ?? '') : String(payload.systemPrompt);
  if (systemPrompt.length > LIMITS.systemPrompt) errors.systemPrompt = `System prompt must be at most ${LIMITS.systemPrompt} characters`;

  const enabled = payload.enabled === undefined ? (current?.enabled ?? true) : Boolean(payload.enabled);
  const inlineCompletions = payload.inlineCompletions === undefined ? (current?.inlineCompletions ?? false) : Boolean(payload.inlineCompletions);

  let apiKey; // undefined = keep existing
  if (payload.apiKey !== undefined && payload.apiKey !== null && String(payload.apiKey).trim() !== '') {
    apiKey = String(payload.apiKey).trim();
    if (apiKey.length > LIMITS.apiKey) errors.apiKey = 'API key is too long';
    if (/\s/.test(apiKey)) errors.apiKey = 'API key must not contain whitespace';
  }

  if (Object.keys(errors).length > 0) throw badRequest('Validation failed', errors);
  return { preset, provider, baseUrl, model, temperature, maxTokens, systemPrompt, enabled, inlineCompletions, apiKey };
}

// ── prompt building ─────────────────────────────────────────────────────────
export const BASE_SYSTEM_PROMPT = `You are the AI coding assistant built into xcode, a browser IDE. Help the user write, understand, debug and improve code.
Rules:
- Be concise and practical. Prefer showing code over describing it.
- Always put code in fenced code blocks tagged with the language (e.g. \`\`\`python). When you propose a full replacement of the user's file, return the complete file in a single block.
- When fixing errors, explain the root cause in one or two sentences, then give the corrected code.
- Respect the user's language, style and indentation. Do not switch languages unless asked.
- Never invent APIs; if unsure, say so.`;

const MAX_CONTEXT_CODE = 24000;
const MAX_MESSAGE_CHARS = 16000;
const MAX_MESSAGES = 40;

function clip(text, max) {
  const s = String(text ?? '');
  return s.length > max ? `${s.slice(0, max)}\n… [truncated ${s.length - max} characters]` : s;
}

/** Compose the system prompt from the base rules, the user's custom prompt and the editor context. */
export function buildSystemPrompt(customPrompt, context = {}) {
  const parts = [BASE_SYSTEM_PROMPT];
  if (customPrompt?.trim()) parts.push(`Additional instructions from the user:\n${customPrompt.trim()}`);
  const ctx = [];
  if (context.language) ctx.push(`Language: ${context.language}`);
  if (context.path) ctx.push(`File: ${context.path}`);
  if (context.code?.trim()) ctx.push(`Current file contents:\n\`\`\`${context.language ?? ''}\n${clip(context.code, MAX_CONTEXT_CODE)}\n\`\`\``);
  if (context.selection?.trim()) ctx.push(`The user has selected this part of the file:\n\`\`\`${context.language ?? ''}\n${clip(context.selection, 8000)}\n\`\`\``);
  if (Array.isArray(context.diagnostics) && context.diagnostics.length > 0) {
    ctx.push(`Current diagnostics:\n${context.diagnostics.slice(0, 30).map((d) => `- line ${d.line}, col ${d.column}: [${d.severity}] ${d.message}`).join('\n')}`);
  }
  if (context.stdin?.trim()) ctx.push(`Standard input used for runs:\n\`\`\`\n${clip(context.stdin, 2000)}\n\`\`\``);
  if (context.output) {
    const out = context.output;
    const lines = [];
    if (out.stdout?.trim()) lines.push(`stdout:\n${clip(out.stdout, 4000)}`);
    if (out.stderr?.trim()) lines.push(`stderr:\n${clip(out.stderr, 4000)}`);
    if (out.exitCode !== undefined && out.exitCode !== null) lines.push(`exit code: ${out.exitCode}${out.phase ? ` (${out.phase})` : ''}`);
    if (lines.length) ctx.push(`Result of the last run:\n${lines.join('\n')}`);
  }
  if (context.otherFiles?.length) ctx.push(`Other files in the workspace: ${context.otherFiles.slice(0, 50).join(', ')}`);
  if (ctx.length) parts.push(`Context:\n${ctx.join('\n\n')}`);
  return parts.join('\n\n');
}

export function normaliseMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) throw badRequest('"messages" must be a non-empty array');
  if (messages.length > MAX_MESSAGES) throw badRequest(`At most ${MAX_MESSAGES} messages per request`);
  const out = messages.map((m, i) => {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) throw badRequest(`messages[${i}].role must be "user" or "assistant"`);
    if (typeof m.content !== 'string' || m.content.trim() === '') throw badRequest(`messages[${i}].content must be a non-empty string`);
    if (m.content.length > MAX_MESSAGE_CHARS) throw badRequest(`messages[${i}] is too long (max ${MAX_MESSAGE_CHARS} characters)`);
    return { role: m.role, content: m.content };
  });
  if (out[out.length - 1].role !== 'user') throw badRequest('The last message must come from the user');
  return out;
}

export const COMPLETION_SYSTEM_PROMPT = `You are an inline code completion engine inside an editor. The user's file is given with the marker <CURSOR> at the caret position.
Respond with ONLY the code that should be inserted at <CURSOR> – no explanations, no markdown fences, no repetition of the code before the cursor. Keep it short (at most a few lines) and stop at a natural boundary. If nothing sensible can be suggested, respond with an empty string.`;

/** Turn a raw model reply into an insertable completion. */
export function cleanCompletion(text, prefix = '') {
  let out = String(text ?? '').replace(/\r/g, '');
  const fence = out.match(/```[\w+-]*\n([\s\S]*?)```/);
  if (fence) out = fence[1];
  out = out.replace(/^```[\w+-]*\n?/, '').replace(/\n?```\s*$/, '');
  out = out.replace(/<CURSOR>/g, '');
  // Models sometimes echo the tail of the prefix – drop it.
  const tail = prefix.split('\n').pop() ?? '';
  if (tail.trim() && out.startsWith(tail)) out = out.slice(tail.length);
  const lines = out.split('\n');
  if (lines.length > 12) out = lines.slice(0, 12).join('\n');
  return out.replace(/\s+$/, '');
}

// ── service ─────────────────────────────────────────────────────────────────
const mapRow = (row, key) => ({
  preset: row.preset,
  provider: row.provider,
  baseUrl: row.base_url,
  model: row.model,
  temperature: row.temperature,
  maxTokens: row.max_tokens,
  systemPrompt: row.system_prompt,
  enabled: Boolean(row.enabled),
  inlineCompletions: Boolean(row.inline_completions),
  apiKey: row.api_key_enc ? decrypt(row.api_key_enc, key) : '',
  updatedAt: row.updated_at,
});

export function createAiService(db, { secret = '', fetchImpl = globalThis.fetch, timeoutMs = 60000, now = () => Date.now() } = {}) {
  // The encryption secret comes from config, or is generated once and kept in the database.
  let appSecret = secret;
  if (!appSecret) {
    const row = db.prepare("SELECT value FROM app_secrets WHERE key = 'ai_key_secret'").get();
    if (row) appSecret = row.value;
    else {
      appSecret = randomBytes(32).toString('hex');
      db.prepare("INSERT INTO app_secrets (key, value) VALUES ('ai_key_secret', ?)").run(appSecret);
    }
  }
  const key = deriveKey(appSecret);

  const getStmt = db.prepare('SELECT * FROM ai_settings WHERE user_id = ?');
  const upsertStmt = db.prepare(`
    INSERT INTO ai_settings (user_id, preset, provider, base_url, api_key_enc, model, temperature, max_tokens, system_prompt, enabled, inline_completions, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    ON CONFLICT(user_id) DO UPDATE SET preset = excluded.preset, provider = excluded.provider, base_url = excluded.base_url,
      api_key_enc = excluded.api_key_enc, model = excluded.model, temperature = excluded.temperature, max_tokens = excluded.max_tokens,
      system_prompt = excluded.system_prompt, enabled = excluded.enabled, inline_completions = excluded.inline_completions, updated_at = excluded.updated_at`);
  const clearKeyStmt = db.prepare("UPDATE ai_settings SET api_key_enc = '', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE user_id = ?");

  function loadRaw(userId) {
    const row = getStmt.get(userId);
    return row ? mapRow(row, key) : null;
  }

  /** Settings as exposed to the client (API key masked). */
  function toPublic(settings) {
    if (!settings) {
      return { configured: false, preset: 'openai', provider: 'openai', baseUrl: PROVIDERS.openai.defaultBaseUrl, model: PROVIDERS.openai.defaultModel, temperature: 0.2, maxTokens: 1024, systemPrompt: '', enabled: true, inlineCompletions: false, hasApiKey: false, apiKeyMasked: '', updatedAt: null };
    }
    const preset = findPreset(settings.preset);
    const keyRequired = preset ? preset.keyRequired : false;
    const { apiKey, ...rest } = settings;
    return { ...rest, configured: Boolean(settings.model) && (!keyRequired || Boolean(apiKey)), hasApiKey: Boolean(apiKey), apiKeyMasked: maskKey(apiKey) };
  }

  /** Fully resolved settings for making a request; throws 422 when not usable. */
  function requireConfigured(userId) {
    const settings = loadRaw(userId);
    if (!settings) throw unprocessable('The AI assistant is not configured yet. Add a provider and API key in Settings.');
    if (!settings.enabled) throw unprocessable('The AI assistant is disabled in your settings.');
    const preset = findPreset(settings.preset);
    if (preset?.keyRequired && !settings.apiKey) throw unprocessable(`An API key is required for ${preset.label}. Add it in Settings.`);
    return settings;
  }

  async function callProvider(settings, { system, messages, maxTokens, temperature }) {
    const provider = PROVIDERS[settings.provider];
    const { url, headers, body } = provider.buildRequest({
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      system,
      messages,
      temperature: temperature ?? settings.temperature,
      maxTokens: maxTokens ?? settings.maxTokens,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = now();
    let response;
    try {
      response = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
    } catch (error) {
      if (error?.name === 'AbortError') throw gatewayTimeout();
      throw badGateway(`Could not reach the AI provider at ${url}: ${error?.message ?? 'network error'}`);
    } finally {
      clearTimeout(timer);
    }
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!response.ok) throw badGateway(provider.extractError(data, response.status));
    try {
      const parsed = provider.parseResponse(data);
      return { ...parsed, latencyMs: now() - started };
    } catch (error) {
      throw badGateway(error.message);
    }
  }

  return {
    presets: () => PRESETS,

    getSettings(userId) {
      return toPublic(loadRaw(userId));
    },

    updateSettings(userId, payload) {
      const current = loadRaw(userId);
      const next = validateAiSettings(payload, current);
      const apiKey = next.apiKey !== undefined ? next.apiKey : (current?.apiKey ?? '');
      upsertStmt.run(userId, next.preset, next.provider, next.baseUrl, encrypt(apiKey, key), next.model, next.temperature, next.maxTokens, next.systemPrompt, next.enabled ? 1 : 0, next.inlineCompletions ? 1 : 0);
      return toPublic(loadRaw(userId));
    },

    clearApiKey(userId) {
      clearKeyStmt.run(userId);
      return toPublic(loadRaw(userId));
    },

    /** Send a short prompt to verify the configuration. */
    async testConnection(userId) {
      const settings = requireConfigured(userId);
      const result = await callProvider(settings, {
        system: 'You are a connectivity check. Reply with the single word OK.',
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        maxTokens: 16,
        temperature: 0,
      });
      return { ok: true, model: result.model ?? settings.model, latencyMs: result.latencyMs, reply: result.content.trim().slice(0, 80) };
    },

    /** Chat with the assistant. `context` describes the editor state. */
    async chat(userId, { messages, context = {} } = {}) {
      const settings = requireConfigured(userId);
      const normalised = normaliseMessages(messages);
      if (context && typeof context !== 'object') throw badRequest('"context" must be an object');
      const system = buildSystemPrompt(settings.systemPrompt, context ?? {});
      const result = await callProvider(settings, { system, messages: normalised });
      return { message: { role: 'assistant', content: result.content }, model: result.model ?? settings.model, usage: result.usage, latencyMs: result.latencyMs };
    },

    /** Inline completion at the cursor. */
    async complete(userId, { language, path, prefix, suffix = '' } = {}) {
      const settings = requireConfigured(userId);
      if (!settings.inlineCompletions) throw unprocessable('Inline completions are disabled in your settings.');
      if (typeof prefix !== 'string' || prefix.trim() === '') throw badRequest('"prefix" must be a non-empty string');
      if (typeof suffix !== 'string') throw badRequest('"suffix" must be a string');
      const before = prefix.slice(-6000);
      const after = suffix.slice(0, 2000);
      const header = [language ? `Language: ${language}` : null, path ? `File: ${path}` : null].filter(Boolean).join('\n');
      const result = await callProvider(settings, {
        system: COMPLETION_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: `${header ? `${header}\n\n` : ''}${before}<CURSOR>${after}` }],
        maxTokens: Math.min(settings.maxTokens, 256),
        temperature: Math.min(settings.temperature, 0.3),
      });
      return { completion: cleanCompletion(result.content, before), model: result.model ?? settings.model, latencyMs: result.latencyMs };
    },
  };
}
