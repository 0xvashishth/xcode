import { Link } from 'react-router-dom';
import { ArrowRightIcon } from './Icons.jsx';
import { pluralize } from '../lib/format.js';
import './QuizCard.css';

const GLYPHS = { html: '</>', python: 'Py', cpp: 'C++', nodejs: 'JS', php: 'php', c: 'C' };

export function QuizCard({ quiz }) {
  return (
    <Link
      to={`/quizzes/${quiz.slug}`}
      className="quiz-card card glow-card"
      style={{ '--accent-color': quiz.accent }}
      data-testid={`quiz-card-${quiz.slug}`}
    >
      <div className="quiz-card-top">
        <span className="quiz-glyph mono">{GLYPHS[quiz.icon] ?? quiz.title.slice(0, 2)}</span>
        <span className="badge">{pluralize(quiz.questionCount, 'question')}</span>
      </div>
      <h3>{quiz.title}</h3>
      <p>{quiz.description}</p>
      <div className="quiz-card-foot">
        <span className="muted">
          {quiz.attemptCount > 0
            ? `${pluralize(quiz.attemptCount, 'attempt')} · avg ${quiz.averageScore}%`
            : 'Be the first to try it'}
        </span>
        <span className="quiz-card-cta">
          Start <ArrowRightIcon width={16} height={16} />
        </span>
      </div>
    </Link>
  );
}
