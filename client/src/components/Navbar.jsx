import { useEffect, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Logo } from './Logo.jsx';
import { MenuIcon, XIcon, UserIcon, LogOutIcon, FolderIcon, SettingsIcon } from './Icons.jsx';
import { useAuth } from '../lib/auth.jsx';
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
  const [menu, setMenu] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading, logout } = useAuth();

  useEffect(() => {
    if (!menu) return undefined;
    const onClick = (e) => !e.target.closest('.user-menu') && setMenu(false);
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [menu]);

  const signOut = async () => {
    setMenu(false);
    setOpen(false);
    await logout();
    navigate('/');
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
    setMenu(false);
  }, [location.pathname, location.hash]);

  const links = user ? [...LINKS.slice(0, 3), { to: '/workspaces', label: 'Workspaces' }, LINKS[3]] : LINKS;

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
          {links.map(renderLink)}
        </nav>

        <div className="navbar-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onContact}>
            Contact
          </button>
          {!loading && !user && (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm">
                Log in
              </Link>
              <Link to="/signup" className="btn btn-primary btn-sm">
                Sign up
              </Link>
            </>
          )}
          {user && (
            <span className="user-menu">
              <button type="button" className={`btn btn-sm user-menu-btn${menu ? ' active' : ''}`} onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu">
                <UserIcon width={15} height={15} /> {user.username}
              </button>
              {menu && (
                <div className="user-menu-pop card" role="menu">
                  <Link to="/workspaces" role="menuitem" className="user-menu-item">
                    <FolderIcon width={15} height={15} /> My workspaces
                  </Link>
                  <Link to="/settings" role="menuitem" className="user-menu-item">
                    <SettingsIcon width={15} height={15} /> Settings
                  </Link>
                  <button type="button" role="menuitem" className="user-menu-item" onClick={signOut}>
                    <LogOutIcon width={15} height={15} /> Log out
                  </button>
                </div>
              )}
            </span>
          )}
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
            {links.map(renderLink)}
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
            {!loading && !user && (
              <Link to="/login" className="nav-link">
                Log in / Sign up
              </Link>
            )}
            {user && (
              <button type="button" className="nav-link" onClick={signOut}>
                Log out ({user.username})
              </button>
            )}
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
