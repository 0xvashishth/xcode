import { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTypewriter } from '../../hooks/useTypewriter.js';

const SNIPPETS = [
  { lang: 'python', file: 'main.py', code: 'print("Hello from xcode!")', output: 'Hello from xcode!' },
  { lang: 'javascript', file: 'main.js', code: 'console.log([1,2,3].map(n => n * 2))', output: '[ 2, 4, 6 ]' },
  { lang: 'c', file: 'main.c', code: 'printf("%d\\n", 6 * 7);', output: '42' },
  { lang: 'cpp', file: 'main.cpp', code: 'std::cout << "C++17 ready" << std::endl;', output: 'C++17 ready' },
  { lang: 'typescript', file: 'main.ts', code: 'const n: number = 6 * 7; console.log(n);', output: '42' },
  { lang: 'java', file: 'Main.java', code: 'System.out.println("Hello from Java");', output: 'Hello from Java' },
  { lang: 'go', file: 'main.go', code: 'fmt.Println("Go says hi")', output: 'Go says hi' },
  { lang: 'rust', file: 'main.rs', code: 'println!("{}", "Rust is fast");', output: 'Rust is fast' },
  { lang: 'php', file: 'main.php', code: 'echo strtoupper("php works too");', output: 'PHP WORKS TOO' },
];

export function CodeWindow() {
  const codes = useMemo(() => SNIPPETS.map((s) => s.code), []);
  const { text, index } = useTypewriter(codes, { typeSpeed: 45, deleteSpeed: 15, pause: 2200 });
  const current = SNIPPETS[index];
  const complete = text === current.code;

  return (
    <div className="code-window" data-testid="code-window">
      <div className="code-window-bar">
        <span className="dot red" />
        <span className="dot amber" />
        <span className="dot green" />
        <span className="code-window-file mono">{current.file}</span>
        <span className="badge code-window-lang">{current.lang}</span>
      </div>
      <pre className="code-window-body mono">
        <span className="line-no">1</span>
        <code>
          {text}
          <span className="caret" aria-hidden="true" />
        </code>
      </pre>
      <div className="code-window-out mono">
        <div className="code-window-out-head">
          <span className="prompt">▶ run</span>
          <AnimatePresence mode="wait">
            {complete && (
              <motion.span
                key={`${index}-status`}
                className="badge badge-green"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
              >
                exit 0 · 12 ms
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <AnimatePresence mode="wait">
          {complete ? (
            <motion.div
              key={`${index}-out`}
              className="code-window-output"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {current.output}
            </motion.div>
          ) : (
            <div className="code-window-output muted" key="waiting">
              waiting for input…
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
