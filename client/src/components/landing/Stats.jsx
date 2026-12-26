import { useInView } from 'framer-motion';
import { useRef } from 'react';
import { useCountUp } from '../../hooks/useCountUp.js';
import { formatNumber } from '../../lib/format.js';
import { Reveal } from './Reveal.jsx';
import './Stats.css';

function Stat({ value, label, suffix = '' }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const count = useCountUp(value, { enabled: inView });
  return (
    <div className="stat" ref={ref}>
      <span className="stat-value gradient-text">
        {formatNumber(count)}
        {suffix}
      </span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

export function Stats({ stats, runtimes = [] }) {
  const available = runtimes.filter((r) => r.available).length || 5;
  const items = [
    { label: 'Languages online', value: available },
    { label: 'Quiz questions', value: stats?.questions ?? 87 },
    { label: 'Programs executed', value: stats?.executions ?? 0 },
    { label: 'Quizzes completed', value: stats?.attempts ?? 0 },
  ];
  return (
    <section className="section stats-section">
      <div className="container">
        <Reveal className="stats card">
          {items.map((item) => (
            <Stat key={item.label} {...item} />
          ))}
        </Reveal>
      </div>
    </section>
  );
}
