import { Reveal } from './Reveal.jsx';
import { LayersIcon } from '../Icons.jsx';
import './About.css';

const STACK = [
  { name: 'React 18 + Vite', role: 'Frontend' },
  { name: 'Framer Motion', role: 'Animation' },
  { name: 'Node.js + Express', role: 'API server' },
  { name: 'SQLite', role: 'Database' },
  { name: 'Ace Editor', role: 'Code editing' },
  { name: 'Vitest', role: 'Testing' },
];

export function About() {
  return (
    <section className="section about" id="about">
      <div className="container about-inner">
        <Reveal>
          <span className="eyebrow">About</span>
          <h2>From a PHP side-project to a modern full-stack app</h2>
          <p className="muted about-text">
            xcode started as a single HTML page backed by a PHP script. It has been rebuilt from the ground up as a
            React single-page app with a Node.js API and a SQLite database — keeping everything that made it useful
            (multi-language execution and quizzes) and adding the things that were missing: standard input, shareable
            snippets, persistent scores and a proper test-suite.
          </p>
          <ul className="about-list">
            <li>Open source and self-hostable — one command to run everything.</li>
            <li>No accounts or tracking. Your code stays on your instance.</li>
            <li>Designed for students, interview prep and quick experiments.</li>
          </ul>
        </Reveal>

        <Reveal delay={0.15} className="about-stack card">
          <div className="about-stack-head">
            <LayersIcon /> <span>Under the hood</span>
          </div>
          <ul>
            {STACK.map((item) => (
              <li key={item.name}>
                <span>{item.name}</span>
                <span className="badge">{item.role}</span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
