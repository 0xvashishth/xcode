/**
 * LLM provider adapters. Each adapter turns a normalised request
 * `{ system, messages, model, temperature, maxTokens }` into an HTTP call and
 * extracts the assistant text from the response.
 *
 * "openai" speaks the Chat Completions API, which is also what Groq,
 * OpenRouter, Mistral, DeepSeek, Ollama, LM Studio, vLLM, … expose.
 */

const trimSlash = (url) => String(url ?? '').trim().replace(/\/+$/, '');

function extractError(data, status) {
  const msg = data?.error?.message ?? data?.message ?? data?.error ?? (typeof data === 'string' ? data : '');
  return `Provider returned HTTP ${status}${msg ? `: ${String(msg).slice(0, 300)}` : ''}`;
}

export const PROVIDERS = {
  openai: {
    id: 'openai',
    label: 'OpenAI-compatible (Chat Completions)',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    buildRequest({ baseUrl, apiKey, model, system, messages, temperature, maxTokens }) {
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      return {
        url: `${trimSlash(baseUrl)}/chat/completions`,
        headers,
        body: {
          model,
          messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages.map((m) => ({ role: m.role, content: m.content }))],
          temperature,
          max_tokens: maxTokens,
          stream: false,
        },
      };
    },
    parseResponse(data) {
      const choice = data?.choices?.[0];
      const content = choice?.message?.content;
      const text = Array.isArray(content) ? content.map((c) => c?.text ?? '').join('') : content;
      if (typeof text !== 'string') throw new Error('Unexpected response format from provider');
      return { content: text, model: data.model ?? null, usage: data.usage ? { input: data.usage.prompt_tokens ?? null, output: data.usage.completion_tokens ?? null } : null };
    },
    extractError,
  },

  anthropic: {
    id: 'anthropic',
    label: 'Anthropic (Messages API)',
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-3-5-haiku-latest',
    buildRequest({ baseUrl, apiKey, model, system, messages, temperature, maxTokens }) {
      return {
        url: `${trimSlash(baseUrl)}/v1/messages`,
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey ?? '', 'anthropic-version': '2023-06-01' },
        body: {
          model,
          ...(system ? { system } : {}),
          messages: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
          temperature,
          max_tokens: maxTokens,
        },
      };
    },
    parseResponse(data) {
      if (!Array.isArray(data?.content)) throw new Error('Unexpected response format from provider');
      const text = data.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      return { content: text, model: data.model ?? null, usage: data.usage ? { input: data.usage.input_tokens ?? null, output: data.usage.output_tokens ?? null } : null };
    },
    extractError,
  },

  gemini: {
    id: 'gemini',
    label: 'Google Gemini (Generative Language API)',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.0-flash',
    buildRequest({ baseUrl, apiKey, model, system, messages, temperature, maxTokens }) {
      return {
        url: `${trimSlash(baseUrl)}/models/${encodeURIComponent(model)}:generateContent`,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey ?? '' },
        body: {
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        },
      };
    },
    parseResponse(data) {
      const parts = data?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(parts)) {
        if (data?.promptFeedback?.blockReason) throw new Error(`Request blocked by the provider (${data.promptFeedback.blockReason})`);
        throw new Error('Unexpected response format from provider');
      }
      const text = parts.map((p) => p?.text ?? '').join('');
      const usage = data.usageMetadata;
      return { content: text, model: data.modelVersion ?? null, usage: usage ? { input: usage.promptTokenCount ?? null, output: usage.candidatesTokenCount ?? null } : null };
    },
    extractError,
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDERS);

/** Ready-made configurations shown in the settings UI. */
export const PRESETS = [
  { id: 'openai', label: 'OpenAI', provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', keyRequired: true, keyHint: 'sk-…', docs: 'https://platform.openai.com/api-keys', models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'o4-mini'] },
  { id: 'anthropic', label: 'Anthropic Claude', provider: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-3-5-haiku-latest', keyRequired: true, keyHint: 'sk-ant-…', docs: 'https://console.anthropic.com/settings/keys', models: ['claude-3-5-haiku-latest', 'claude-sonnet-4-0', 'claude-3-7-sonnet-latest'] },
  { id: 'gemini', label: 'Google Gemini', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.0-flash', keyRequired: true, keyHint: 'AIza…', docs: 'https://aistudio.google.com/app/apikey', models: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'] },
  { id: 'groq', label: 'Groq', provider: 'openai', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', keyRequired: true, keyHint: 'gsk_…', docs: 'https://console.groq.com/keys', models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-qwq-32b'] },
  { id: 'openrouter', label: 'OpenRouter', provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', keyRequired: true, keyHint: 'sk-or-…', docs: 'https://openrouter.ai/keys', models: ['openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku', 'google/gemini-2.0-flash-001', 'deepseek/deepseek-chat'] },
  { id: 'mistral', label: 'Mistral', provider: 'openai', baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', keyRequired: true, keyHint: '…', docs: 'https://console.mistral.ai/api-keys', models: ['mistral-small-latest', 'codestral-latest', 'mistral-large-latest'] },
  { id: 'deepseek', label: 'DeepSeek', provider: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', keyRequired: true, keyHint: 'sk-…', docs: 'https://platform.deepseek.com/api_keys', models: ['deepseek-chat', 'deepseek-reasoner'] },
  { id: 'ollama', label: 'Ollama (local)', provider: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'llama3.1', keyRequired: false, keyHint: 'not needed', docs: 'https://ollama.com/', models: ['llama3.1', 'qwen2.5-coder', 'codellama', 'deepseek-coder-v2'] },
  { id: 'lmstudio', label: 'LM Studio (local)', provider: 'openai', baseUrl: 'http://localhost:1234/v1', model: 'local-model', keyRequired: false, keyHint: 'not needed', docs: 'https://lmstudio.ai/', models: [] },
  { id: 'custom', label: 'Custom (OpenAI-compatible)', provider: 'openai', baseUrl: '', model: '', keyRequired: false, keyHint: 'optional', docs: '', models: [] },
];

export function findPreset(id) {
  return PRESETS.find((p) => p.id === id) ?? null;
}
