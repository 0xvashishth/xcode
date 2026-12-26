import { Link } from 'react-router-dom';
import { Logo } from './Logo.jsx';
import { GithubIcon } from './Icons.jsx';
import './Footer.css';

export function Footer({ onContact }) {
  const year = new Date().getFullYear();
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <Logo />
          <p className="muted">
            A browser IDE for 14 languages with live diagnostics and shareable snippets — plus quizzes to test what
            you know. Built with React, Node.js and SQLite.
          </p>
        </div>
        <div className="footer-col">
          <h4>Product</h4>
          <Link to="/playground">Playground</Link>
          <Link to="/quizzes">Quizzes</Link>
          <Link to="/#features">Features</Link>
        </div>
        <div className="footer-col">
          <h4>Connect</h4>
          <button type="button" onClick={onContact}>
            Contact
          </button>
          <a href="https://github.com" target="_blank" rel="noreferrer" className="footer-icon-link">
            <GithubIcon width={16} height={16} /> GitHub
          </a>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© {year} xcode. All rights reserved.</span>
        <span className="muted">Made with ♥ for developers</span>
      </div>
    </footer>
  );
}
