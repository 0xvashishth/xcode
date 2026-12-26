import { Reveal } from './Reveal.jsx';
import { ZapIcon, TerminalIcon, ShareIcon, BrainIcon, ShieldIcon, KeyboardIcon } from '../Icons.jsx';
import './Features.css';

export const FEATURES = [
  {
    icon: ZapIcon,
    title: 'Instant execution',
    text: 'Code is compiled and executed on the server in milliseconds, with stdout, stderr and exit codes streamed back to you.',
  },
  {
    icon: TerminalIcon,
    title: 'Standard input',
    text: 'Feed your program data through stdin, exactly like you would in a terminal — perfect for competitive programming.',
  },
  {
    icon: ShareIcon,
    title: 'Shareable snippets',
    text: 'Save any program and get a short link you can send to a friend, a teacher or your future self.',
  },
  {
    icon: BrainIcon,
    title: 'Skill quizzes',
    text: 'Six curated quizzes across HTML, Python, C, C++, Node.js and PHP with instant grading and a leaderboard.',
  },
  {
    icon: ShieldIcon,
    title: 'Safe sandbox',
    text: 'Every run happens in an isolated temp directory with strict time and output limits, then gets cleaned up.',
  },
  {
    icon: KeyboardIcon,
    title: 'Editor you will love',
    text: 'Syntax highlighting, autocompletion, eleven themes and adjustable font size — preferences are remembered.',
  },
];

export function Features() {
  return (
    <section className="section features" id="features">
      <div className="container">
        <Reveal className="section-head">
          <span className="eyebrow">Why xcode</span>
          <h2>Everything you need to go from idea to output</h2>
          <p>A focused toolset for learning and experimenting — without the friction of local setup.</p>
        </Reveal>

        <div className="features-grid">
          {FEATURES.map((feature, i) => (
            <Reveal key={feature.title} delay={i * 0.07} className="feature card glow-card">
              <div className="feature-icon">
                <feature.icon />
              </div>
              <h3>{feature.title}</h3>
              <p>{feature.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
