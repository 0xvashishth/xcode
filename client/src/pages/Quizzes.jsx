import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { api } from '../lib/api.js';
import { QuizCard } from '../components/QuizCard.jsx';
import { Loader, ErrorState } from '../components/Loader.jsx';
import '../components/landing/QuizShowcase.css';

export function Quizzes() {
  const [quizzes, setQuizzes] = useState(null);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    api
      .quizzes({ signal: controller.signal })
      .then(setQuizzes)
      .catch((err) => err.name !== 'AbortError' && setError(err.message));
    return () => controller.abort();
  }, [reloadKey]);

  return (
    <div className="page container">
      <div className="page-head">
        <span className="eyebrow">Quizzes</span>
        <h1>
          Pick a topic, <span className="gradient-text">prove your skills</span>
        </h1>
        <p>Short multiple-choice quizzes graded instantly. Scores are saved to the leaderboard for each quiz.</p>
      </div>

      {error && <ErrorState title="Could not load quizzes" message={error} onRetry={() => setReloadKey((k) => k + 1)} />}
      {!error && !quizzes && <Loader label="Loading quizzes…" />}
      {quizzes && (
        <motion.div
          className="showcase-grid"
          initial="hidden"
          animate="show"
          variants={{ show: { transition: { staggerChildren: 0.07 } } }}
        >
          {quizzes.map((quiz) => (
            <motion.div key={quiz.slug} variants={{ hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0 } }}>
              <QuizCard quiz={quiz} />
            </motion.div>
          ))}
        </motion.div>
      )}
    </div>
  );
}
