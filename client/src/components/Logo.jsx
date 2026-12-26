export function Logo({ size = 34, wordmark = true }) {
  return (
    <span className="logo" aria-label="xcode">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <linearGradient id="logo-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#9a8dff" />
            <stop offset="1" stopColor="#5a8dee" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.12)" />
        <path d="M18 18 L46 46 M46 18 L18 46" stroke="url(#logo-grad)" strokeWidth="9" strokeLinecap="round" />
      </svg>
      {wordmark && (
        <span className="logo-word">
          x<span className="logo-word-accent">code</span>
        </span>
      )}
    </span>
  );
}
