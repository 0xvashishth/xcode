import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CodeWindow } from './CodeWindow.jsx';
import { ArrowRightIcon, PlayIcon } from '../Icons.jsx';
import './Hero.css';

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.12, delayChildren: 0.1 } },
};

const item = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } },
};

export function Hero() {
  return (
    <section className="hero" id="top">
      <div className="hero-orbs" aria-hidden="true">
        <span className="orb orb-1" />
        <span className="orb orb-2" />
        <span className="orb orb-3" />
      </div>
      <div className="hero-grid" aria-hidden="true" />

      <div className="container hero-inner">
        <motion.div className="hero-copy" variants={container} initial="hidden" animate="show">
          <motion.span className="badge badge-accent hero-badge" variants={item}>
            <span className="hero-dot" /> New: 14 languages, IntelliSense &amp; live error checking
          </motion.span>
          <motion.h1 variants={item}>
            Write. Run. <span className="gradient-text">Ship.</span>
            <br />
            Right in your browser.
          </motion.h1>
          <motion.p className="hero-sub" variants={item}>
            xcode is a browser IDE and compiler for 14 languages — C, C++, Python, JavaScript, TypeScript, Java, Go,
            Rust and more — with a VS Code-grade editor and bite-sized quizzes. No setup, no sign-up.
          </motion.p>
          <motion.div className="hero-actions" variants={item}>
            <Link to="/playground" className="btn btn-primary">
              <PlayIcon width={16} height={16} /> Open the playground
            </Link>
            <Link to="/quizzes" className="btn">
              Take a quiz <ArrowRightIcon width={16} height={16} />
            </Link>
          </motion.div>
          <motion.ul className="hero-points" variants={item}>
            <li>14 languages</li>
            <li>Live diagnostics</li>
            <li>Share with a link</li>
          </motion.ul>
        </motion.div>

        <motion.div
          className="hero-visual"
          initial={{ opacity: 0, x: 40, rotateY: -8 }}
          animate={{ opacity: 1, x: 0, rotateY: 0 }}
          transition={{ duration: 0.9, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
        >
          <CodeWindow />
        </motion.div>
      </div>
    </section>
  );
}
