import { Link } from 'react-router-dom';
import { Reveal } from './Reveal.jsx';
import { ArrowRightIcon } from '../Icons.jsx';
import './CTA.css';

export function CTA() {
  return (
    <section className="section cta-section">
      <div className="container">
        <Reveal className="cta">
          <div className="cta-glow" aria-hidden="true" />
          <h2>Ready to run your first program?</h2>
          <p>Jump into the playground — pick a language, hit Run and watch the output appear.</p>
          <Link to="/playground" className="btn btn-primary">
            Launch playground <ArrowRightIcon width={16} height={16} />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}
