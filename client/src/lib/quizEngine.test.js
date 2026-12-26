import { describe, it, expect } from 'vitest';
import { answerQuestion, createQuizState, goBack, gradeFor, progress, progressLabel } from './quizEngine.js';

const questions = [{ id: 1 }, { id: 2 }, { id: 3 }];

describe('quizEngine', () => {
  it('creates initial state', () => {
    expect(createQuizState(questions)).toEqual({ index: 0, answers: {}, total: 3, finished: false });
    expect(createQuizState([]).finished).toBe(true);
    expect(createQuizState().total).toBe(0);
  });

  it('records answers and advances until finished', () => {
    let state = createQuizState(questions);
    state = answerQuestion(state, 1, 'a');
    expect(state).toMatchObject({ index: 1, answers: { 1: 'a' }, finished: false });
    state = answerQuestion(state, 2, 'b');
    state = answerQuestion(state, 3, 'c');
    expect(state.finished).toBe(true);
    expect(state.answers).toEqual({ 1: 'a', 2: 'b', 3: 'c' });
    // answering after finishing is a no-op
    expect(answerQuestion(state, 3, 'z')).toBe(state);
  });

  it('allows going back and changing an answer', () => {
    let state = answerQuestion(createQuizState(questions), 1, 'a');
    state = goBack(state);
    expect(state.index).toBe(0);
    state = answerQuestion(state, 1, 'changed');
    expect(state.answers[1]).toBe('changed');
    expect(goBack(createQuizState(questions)).index).toBe(0);
    const done = { ...createQuizState(questions), index: 3, finished: true };
    expect(goBack(done)).toBe(done);
  });

  it('computes progress', () => {
    let state = createQuizState(questions);
    expect(progress(state)).toBe(0);
    expect(progressLabel(state)).toBe('Question 1 of 3');
    state = answerQuestion(state, 1, 'a');
    expect(progress(state)).toBe(33);
    expect(progressLabel(state)).toBe('Question 2 of 3');
    state = answerQuestion(answerQuestion(state, 2, 'b'), 3, 'c');
    expect(progress(state)).toBe(100);
    expect(progressLabel(state)).toBe('Question 3 of 3');
    expect(progress(createQuizState([]))).toBe(0);
  });

  it('grades percentages', () => {
    expect(gradeFor(100)).toMatchObject({ label: 'Outstanding', tone: 'green' });
    expect(gradeFor(80)).toMatchObject({ label: 'Great job' });
    expect(gradeFor(50)).toMatchObject({ label: 'Good effort', tone: 'amber' });
    expect(gradeFor(10)).toMatchObject({ label: 'Keep practising', tone: 'red' });
  });
});
