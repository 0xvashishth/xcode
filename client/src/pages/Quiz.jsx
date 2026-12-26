import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { api } from '../lib/api.js';
import { answerQuestion, createQuizState, goBack, progress, progressLabel } from '../lib/quizEngine.js';
import { useLocalStorage } from '../hooks/useLocalStorage.js';
import { QuestionCard } from '../components/quiz/QuestionCard.jsx';
import { ScoreCard } from '../components/quiz/ScoreCard.jsx';
import { Leaderboard } from '../components/quiz/Leaderboard.jsx';
import { Loader, ErrorState } from '../components/Loader.jsx';
import { ArrowLeftIcon } from '../components/Icons.jsx';
import '../components/quiz/Quiz.css';

export function Quiz() {
  const { slug } = useParams();
  const [quiz, setQuiz] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [error, setError] = useState(null);
  const [state, setState] = useState(() => createQuizState([]));
  const [result, setResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [player, setPlayer] = useLocalStorage('xcode:player', '');

  const loadAttempts = useCallback(() => {
    api.attempts(slug, 10).then(setAttempts).catch(() => setAttempts([]));
  }, [slug]);

  useEffect(() => {
    const controller = new AbortController();
    setQuiz(null);
    setError(null);
    setResult(null);
    api
      .quiz(slug, { signal: controller.signal })
      .then((data) => {
        setQuiz(data);
        setState(createQuizState(data.questions));
      })
      .catch((err) => err.name !== 'AbortError' && setError(err));
    loadAttempts();
    return () => controller.abort();
  }, [slug, loadAttempts]);

  useEffect(() => {
    if (!quiz || !state.finished || result || submitting) return;
    setSubmitting(true);
    api
      .submitQuiz(slug, { answers: state.answers, player })
      .then((data) => {
        setResult(data);
        loadAttempts();
      })
      .catch((err) => setError(err))
      .finally(() => setSubmitting(false));
  }, [quiz, state, result, submitting, slug, player, loadAttempts]);

  const retry = () => {
    setResult(null);
    setState(createQuizState(quiz.questions));
  };

  if (error) {
    return (
      <div className="page container">
        <ErrorState
          title={error.status === 404 ? 'Quiz not found' : 'Something went wrong'}
          message={error.message}
          onRetry={error.status === 404 ? undefined : () => window.location.reload()}
        />
        <p style={{ textAlign: 'center' }}>
          <Link to="/quizzes" className="btn btn-sm">
            <ArrowLeftIcon width={16} height={16} /> Back to quizzes
          </Link>
        </p>
      </div>
    );
  }

  if (!quiz) {
    return (
      <div className="page container">
        <Loader label="Loading quiz…" />
      </div>
    );
  }

  const question = quiz.questions[state.index];

  return (
    <div className="page container">
      <div className="page-head">
        <Link to="/quizzes" className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
          <ArrowLeftIcon width={16} height={16} /> All quizzes
        </Link>
        <h1 style={{ marginTop: '0.6rem' }}>
          <span style={{ color: quiz.accent }}>{quiz.title}</span> quiz
        </h1>
        <p>{quiz.description}</p>
      </div>

      <div className="quiz-layout">
        <div>
          {!state.finished && (
            <>
              {state.index === 0 && (
                <div className="player-field">
                  <label htmlFor="player-name" className="muted" style={{ fontSize: '0.85rem' }}>
                    Your name (optional)
                  </label>
                  <input
                    id="player-name"
                    className="input"
                    value={player}
                    onChange={(e) => setPlayer(e.target.value)}
                    placeholder="Anonymous"
                    maxLength={40}
                  />
                </div>
              )}
              <div className="quiz-progress">
                <span>{progressLabel(state)}</span>
                <span className="mono">{progress(state)}%</span>
              </div>
              <div className="progress-bar" role="progressbar" aria-valuenow={progress(state)} aria-valuemin={0} aria-valuemax={100}>
                <div className="progress-bar-fill" style={{ width: `${progress(state)}%` }} />
              </div>
              <AnimatePresence mode="wait">
                <QuestionCard
                  key={question.id}
                  question={question}
                  number={state.index + 1}
                  selected={state.answers[question.id]}
                  onSelect={(choice) => setState((s) => answerQuestion(s, question.id, choice))}
                />
              </AnimatePresence>
              <div className="quiz-nav">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setState((s) => goBack(s))}
                  disabled={state.index === 0}
                >
                  <ArrowLeftIcon width={14} height={14} /> Previous
                </button>
              </div>
            </>
          )}

          {state.finished && !result && <Loader label="Grading your answers…" />}

          {result && <ScoreCard result={result} questions={quiz.questions} onRetry={retry} />}
        </div>

        <Leaderboard attempts={attempts} highlightId={result?.attemptId} />
      </div>
    </div>
  );
}
