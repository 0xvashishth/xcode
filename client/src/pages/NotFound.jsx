import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';

export function NotFound() {
  return (
    <div className="page container" style={{ textAlign: 'center', paddingTop: 'calc(var(--nav-h) + 6rem)' }}>
      <motion.h1
        className="gradient-text"
        style={{ fontSize: 'clamp(4rem, 12vw, 8rem)', fontWeight: 800 }}
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
      >
        404
      </motion.h1>
      <p className="muted" style={{ marginBottom: '2rem', fontSize: '1.1rem' }}>
        That page compiled to nothing. Let&apos;s get you back on track.
      </p>
      <Link to="/" className="btn btn-primary">
        Back home
      </Link>
    </div>
  );
}
