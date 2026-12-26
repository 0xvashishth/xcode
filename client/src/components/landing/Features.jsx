import { Reveal } from './Reveal.jsx';
import { ZapIcon, ShareIcon, BrainIcon, ShieldIcon, KeyboardIcon, LayersIcon, AlertIcon, FolderIcon } from '../Icons.jsx';
import './Features.css';

export const FEATURES = [
  {
    icon: LayersIcon,
    title: '14 languages',
    text: 'C, C++, Python, JavaScript, TypeScript, PHP, Java, Go, Rust, Ruby, Bash, Perl, Lua and R — each with its own toolchain on the server.',
  },
  {
    icon: KeyboardIcon,
    title: 'VS Code-grade editor',
    text: 'Powered by Monaco: IntelliSense, snippets, multi-cursor, find & replace, formatting, minimap, bracket colouring and a command palette.',
  },
  {
    icon: AlertIcon,
    title: 'Live error checking',
    text: 'Syntax errors are underlined as you type — TypeScript and JavaScript in the browser, every other language via its real compiler.',
  },
  {
    icon: ZapIcon,
    title: 'Instant execution',
    text: 'Code is compiled and executed on the server in milliseconds — with stdin support, and stdout, stderr and exit codes reported back.',
  },
  {
    icon: FolderIcon,
    title: 'Workspaces & folders',
    text: 'Sign up to save your code in private workspaces: multiple files, nested folders, tabs, and imports between files using relative paths.',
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
    text: 'Runs happen in private temp directories with time and output limits; Python and Node.js are confined to your workspace and imports are checked before execution.',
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
