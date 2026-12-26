/**
 * Editor themes. Custom themes are generated from a compact palette so they
 * stay consistent across languages; a few Monaco built-ins are listed too.
 */
function makeTheme(base, p) {
  return {
    base,
    inherit: true,
    rules: [
      { token: '', foreground: p.fg, background: p.bg },
      { token: 'comment', foreground: p.comment, fontStyle: 'italic' },
      { token: 'keyword', foreground: p.keyword },
      { token: 'keyword.control', foreground: p.keyword },
      { token: 'keyword.flow', foreground: p.keyword },
      { token: 'operator', foreground: p.operator ?? p.fg },
      { token: 'string', foreground: p.string },
      { token: 'string.escape', foreground: p.number },
      { token: 'number', foreground: p.number },
      { token: 'number.hex', foreground: p.number },
      { token: 'constant', foreground: p.number },
      { token: 'type', foreground: p.type },
      { token: 'type.identifier', foreground: p.type },
      { token: 'entity.name.type', foreground: p.type },
      { token: 'identifier', foreground: p.fg },
      { token: 'variable', foreground: p.variable ?? p.fg },
      { token: 'variable.predefined', foreground: p.type },
      { token: 'function', foreground: p.fn },
      { token: 'entity.name.function', foreground: p.fn },
      { token: 'support.function', foreground: p.fn },
      { token: 'tag', foreground: p.keyword },
      { token: 'attribute.name', foreground: p.type },
      { token: 'attribute.value', foreground: p.string },
      { token: 'delimiter', foreground: p.delimiter ?? p.fg },
      { token: 'delimiter.bracket', foreground: p.delimiter ?? p.fg },
      { token: 'annotation', foreground: p.type },
      { token: 'namespace', foreground: p.type },
      { token: 'regexp', foreground: p.string },
      { token: 'metatag', foreground: p.keyword },
      { token: 'predefined', foreground: p.type },
      { token: 'invalid', foreground: 'ff5370' },
    ],
    colors: {
      'editor.background': `#${p.bg}`,
      'editor.foreground': `#${p.fg}`,
      'editorLineNumber.foreground': `#${p.lineNo}`,
      'editorLineNumber.activeForeground': `#${p.fg}`,
      'editorCursor.foreground': `#${p.cursor ?? p.keyword}`,
      'editor.selectionBackground': `#${p.selection}`,
      'editor.inactiveSelectionBackground': `#${p.selection}80`,
      'editor.lineHighlightBackground': `#${p.lineHighlight}`,
      'editor.lineHighlightBorder': '#00000000',
      'editorIndentGuide.background1': `#${p.guide ?? p.lineNo}40`,
      'editorIndentGuide.activeBackground1': `#${p.guide ?? p.lineNo}90`,
      'editorGutter.background': `#${p.bg}`,
      'editorWidget.background': `#${p.widget ?? p.bg}`,
      'editorSuggestWidget.background': `#${p.widget ?? p.bg}`,
      'editorSuggestWidget.selectedBackground': `#${p.selection}`,
      'editorHoverWidget.background': `#${p.widget ?? p.bg}`,
      'minimap.background': `#${p.bg}`,
      'scrollbarSlider.background': `#${p.lineNo}40`,
      'scrollbarSlider.hoverBackground': `#${p.lineNo}70`,
      'editorBracketMatch.border': `#${p.keyword}80`,
      'editorBracketMatch.background': `#${p.keyword}20`,
      'editorError.foreground': '#ff6b6b',
      'editorWarning.foreground': '#f5a524',
      'editorInfo.foreground': '#5a8dee',
    },
  };
}

