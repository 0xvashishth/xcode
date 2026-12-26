import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { gradeFor } from '../../lib/quizEngine.js';
import { CheckIcon, XIcon, RotateIcon, ArrowLeftIcon } from '../Icons.jsx';
import './Quiz.css';

export function ScoreCard({ result, questions, onRetry }) {
  const grade = gradeFor(result.percentage);
  const byId = new Map(questions.map((q) => [q.id, q]));
  const circumference = 2 * Math.PI * 54;

  return (
    <motion.div
      className="score card"
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4 }}
      data-testid="score-card"
    >
      <div className="score-head">
        <div className="score-ring">
          <svg viewBox="0 0 120 120" width="140" height="140" aria-hidden="true">
            <circle cx="60" cy="60" r="54" stroke="rgba(255,255,255,0.08)" strokeWidth="10" fill="none" />
            <motion.circle
              cx="60"
              cy="60"
              r="54"
              stroke="url(#score-grad)"
              strokeWidth="10"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: circumference * (1 - result.percentage / 100) }}
              transition={{ duration: 1.2, ease: 'easeOut', delay: 0.2 }}
              transform="rotate(-90 60 60)"
            />
            <defs>
              <linearGradient id="score-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#ff3cf0" />
                <stop offset="1" stopColor="#22d3ee" />
              </linearGradient>
            </defs>
          </svg>
          <div className="score-ring-value">
            <span>{result.percentage}%</span>
          </div>
        </div>
        <div>
          <span className={`badge badge-${grade.tone}`}>
            {grade.emoji} {grade.label}
          </span>
          <h2>
            You scored {result.score} / {result.total}
          </h2>
          <p className="muted">
            {result.player !== 'Anonymous' ? `Nice work, ${result.player}! ` : ''}
            Review the answers below, then try again to beat your score.
          </p>
          <div className="score-actions">
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              <RotateIcon width={16} height={16} /> Play again
            </button>
            <Link to="/quizzes" className="btn">
              <ArrowLeftIcon width={16} height={16} /> All quizzes
            </Link>
          </div>
        </div>
      </div>

      <ol className="review">
        {result.results.map((r, i) => {
          const question = byId.get(r.questionId);
          return (
            <li key={r.questionId} className={`review-item ${r.correct ? 'correct' : 'wrong'}`}>
              <span className="review-icon">{r.correct ? <CheckIcon width={16} height={16} /> : <XIcon width={16} height={16} />}</span>
              <div>
                <p className="review-q">
                  <span className="mono muted">{i + 1}.</span> {question?.text ?? `Question ${r.questionId}`}
                </p>
                <p className="review-a">
                  {r.correct ? (
                    <span className="ok">{r.given}</span>
                  ) : (
                    <>
                      <span className="bad">{r.given ?? 'No answer'}</span>
                      <span className="muted"> → </span>
                      <span className="ok">{r.correctAnswer}</span>
                    </>
                  )}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </motion.div>
  );
}
