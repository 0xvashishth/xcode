import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { Navbar } from './components/Navbar.jsx';
import { Footer } from './components/Footer.jsx';
import { ContactModal } from './components/ContactModal.jsx';
import { ToastProvider } from './hooks/useToast.jsx';
import { Landing } from './pages/Landing.jsx';
import { Quizzes } from './pages/Quizzes.jsx';
import { Quiz } from './pages/Quiz.jsx';
import { NotFound } from './pages/NotFound.jsx';
import { Loader } from './components/Loader.jsx';

// The playground pulls in the Ace editor (~500 kB), so it is loaded on demand.
const Playground = lazy(() => import('./pages/Playground.jsx').then((m) => ({ default: m.Playground })));

/** Scroll to top on route change, or to the anchor when a hash is present. */
export function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const el = document.querySelector(hash);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash]);
  return null;
}

export default function App() {
  const [contactOpen, setContactOpen] = useState(false);
  const openContact = useCallback(() => setContactOpen(true), []);
  const closeContact = useCallback(() => setContactOpen(false), []);

  return (
    <ToastProvider>
      <ScrollManager />
      <Navbar onContact={openContact} />
      <main>
        <Suspense
          fallback={
            <div className="page container">
              <Loader label="Loading editor…" />
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/playground" element={<Playground />} />
            <Route path="/playground/:snippetId" element={<Playground />} />
            <Route path="/quizzes" element={<Quizzes />} />
            <Route path="/quizzes/:slug" element={<Quiz />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer onContact={openContact} />
      <ContactModal open={contactOpen} onClose={closeContact} />
    </ToastProvider>
  );
}
