import { TrophyIcon } from '../Icons.jsx';
import { formatDate } from '../../lib/format.js';
import './Quiz.css';

const MEDALS = ['🥇', '🥈', '🥉'];

export function Leaderboard({ attempts = [], highlightId }) {
  return (
    <aside className="leaderboard card" aria-label="Leaderboard">
      <div className="leaderboard-head">
        <TrophyIcon /> <span>Leaderboard</span>
      </div>
      {attempts.length === 0 ? (
        <p className="muted leaderboard-empty">No attempts yet — be the first!</p>
      ) : (
        <ol className="leaderboard-list">
          {attempts.map((attempt, i) => (
            <li key={attempt.id} className={attempt.id === highlightId ? 'me' : ''}>
              <span className="leaderboard-rank">{MEDALS[i] ?? `#${i + 1}`}</span>
              <span className="leaderboard-player">
                {attempt.player}
                <small className="muted">{formatDate(attempt.createdAt)}</small>
              </span>
              <span className="leaderboard-score mono">{attempt.percentage}%</span>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
