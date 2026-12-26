import { THEMES } from '../../lib/monaco/themes.js';
import { FONT_SIZES } from '../../lib/languages.js';

export const DEFAULT_SETTINGS = { theme: 'xcode-dark', fontSize: 14, minimap: true, wordWrap: false, lint: true };

/** Popover with editor preferences. */
export function EditorSettings({ settings, onChange, onReset, inline = false }) {
  const set = (key) => (e) => onChange({ ...settings, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <div className={`settings-pop card${inline ? ' inline' : ''}`} role={inline ? 'group' : 'dialog'} aria-label="Editor settings">
      <div className="field">
        <label htmlFor="theme-select">Theme</label>
        <select id="theme-select" className="select" value={settings.theme} onChange={set('theme')}>
          <optgroup label="Dark">
            {THEMES.filter((t) => t.dark).map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Light">
            {THEMES.filter((t) => !t.dark).map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      <div className="field">
        <label htmlFor="font-select">Font size</label>
        <select
          id="font-select"
          className="select"
          value={settings.fontSize}
          onChange={(e) => onChange({ ...settings, fontSize: Number(e.target.value) })}
        >
          {FONT_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}px
            </option>
          ))}
        </select>
      </div>
      <label className="toggle">
        <input type="checkbox" checked={settings.minimap} onChange={set('minimap')} /> Minimap
      </label>
      <label className="toggle">
        <input type="checkbox" checked={settings.wordWrap} onChange={set('wordWrap')} /> Word wrap
      </label>
      <label className="toggle">
        <input type="checkbox" checked={settings.lint} onChange={set('lint')} /> Live diagnostics
      </label>
      <button type="button" className="btn btn-sm btn-ghost" onClick={onReset}>
        Reset to defaults
      </button>
    </div>
  );
}

export const SHORTCUTS = [
  ['Ctrl / ⌘ + Enter', 'Run program'],
  ['Ctrl / ⌘ + S', 'Save & share'],
  ['Ctrl / ⌘ + Space', 'Trigger suggestions'],
  ['Ctrl / ⌘ + F', 'Find / replace'],
  ['Shift + Alt + F', 'Format document'],
  ['F1', 'Command palette'],
  ['Ctrl / ⌘ + /', 'Toggle comment'],
  ['Alt + ↑ / ↓', 'Move line'],
  ['Ctrl / ⌘ + D', 'Add selection to next match'],
  ['Ctrl / ⌘ + Shift + K', 'Delete line'],
  ['Ctrl / ⌘ + G', 'Go to line'],
  ['F8', 'Go to next problem'],
];

export function ShortcutsPopover() {
  return (
    <div className="settings-pop card shortcuts-pop" role="dialog" aria-label="Keyboard shortcuts">
      <h4>Keyboard shortcuts</h4>
      <dl>
        {SHORTCUTS.map(([keys, label]) => (
          <div key={keys}>
            <dt>
              <kbd>{keys}</kbd>
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
