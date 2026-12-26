import { LANGUAGES } from '../../lib/languages.js';
import './LanguageMarquee.css';

/**
 * Infinite horizontal ticker of supported languages.
 * `runtimes` (from /api/languages) marks which are installed on the server.
 */
export function LanguageMarquee({ runtimes = [] }) {
  const availability = new Map(runtimes.map((r) => [r.id, r.available]));
  const items = [...LANGUAGES, ...LANGUAGES];

  return (
    <div className="marquee" aria-label="Supported languages">
      <div className="marquee-track">
        {items.map((language, i) => {
          const available = availability.get(language.id);
          return (
            <span className="marquee-item" key={`${language.id}-${i}`} style={{ '--lang-color': language.color }}>
              <span className="marquee-short mono">{language.short}</span>
              {language.label}
              {available === false && <span className="badge badge-amber">offline</span>}
            </span>
          );
        })}
      </div>
    </div>
  );
}
