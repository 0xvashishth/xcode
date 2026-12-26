import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { Workspaces } from './pages/Workspaces.jsx';
import { Settings } from './pages/Settings.jsx';
import { Join } from './pages/Join.jsx';
import { Navbar } from './components/Navbar.jsx';
import { Footer } from './components/Footer.jsx';
import { ContactModal } from './components/ContactModal.jsx';
import { ToastProvider } from './hooks/useToast.jsx';
import { Landing } from './pages/Landing.jsx';
import { Quizzes } from './pages/Quizzes.jsx';
import { Quiz } from './pages/Quiz.jsx';
import { NotFound } from './pages/NotFound.jsx';
import { Loader } from './components/Loader.jsx';

// The editor pages pull in Monaco (several MB), so they are loaded on demand.
const Playground = lazy(() => import('./pages/Playground.jsx').then((m) => ({ default: m.Playground })));
const Workspace = lazy(() => import('./pages/Workspace.jsx').then((m) => ({ default: m.Workspace })));

/** Redirect anonymous visitors to the login page, remembering where they wanted to go. */
export function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="page container">
        <Loader label="Checking your session…" />
      </div>
    );
  }
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return children;
}

/** Send signed-in users away from the login/signup pages. */
export function RedirectIfAuthed({ children }) {
  const { user, loading } = useAuth();
  if (!loading && user) return <Navigate to="/workspaces" replace />;
  return children;
}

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
      <AuthProvider>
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
            <Route path="/login" element={<RedirectIfAuthed><AuthPage mode="login" /></RedirectIfAuthed>} />
            <Route path="/signup" element={<RedirectIfAuthed><AuthPage mode="signup" /></RedirectIfAuthed>} />
            <Route path="/workspaces" element={<RequireAuth><Workspaces /></RequireAuth>} />
            <Route path="/workspaces/:id" element={<RequireAuth><Workspace /></RequireAuth>} />
            <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
            <Route path="/join/:token" element={<RequireAuth><Join /></RequireAuth>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer onContact={openContact} />
      <ContactModal open={contactOpen} onClose={closeContact} />
      </AuthProvider>
    </ToastProvider>
  );
}
