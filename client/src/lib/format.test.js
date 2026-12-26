import { describe, it, expect } from 'vitest';
import { formatDate, formatDuration, formatNumber, percentage, pluralize } from './format.js';
import { DEFAULT_LANGUAGE, EDITOR_THEMES, FONT_SIZES, LANGUAGES, getLanguage } from './languages.js';

describe('format helpers', () => {
  it('formats durations', () => {
    expect(formatDuration(12)).toBe('12 ms');
    expect(formatDuration(999.6)).toBe('1000 ms');
    expect(formatDuration(1500)).toBe('1.50 s');
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(NaN)).toBe('—');
  });

  it('formats numbers and dates', () => {
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(formatNumber(undefined)).toBe('0');
    expect(formatDate('2024-03-05T10:00:00Z')).toMatch(/Mar 5, 2024/);
    expect(formatDate('')).toBe('');
    expect(formatDate('garbage')).toBe('');
  });

  it('computes percentages and plurals', () => {
    expect(percentage(1, 3)).toBe(33);
    expect(percentage(0, 0)).toBe(0);
    expect(pluralize(1, 'question')).toBe('1 question');
    expect(pluralize(2, 'question')).toBe('2 questions');
    expect(pluralize(3, 'quiz', 'quizzes')).toBe('3 quizzes');
  });
});

describe('language config', () => {
  it('exposes five languages with samples', () => {
    expect(LANGUAGES.map((l) => l.id)).toEqual(['c', 'cpp', 'python', 'javascript', 'php']);
    for (const language of LANGUAGES) {
      expect(language.sample.length).toBeGreaterThan(10);
      expect(language.mode).toBeTruthy();
    }
    expect(EDITOR_THEMES.length).toBeGreaterThan(5);
    expect(FONT_SIZES).toContain(14);
  });

  it('falls back to the default language', () => {
    expect(getLanguage('cpp').label).toBe('C++');
    expect(getLanguage('rust').id).toBe(DEFAULT_LANGUAGE);
  });
});
