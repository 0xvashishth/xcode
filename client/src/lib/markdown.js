/**
 * Minimal markdown parser for assistant replies – fenced code blocks,
 * headings, lists, paragraphs and inline code/bold/italic. Returns a block
 * tree that the Markdown component renders (no HTML strings, no XSS surface).
 */

export function extractCodeBlocks(markdown) {
  const blocks = [];
  const re = /```([\w+#.-]*)[^\n]*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(String(markdown ?? ''))) !== null) {
    blocks.push({ language: m[1].toLowerCase(), code: m[2].replace(/\n$/, '') });
  }
  return blocks;
}

/** Split inline text into runs: { type: 'text' | 'code' | 'bold' | 'em', text }. */
export function parseInline(text) {
  const runs = [];
  const re = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(__[^_\n]+__)|(_[^_\n]+_)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) runs.push({ type: 'text', text: text.slice(last, m.index) });
    const token = m[0];
    if (token.startsWith('`')) runs.push({ type: 'code', text: token.slice(1, -1) });
    else if (token.startsWith('**') || token.startsWith('__')) runs.push({ type: 'bold', text: token.slice(2, -2) });
    else runs.push({ type: 'em', text: token.slice(1, -1) });
    last = m.index + token.length;
  }
  if (last < text.length) runs.push({ type: 'text', text: text.slice(last) });
  return runs;
}

export function parseMarkdown(markdown) {
  const lines = String(markdown ?? '').replace(/\r/g, '').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^```([\w+#.-]*)/);
    if (fence) {
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1; // closing fence (or EOF)
      blocks.push({ type: 'code', language: fence[1].toLowerCase(), code: code.join('\n') });
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, runs: parseInline(heading[2]) });
      i += 1;
      continue;
    }
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, '')));
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() !== '' && !lines[i].startsWith('```') && !/^(#{1,6})\s/.test(lines[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', runs: parseInline(para.join('\n')) });
  }
  return blocks;
}
