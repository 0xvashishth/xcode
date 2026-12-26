import { Link } from 'react-router-dom';
import { QuizCard } from '../QuizCard.jsx';
import { Reveal } from './Reveal.jsx';
import { ArrowRightIcon } from '../Icons.jsx';
import './QuizShowcase.css';

export function QuizShowcase({ quizzes = [], loading = false }) {
  return (
    <section className="section" id="quizzes">
      <div className="container">
        <Reveal className="section-head">
          <span className="eyebrow">Courses &amp; quizzes</span>
          <h2>Test yourself, one question at a time</h2>
          <p>Pick a language, answer the questions and see how you rank. Every attempt is graded server-side.</p>
        </Reveal>

        {loading ? (
          <div className="showcase-grid" aria-busy="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="card quiz-skeleton" />
            ))}
          </div>
        ) : (
          <div className="showcase-grid">
            {quizzes.map((quiz, i) => (
              <Reveal key={quiz.slug} delay={i * 0.06}>
                <QuizCard quiz={quiz} />
              </Reveal>
            ))}
          </div>
        )}

        <Reveal className="showcase-more">
          <Link to="/quizzes" className="btn">
            Browse all quizzes <ArrowRightIcon width={16} height={16} />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}
