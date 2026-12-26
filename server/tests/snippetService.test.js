import { describe, it, expect, beforeEach } from 'vitest';
import { createDatabase } from '../src/db/connection.js';
import { createSnippetService, generateSnippetId } from '../src/services/snippetService.js';

describe('generateSnippetId', () => {
  it('produces url-safe ids of the requested length', () => {
    const id = generateSnippetId();
    expect(id).toMatch(/^[a-z0-9]{8}$/);
    expect(generateSnippetId(12).length).toBe(12);
    expect(new Set(Array.from({ length: 50 }, () => generateSnippetId())).size).toBe(50);
  });
});

describe('snippetService', () => {
  let snippets;
  beforeEach(() => {
    snippets = createSnippetService(createDatabase(':memory:', { seed: false }), { maxCodeLength: 100 });
  });

  it('saves and loads snippets', () => {
    const saved = snippets.create({ language: 'python', code: 'print(1)', title: '  Hello  ', stdin: 'x' });
    expect(saved).toMatchObject({ language: 'python', code: 'print(1)', title: 'Hello', stdin: 'x' });
    expect(saved.id).toMatch(/^[a-z0-9]{8}$/);
    expect(snippets.get(saved.id)).toEqual(saved);
  });

  it('applies defaults for title and stdin', () => {
    const saved = snippets.create({ language: 'c', code: 'int main(){}' });
    expect(saved.title).toBe('');
    expect(saved.stdin).toBe('');
  });

  it('validates input', () => {
    expect(() => snippets.create({ language: 'brainfuck', code: 'x' })).toThrow(/language/i);
    expect(() => snippets.create({ language: 'c', code: '' })).toThrow(/code/);
    expect(() => snippets.create({ language: 'c', code: 'x'.repeat(101) })).toThrow(/maximum/);
    expect(() => snippets.create({ language: 'c', code: 'x', stdin: 1 })).toThrow(/stdin/);
    expect(() => snippets.create()).toThrow();
  });

  it('truncates long titles', () => {
    expect(snippets.create({ language: 'c', code: 'x', title: 't'.repeat(200) }).title.length).toBe(120);
  });

  it('throws 404 for unknown ids', () => {
    expect(() => snippets.get('missing1')).toThrow(/not found/);
  });
});
