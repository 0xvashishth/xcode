import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { renderWithProviders, SAMPLE_QUIZ } from '../../test/utils.jsx';
import { QuestionCard } from './QuestionCard.jsx';
import { ScoreCard } from './ScoreCard.jsx';
import { Leaderboard } from './Leaderboard.jsx';

describe('QuestionCard', () => {
  it('renders choices with letters and reports selections', () => {
    const onSelect = vi.fn();
    render(<QuestionCard question={SAMPLE_QUIZ.questions[0]} number={1} selected="echo" onSelect={onSelect} />);
    expect(screen.getByText('Q1')).toBeInTheDocument();
    expect(screen.getByText('What prints?')).toBeInTheDocument();
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('echo').closest('button')).toHaveClass('selected');
    fireEvent.click(screen.getByText('print'));
    expect(onSelect).toHaveBeenCalledWith('print');
  });
});

describe('ScoreCard', () => {
  const result = {
    score: 1,
    total: 2,
    percentage: 50,
    player: 'Grace',
    results: [
      { questionId: 11, given: 'print', correctAnswer: 'print', correct: true },
      { questionId: 12, given: null, correctAnswer: '.py', correct: false },
      { questionId: 99, given: 'x', correctAnswer: 'y', correct: false },
    ],
  };

  it('shows the score, grade, review and retry', () => {
    const onRetry = vi.fn();
    renderWithProviders(<ScoreCard result={result} questions={SAMPLE_QUIZ.questions} onRetry={onRetry} />);
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText(/Good effort/)).toBeInTheDocument();
    expect(screen.getByText(/You scored 1 \/ 2/)).toBeInTheDocument();
    expect(screen.getByText(/Nice work, Grace/)).toBeInTheDocument();
    expect(screen.getByText('No answer')).toBeInTheDocument();
    expect(screen.getByText('Question 99')).toBeInTheDocument();
    expect(document.querySelectorAll('.review-item.correct')).toHaveLength(1);
    expect(document.querySelectorAll('.review-item.wrong')).toHaveLength(2);
    fireEvent.click(screen.getByText(/Play again/));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: /All quizzes/ })).toHaveAttribute('href', '/quizzes');
  });

  it('omits the greeting for anonymous players', () => {
    renderWithProviders(<ScoreCard result={{ ...result, player: 'Anonymous' }} questions={[]} onRetry={() => {}} />);
    expect(screen.queryByText(/Nice work/)).toBeNull();
  });
});

describe('Leaderboard', () => {
  it('shows an empty state', () => {
    render(<Leaderboard attempts={[]} />);
    expect(screen.getByText(/No attempts yet/)).toBeInTheDocument();
  });

  it('ranks attempts with medals and highlights the current one', () => {
    const attempts = Array.from({ length: 4 }, (_, i) => ({
      id: i + 1,
      player: `p${i + 1}`,
      score: 4 - i,
      total: 4,
      percentage: (4 - i) * 25,
      createdAt: '2024-01-01T00:00:00Z',
    }));
    render(<Leaderboard attempts={attempts} highlightId={2} />);
    expect(screen.getByText('🥇')).toBeInTheDocument();
    expect(screen.getByText('#4')).toBeInTheDocument();
    expect(screen.getByText('p2').closest('li')).toHaveClass('me');
    expect(screen.getByText('p1').closest('li')).not.toHaveClass('me');
    expect(screen.getAllByText('Jan 1, 2024')).toHaveLength(4);
  });
});