export const CUSTOM_THEMES = {
  'xcode-dark': makeTheme('vs-dark', {
    bg: '0e1016', fg: 'd9dce6', comment: '626a80', keyword: 'a99bff', string: '9ad0a0', number: 'f0b06c',
    type: '7fc6e0', fn: '8fb4ff', operator: 'b8bcc8', lineNo: '3f4556', selection: '2c3150', lineHighlight: '161a24',
    widget: '14171f', cursor: 'c5baff',
  }),
  'one-dark': makeTheme('vs-dark', {
    bg: '282c34', fg: 'abb2bf', comment: '5c6370', keyword: 'c678dd', string: '98c379', number: 'd19a66',
    type: 'e5c07b', fn: '61afef', operator: '56b6c2', lineNo: '495162', selection: '3e4451', lineHighlight: '2c313c', widget: '21252b',
  }),
  dracula: makeTheme('vs-dark', {
    bg: '282a36', fg: 'f8f8f2', comment: '6272a4', keyword: 'ff79c6', string: 'f1fa8c', number: 'bd93f9',
    type: '8be9fd', fn: '50fa7b', operator: 'ff79c6', lineNo: '6272a4', selection: '44475a', lineHighlight: '2f3140', widget: '21222c',
  }),
  monokai: makeTheme('vs-dark', {
    bg: '272822', fg: 'f8f8f2', comment: '75715e', keyword: 'f92672', string: 'e6db74', number: 'ae81ff',
    type: '66d9ef', fn: 'a6e22e', operator: 'f92672', lineNo: '90908a', selection: '49483e', lineHighlight: '3e3d32', widget: '1e1f1c',
  }),
  'github-dark': makeTheme('vs-dark', {
    bg: '0d1117', fg: 'c9d1d9', comment: '8b949e', keyword: 'ff7b72', string: 'a5d6ff', number: '79c0ff',
    type: 'ffa657', fn: 'd2a8ff', operator: 'c9d1d9', lineNo: '484f58', selection: '264f78', lineHighlight: '161b22', widget: '161b22',
  }),
  'night-owl': makeTheme('vs-dark', {
    bg: '011627', fg: 'd6deeb', comment: '637777', keyword: 'c792ea', string: 'ecc48d', number: 'f78c6c',
    type: 'ffcb8b', fn: '82aaff', operator: '7fdbca', lineNo: '4b6479', selection: '1d3b53', lineHighlight: '0b2942', widget: '01111d',
  }),
  'solarized-dark': makeTheme('vs-dark', {
    bg: '002b36', fg: '839496', comment: '586e75', keyword: '859900', string: '2aa198', number: 'd33682',
    type: 'b58900', fn: '268bd2', operator: '93a1a1', lineNo: '586e75', selection: '073642', lineHighlight: '073642', widget: '00212b',
  }),
  'github-light': makeTheme('vs', {
    bg: 'ffffff', fg: '24292f', comment: '6e7781', keyword: 'cf222e', string: '0a3069', number: '0550ae',
    type: '953800', fn: '8250df', operator: '24292f', lineNo: '8c959f', selection: 'b6d7ff', lineHighlight: 'f6f8fa', widget: 'f6f8fa',
  }),
  'solarized-light': makeTheme('vs', {
    bg: 'fdf6e3', fg: '657b83', comment: '93a1a1', keyword: '859900', string: '2aa198', number: 'd33682',
    type: 'b58900', fn: '268bd2', operator: '586e75', lineNo: '93a1a1', selection: 'eee8d5', lineHighlight: 'eee8d5', widget: 'eee8d5',
  }),
};

export const THEMES = [
  { id: 'xcode-dark', label: 'xcode Dark', dark: true },
  { id: 'one-dark', label: 'One Dark', dark: true },
  { id: 'dracula', label: 'Dracula', dark: true },
  { id: 'monokai', label: 'Monokai', dark: true },
  { id: 'github-dark', label: 'GitHub Dark', dark: true },
  { id: 'night-owl', label: 'Night Owl', dark: true },
  { id: 'solarized-dark', label: 'Solarized Dark', dark: true },
  { id: 'vs-dark', label: 'VS Code Dark', dark: true },
  { id: 'hc-black', label: 'High Contrast', dark: true },
  { id: 'github-light', label: 'GitHub Light', dark: false },
  { id: 'solarized-light', label: 'Solarized Light', dark: false },
  { id: 'vs', label: 'VS Code Light', dark: false },
];

export const DEFAULT_THEME = 'xcode-dark';

export function registerThemes(monaco) {
  for (const [id, theme] of Object.entries(CUSTOM_THEMES)) {
    monaco.editor.defineTheme(id, theme);
  }
}
