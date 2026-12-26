/**
 * Pure state helpers for the quiz player. Kept free of React so they can be
 * unit-tested in isolation and reused by any UI.
 */

export function createQuizState(questions = []) {
  return {
    index: 0,
    answers: {},
    total: questions.length,
    finished: questions.length === 0,
  };
}

export function answerQuestion(state, questionId, choice) {
  if (state.finished) return state;
  const answers = { ...state.answers, [questionId]: choice };
  const index = state.index + 1;
  return { ...state, answers, index, finished: index >= state.total };
}

export function goBack(state) {
  if (state.index === 0 || state.finished) return state;
  return { ...state, index: state.index - 1 };
}

export function progress(state) {
  if (state.total === 0) return 0;
  return Math.round((Math.min(state.index, state.total) / state.total) * 100);
}

export function progressLabel(state) {
  const current = Math.min(state.index + 1, state.total);
  return `Question ${current} of ${state.total}`;
}

/** Human-friendly grade for a percentage score. */
export function gradeFor(percentage) {
  if (percentage >= 90) return { label: 'Outstanding', emoji: '🏆', tone: 'green' };
  if (percentage >= 75) return { label: 'Great job', emoji: '🎉', tone: 'green' };
  if (percentage >= 50) return { label: 'Good effort', emoji: '👍', tone: 'amber' };
  return { label: 'Keep practising', emoji: '📚', tone: 'red' };
}
