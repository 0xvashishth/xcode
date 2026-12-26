import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../hooks/useToast.jsx';
import { useLocalStorage } from '../hooks/useLocalStorage.js';
import { EditorSettings, DEFAULT_SETTINGS } from '../components/playground/EditorSettings.jsx';
import { Loader } from '../components/Loader.jsx';
import { SparkIcon, KeyboardIcon, UserIcon, CheckIcon } from '../components/Icons.jsx';
import './Settings.css';

const TABS = [
  { id: 'ai', label: 'AI assistant', icon: SparkIcon },
  { id: 'editor', label: 'Editor', icon: KeyboardIcon },
  { id: 'account', label: 'Account', icon: UserIcon },
];

export function Settings() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'ai';
  return (
    <div className="page container settings-page">
      <div className="page-head">
        <span className="eyebrow">Settings</span>
        <h1>Preferences</h1>
        <p>Configure the AI assistant, the editor and your account.</p>
      </div>
      <div className="settings-layout">
        <nav className="settings-tabs card" role="tablist" aria-label="Settings sections">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`settings-tab${tab === t.id ? ' active' : ''}`} onClick={() => setParams({ tab: t.id })}>
              <t.icon width={16} height={16} /> {t.label}
            </button>
          ))}
        </nav>
        <section className="settings-panel card" role="tabpanel">
          {tab === 'ai' && <AiSettingsTab />}
          {tab === 'editor' && <EditorSettingsTab />}
          {tab === 'account' && <AccountTab />}
        </section>
      </div>
    </div>
  );
}

