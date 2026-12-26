import { describe, it, expect } from 'vitest';
import { extractCodeBlocks, parseInline, parseMarkdown } from './markdown.js';

describe('markdown', () => {
  it('extracts fenced code blocks', () => {
    const md = 'Intro\n```python\nprint(1)\n```\ntext\n```\nplain\n```';
    expect(extractCodeBlocks(md)).toEqual([{ language: 'python', code: 'print(1)' }, { language: '', code: 'plain' }]);
    expect(extractCodeBlocks(null)).toEqual([]);
  });

  it('parses inline runs', () => {
    expect(parseInline('a `b` **c** *d* __e__ _f_ g')).toEqual([
      { type: 'text', text: 'a ' }, { type: 'code', text: 'b' }, { type: 'text', text: ' ' }, { type: 'bold', text: 'c' }, { type: 'text', text: ' ' },
      { type: 'em', text: 'd' }, { type: 'text', text: ' ' }, { type: 'bold', text: 'e' }, { type: 'text', text: ' ' }, { type: 'em', text: 'f' }, { type: 'text', text: ' g' },
    ]);
    expect(parseInline('plain')).toEqual([{ type: 'text', text: 'plain' }]);
  });

  it('parses blocks', () => {
    const md = '# Title\n\nPara one\nstill para\n\n- a\n- **b**\n\n1. one\n2. two\n```js\nlet x;\n```\nunterminated\n```py\ncode';
    expect(parseMarkdown(md)).toEqual([
      { type: 'heading', level: 1, runs: [{ type: 'text', text: 'Title' }] },
      { type: 'paragraph', runs: [{ type: 'text', text: 'Para one\nstill para' }] },
      { type: 'list', ordered: false, items: [[{ type: 'text', text: 'a' }], [{ type: 'bold', text: 'b' }]] },
      { type: 'list', ordered: true, items: [[{ type: 'text', text: 'one' }], [{ type: 'text', text: 'two' }]] },
      { type: 'code', language: 'js', code: 'let x;' },
      { type: 'paragraph', runs: [{ type: 'text', text: 'unterminated' }] },
      { type: 'code', language: 'py', code: 'code' },
    ]);
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown(undefined)).toEqual([]);
  });
});
