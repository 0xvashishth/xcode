import AceEditor from 'react-ace';
import 'ace-builds/src-noconflict/ace';
import 'ace-builds/src-noconflict/mode-c_cpp';
import 'ace-builds/src-noconflict/mode-python';
import 'ace-builds/src-noconflict/mode-javascript';
import 'ace-builds/src-noconflict/mode-php';
import 'ace-builds/src-noconflict/theme-one_dark';
import 'ace-builds/src-noconflict/theme-dracula';
import 'ace-builds/src-noconflict/theme-monokai';
import 'ace-builds/src-noconflict/theme-nord_dark';
import 'ace-builds/src-noconflict/theme-tomorrow_night';
import 'ace-builds/src-noconflict/theme-solarized_dark';
import 'ace-builds/src-noconflict/theme-solarized_light';
import 'ace-builds/src-noconflict/theme-xcode';
import 'ace-builds/src-noconflict/theme-github';
import 'ace-builds/src-noconflict/theme-eclipse';
import 'ace-builds/src-noconflict/theme-kr_theme';
import 'ace-builds/src-noconflict/ext-language_tools';

/** Thin wrapper around react-ace with the options the playground needs. */
export function CodeEditor({ value, onChange, mode, theme, fontSize, onRun, height = '100%' }) {
  return (
    <AceEditor
      name="xcode-editor"
      mode={mode}
      theme={theme}
      value={value}
      onChange={onChange}
      fontSize={fontSize}
      width="100%"
      height={height}
      showPrintMargin={false}
      highlightActiveLine
      editorProps={{ $blockScrolling: true }}
      setOptions={{
        enableBasicAutocompletion: true,
        enableLiveAutocompletion: true,
        enableSnippets: false,
        showLineNumbers: true,
        tabSize: 4,
        useWorker: false,
      }}
      commands={[
        {
          name: 'run',
          bindKey: { win: 'Ctrl-Enter', mac: 'Cmd-Enter' },
          exec: () => onRun?.(),
        },
      ]}
    />
  );
}