/** ── AI assistant ─────────────────────────────────────────── */
export function AiSettingsTab() {
  const { toast } = useToast();
  const [presets, setPresets] = useState([]);
  const [form, setForm] = useState(null);
  const [meta, setMeta] = useState({ hasApiKey: false, apiKeyMasked: '', configured: false });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([api.aiPresets({ signal: controller.signal }), api.aiSettings({ signal: controller.signal })])
      .then(([list, settings]) => {
        setPresets(list);
        applySettings(settings);
      })
      .catch((err) => err.name !== 'AbortError' && setError(err.message));
    return () => controller.abort();
  }, []);

  const applySettings = (settings) => {
    const { hasApiKey, apiKeyMasked, configured, updatedAt: _u, ...rest } = settings;
    setForm({ ...rest, apiKey: '' });
    setMeta({ hasApiKey, apiKeyMasked, configured });
  };

  const update = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((errs) => ({ ...errs, [field]: undefined }));
    setTestResult(null);
  };

  const choosePreset = (e) => {
    const preset = presets.find((p) => p.id === e.target.value);
    if (!preset) return;
    setForm((f) => ({ ...f, preset: preset.id, provider: preset.provider, baseUrl: preset.baseUrl, model: preset.model }));
    setErrors({});
    setTestResult(null);
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    setError('');
    try {
      const saved = await api.saveAiSettings({
        ...form,
        temperature: Number(form.temperature),
        maxTokens: Number(form.maxTokens),
        apiKey: form.apiKey?.trim() ? form.apiKey.trim() : undefined,
      });
      applySettings(saved);
      toast('AI settings saved', { tone: 'success' });
    } catch (err) {
      if (err.details) setErrors(err.details);
      else setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const removeKey = async () => {
    try {
      applySettings(await api.clearAiKey());
      toast('API key removed', { tone: 'success' });
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  const test = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await api.aiTest();
      setTestResult({ ok: true, text: `Connected to ${result.model} in ${result.latencyMs} ms (reply: "${result.reply}")` });
    } catch (err) {
      setTestResult({ ok: false, text: err.message });
    } finally {
      setTesting(false);
    }
  };

  if (error && !form) return <p className="field-error" role="alert">{error}</p>;
  if (!form) return <Loader label="Loading AI settings…" />;

  const preset = presets.find((p) => p.id === form.preset);
  const models = preset?.models ?? [];

  return (
    <form className="settings-form" onSubmit={save} noValidate>
      <div className="settings-section-head">
        <h2>
          <SparkIcon width={18} height={18} /> AI assistant
        </h2>
        <p className="muted">
          Bring your own key. Requests go from the xcode server to the provider you choose; the key is stored encrypted and never sent to the
          browser. <span className={`badge ${meta.configured ? 'badge-green' : 'badge-amber'}`}>{meta.configured ? 'configured' : 'not configured'}</span>
        </p>
      </div>

      <label className="toggle settings-toggle">
        <input type="checkbox" checked={form.enabled} onChange={update('enabled')} /> Enable the assistant
      </label>

      <div className="settings-grid">
        <div className="field">
          <label htmlFor="ai-preset">Provider preset</label>
          <select id="ai-preset" className="select" value={form.preset} onChange={choosePreset}>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          {preset?.docs && (
            <a href={preset.docs} target="_blank" rel="noreferrer" className="settings-help">
              Where do I get a key?
            </a>
          )}
        </div>
        <div className="field">
          <label htmlFor="ai-provider">API flavour</label>
          <select id="ai-provider" className="select" value={form.provider} onChange={update('provider')}>
            <option value="openai">OpenAI-compatible (chat completions)</option>
            <option value="anthropic">Anthropic messages</option>
            <option value="gemini">Google Gemini</option>
          </select>
          {errors.provider && <span className="field-error">{errors.provider}</span>}
        </div>
        <div className="field settings-span">
          <label htmlFor="ai-base-url">Base URL</label>
          <input id="ai-base-url" className={`input mono${errors.baseUrl ? ' invalid' : ''}`} value={form.baseUrl} onChange={update('baseUrl')} placeholder="https://api.openai.com/v1" />
          {errors.baseUrl && <span className="field-error">{errors.baseUrl}</span>}
        </div>
        <div className="field settings-span">
          <label htmlFor="ai-key">API key {preset && !preset.keyRequired && <span className="muted">(optional for this provider)</span>}</label>
          <div className="settings-key-row">
            <input
              id="ai-key"
              type="password"
              className={`input mono${errors.apiKey ? ' invalid' : ''}`}
              value={form.apiKey}
              onChange={update('apiKey')}
              placeholder={meta.hasApiKey ? `Saved key ${meta.apiKeyMasked} — enter a new key to replace it` : preset?.keyHint ?? 'sk-…'}
              autoComplete="off"
            />
            {meta.hasApiKey && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={removeKey}>
                Remove key
              </button>
            )}
          </div>
          {errors.apiKey && <span className="field-error">{errors.apiKey}</span>}
        </div>
        <div className="field">
          <label htmlFor="ai-model">Model</label>
          <input id="ai-model" className={`input mono${errors.model ? ' invalid' : ''}`} value={form.model} onChange={update('model')} list="ai-model-options" placeholder="gpt-4o-mini" />
          <datalist id="ai-model-options">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          {errors.model && <span className="field-error">{errors.model}</span>}
        </div>
        <div className="field">
          <label htmlFor="ai-max-tokens">Max response tokens</label>
          <input id="ai-max-tokens" type="number" min="16" max="32000" className={`input${errors.maxTokens ? ' invalid' : ''}`} value={form.maxTokens} onChange={update('maxTokens')} />
          {errors.maxTokens && <span className="field-error">{errors.maxTokens}</span>}
        </div>
        <div className="field settings-span">
          <label htmlFor="ai-temperature">
            Temperature <span className="mono muted">{Number(form.temperature).toFixed(2)}</span>
          </label>
          <input id="ai-temperature" type="range" min="0" max="2" step="0.05" value={form.temperature} onChange={update('temperature')} />
          {errors.temperature && <span className="field-error">{errors.temperature}</span>}
        </div>
        <div className="field settings-span">
          <label htmlFor="ai-system">Custom instructions (added to the system prompt)</label>
          <textarea id="ai-system" className={`textarea${errors.systemPrompt ? ' invalid' : ''}`} value={form.systemPrompt} onChange={update('systemPrompt')} placeholder="e.g. Prefer functional style. Answer in Spanish. Always include type hints." />
          {errors.systemPrompt && <span className="field-error">{errors.systemPrompt}</span>}
        </div>
      </div>

      <label className="toggle settings-toggle">
        <input type="checkbox" checked={form.inlineCompletions} onChange={update('inlineCompletions')} /> Inline ghost-text completions while typing
        <span className="muted">(sends the file around the cursor to the model; costs tokens)</span>
      </label>

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {testResult && (
        <p className={`settings-test ${testResult.ok ? 'ok' : 'bad'}`} role="status">
          {testResult.ok && <CheckIcon width={14} height={14} />} {testResult.text}
        </p>
      )}

      <div className="settings-actions">
        <button type="button" className="btn" onClick={test} disabled={testing || saving || !meta.configured}>
          {testing ? 'Testing…' : 'Test connection'}
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save settings'}
        </button>
      </div>
      <p className="muted settings-note">Save first, then use “Test connection” to verify the provider answers.</p>
    </form>
  );
}

/** ── Editor ───────────────────────────────────────────────── */
export function EditorSettingsTab() {
  const [settings, setSettings] = useLocalStorage('xcode:editor', DEFAULT_SETTINGS);
  return (
    <div className="settings-form">
      <div className="settings-section-head">
        <h2>
          <KeyboardIcon width={18} height={18} /> Editor
        </h2>
        <p className="muted">These preferences are stored in this browser and apply to the playground and workspaces.</p>
      </div>
      <EditorSettings settings={settings} onChange={setSettings} onReset={() => setSettings(DEFAULT_SETTINGS)} inline />
    </div>
  );
}

/** ── Account ──────────────────────────────────────────────── */
export function AccountTab() {
  const { user, logout, setUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const signOutEverywhere = async () => {
    if (!window.confirm('Sign out of every device, including this one?')) return;
    try {
      await api.logoutAll();
      setUser(null);
      navigate('/');
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  return (
    <div className="settings-form">
      <div className="settings-section-head">
        <h2>
          <UserIcon width={18} height={18} /> Account
        </h2>
      </div>
      <dl className="settings-account">
        <div>
          <dt>Username</dt>
          <dd>{user?.username}</dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{user?.email}</dd>
        </div>
      </dl>
      <div className="settings-actions">
        <button type="button" className="btn" onClick={() => logout().then(() => navigate('/'))}>
          Log out
        </button>
        <button type="button" className="btn btn-ghost" onClick={signOutEverywhere}>
          Log out everywhere
        </button>
      </div>
    </div>
  );
}
