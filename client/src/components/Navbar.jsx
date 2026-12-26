import { useEffect, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Logo } from './Logo.jsx';
import { MenuIcon, XIcon } from './Icons.jsx';
import './Navbar.css';

const LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/playground', label: 'Playground' },
  { to: '/quizzes', label: 'Quizzes' },
  { to: '/#features', label: 'Features', hash: true },
];

export function Navbar({ onContact }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.hash]);

  const renderLink = (link) =>
    link.hash ? (
      <Link key={link.to} to={link.to} className="nav-link">
        {link.label}
      </Link>
    ) : (
      <NavLink
        key={link.to}
        to={link.to}
        end={link.end}
        className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
      >
        {link.label}
      </NavLink>
    );

  return (
    <header className={`navbar${scrolled ? ' scrolled' : ''}`}>
      <div className="container navbar-inner">
        <Link to="/" className="navbar-brand" aria-label="xcode home">
          <Logo />
        </Link>

        <nav className="navbar-links" aria-label="Primary">
          {LINKS.map(renderLink)}
        </nav>

        <div className="navbar-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onContact}>
            Contact
          </button>
          <Link to="/playground" className="btn btn-primary btn-sm">
            Start coding
          </Link>
        </div>

        <button
          type="button"
          className="navbar-toggle btn btn-icon"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <XIcon /> : <MenuIcon />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            className="navbar-mobile"
            aria-label="Mobile"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
          >
            {LINKS.map(renderLink)}
            <button
              type="button"
              className="nav-link"
              onClick={() => {
                setOpen(false);
                onContact();
              }}
            >
              Contact
            </button>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
