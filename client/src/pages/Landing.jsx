import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Hero } from '../components/landing/Hero.jsx';
import { LanguageMarquee } from '../components/landing/LanguageMarquee.jsx';
import { Features } from '../components/landing/Features.jsx';
import { Stats } from '../components/landing/Stats.jsx';
import { QuizShowcase } from '../components/landing/QuizShowcase.jsx';
import { About } from '../components/landing/About.jsx';
import { CTA } from '../components/landing/CTA.jsx';

export function Landing() {
  const [quizzes, setQuizzes] = useState([]);
  const [stats, setStats] = useState(null);
  const [runtimes, setRuntimes] = useState([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    api
      .quizzes(opts)
      .then(setQuizzes)
      .catch(() => setQuizzes([]))
      .finally(() => setLoadingQuizzes(false));
    api.stats(opts).then(setStats).catch(() => setStats(null));
    api.languages(opts).then(setRuntimes).catch(() => setRuntimes([]));
    return () => controller.abort();
  }, []);

  return (
    <>
      <Hero />
      <LanguageMarquee runtimes={runtimes} />
      <Features />
      <Stats stats={stats} runtimes={runtimes} />
      <QuizShowcase quizzes={quizzes} loading={loadingQuizzes} />
      <About />
      <CTA />
    </>
  );
}
