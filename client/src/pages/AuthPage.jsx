import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../lib/auth.jsx';
import { Logo } from '../components/Logo.jsx';
import './AuthPage.css';

/** Login and signup share one form; `mode` decides which fields and API call. */
export function AuthPage({ mode = 'login' }) {
  const isSignup = mode === 'signup';
  const { login, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const next = new URLSearchParams(location.search).get('next') || '/workspaces';

  const [form, setForm] = useState({ username: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((errs) => ({ ...errs, [field]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setErrors({});
    try {
      if (isSignup) await signup(form);
      else await login({ email: form.email, password: form.password });
      navigate(next, { replace: true });
    } catch (err) {
      if (err.details) setErrors(err.details);
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page container auth-page">
      <motion.div className="auth-card card" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <div className="auth-head">
          <Logo size={40} wordmark={false} />
          <h1>{isSignup ? 'Create your account' : 'Welcome back'}</h1>
          <p className="muted">
            {isSignup
              ? 'Save files, organise them in folders and run multi-file projects.'
              : 'Sign in to get back to your workspaces.'}
          </p>
        </div>

        <form onSubmit={submit} noValidate>
          {isSignup && (
            <div className="field">
              <label htmlFor="auth-username">Username</label>
              <input
                id="auth-username"
                className={`input${errors.username ? ' invalid' : ''}`}
                value={form.username}
                onChange={update('username')}
                placeholder="ada_lovelace"
                autoComplete="username"
                required
              />
              {errors.username && <span className="field-error">{errors.username}</span>}
            </div>
          )}
          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              className={`input${errors.email ? ' invalid' : ''}`}
              value={form.email}
              onChange={update('email')}
              placeholder="ada@example.com"
              autoComplete="email"
              required
            />
            {errors.email && <span className="field-error">{errors.email}</span>}
          </div>
          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              className={`input${errors.password ? ' invalid' : ''}`}
              value={form.password}
              onChange={update('password')}
              placeholder={isSignup ? 'At least 8 characters' : '••••••••'}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              required
            />
            {errors.password && <span className="field-error">{errors.password}</span>}
          </div>

          {error && (
            <p className="field-error auth-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="btn btn-primary auth-submit" disabled={busy}>
            {busy ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="auth-switch muted">
          {isSignup ? (
            <>
              Already have an account? <Link to={`/login${location.search}`}>Sign in</Link>
            </>
          ) : (
            <>
              New to xcode? <Link to={`/signup${location.search}`}>Create an account</Link>
            </>
          )}
        </p>
      </motion.div>
    </div>
  );
}
