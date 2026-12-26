/* Test double for react-ace: a plain textarea that honours the props we use. */
export default function AceEditorStub({ value, onChange, mode, theme, fontSize, commands }) {
  return (
    <textarea
      data-testid="ace-editor"
      data-mode={mode}
      data-theme={theme}
      data-fontsize={fontSize}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.ctrlKey) commands?.find((c) => c.name === 'run')?.exec();
      }}
    />
  );
}
