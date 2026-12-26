import { AnimatePresence, motion } from 'framer-motion';
import { formatDuration } from '../../lib/format.js';
import './Playground.css';

function statusBadge(result) {
  if (result.timedOut) return { cls: 'badge-amber', text: 'Timed out' };
  if (result.phase === 'compile') return { cls: 'badge-red', text: 'Compile error' };
  if (result.ok) return { cls: 'badge-green', text: `Exit ${result.exitCode}` };
  return { cls: 'badge-red', text: `Exit ${result.exitCode ?? '?'}` };
}

export function OutputPanel({ result, error, running }) {
  return (
    <div className="output-panel" data-testid="output-panel">
      <div className="output-head">
        <span className="output-title">{running ? 'Executing on the server' : result ? `Finished · ${result.phase}` : 'Ready'}</span>
        {running && (
          <span className="badge">
            <span className="spinner spinner-sm" /> Running…
          </span>
        )}
        {!running && result && (
          <span className="output-meta">
            <span className={`badge ${statusBadge(result).cls}`}>{statusBadge(result).text}</span>
            <span className="badge">{formatDuration(result.durationMs)}</span>
            {result.truncated && <span className="badge badge-amber">output truncated</span>}
          </span>
        )}
      </div>

      <div className="output-body mono">
        <AnimatePresence mode="wait">
          {error && (
            <motion.pre
              key="error"
              className="output-stderr"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              role="alert"
            >
              {error}
            </motion.pre>
          )}
          {!error && !result && !running && (
            <motion.p key="empty" className="output-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              Press <kbd>Run</kbd> or <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to execute your program.
            </motion.p>
          )}
          {!error && result && (
            <motion.div key="result" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              {result.stdout && <pre className="output-stdout">{result.stdout}</pre>}
              {result.stderr && <pre className="output-stderr">{result.stderr}</pre>}
              {!result.stdout && !result.stderr && <p className="output-empty">(program produced no output)</p>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
