import { useMemo } from 'react';
import { parseMarkdown } from '../../lib/markdown.js';
import { CopyIcon, ArrowRightIcon, RotateIcon } from '../Icons.jsx';

function Runs({ runs }) {
  return runs.map((run, i) => {
    if (run.type === 'code') return <code key={i} className="md-inline-code">{run.text}</code>;
    if (run.type === 'bold') return <strong key={i}>{run.text}</strong>;
    if (run.type === 'em') return <em key={i}>{run.text}</em>;
    return <span key={i}>{run.text}</span>;
  });
}

/** Renders assistant markdown. Code blocks get copy / insert / replace actions. */
export function Markdown({ text, onInsert, onReplace, onCopy }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div className="md">
      {blocks.map((block, i) => {
        switch (block.type) {
          case 'code':
            return (
              <div key={i} className="md-code" data-testid="md-code">
                <div className="md-code-head">
                  <span className="mono">{block.language || 'code'}</span>
                  <span className="md-code-actions">
                    <button type="button" className="md-action" onClick={() => onCopy?.(block.code)} title="Copy">
                      <CopyIcon width={13} height={13} /> Copy
                    </button>
                    {onInsert && (
                      <button type="button" className="md-action" onClick={() => onInsert(block.code)} title="Insert at cursor">
                        <ArrowRightIcon width={13} height={13} /> Insert
                      </button>
                    )}
                    {onReplace && (
                      <button type="button" className="md-action" onClick={() => onReplace(block.code)} title="Replace the whole file">
                        <RotateIcon width={13} height={13} /> Replace file
                      </button>
                    )}
                  </span>
                </div>
                <pre className="mono">{block.code}</pre>
              </div>
            );
          case 'heading': {
            const Tag = `h${Math.min(block.level + 2, 6)}`;
            return (
              <Tag key={i} className="md-heading">
                <Runs runs={block.runs} />
              </Tag>
            );
          }
          case 'list': {
            const Tag = block.ordered ? 'ol' : 'ul';
            return (
              <Tag key={i} className="md-list">
                {block.items.map((runs, j) => (
                  <li key={j}>
                    <Runs runs={runs} />
                  </li>
                ))}
              </Tag>
            );
          }
          default:
            return (
              <p key={i} className="md-p">
                <Runs runs={block.runs} />
              </p>
            );
        }
      })}
    </div>
  );
}
