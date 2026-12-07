import { t } from '../text/id';

/** The mark: a speech bubble with a W on a teal tile, and a yellow dot at its corner. */
export function LogoMark({ className = 'logo' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      width="40"
      height="40"
      aria-hidden="true"
      focusable="false"
    >
      <rect className="logo-tile" x="2" y="2" width="44" height="44" rx="15" />
      <path
        className="logo-bubble"
        d="M10 13 Q10 9 14 9 H34 Q38 9 38 13 V28 Q38 32 34 32 H22 L15 38 L16 32 H14 Q10 32 10 28 Z"
      />
      <path
        className="logo-letter"
        d="M15 15 L18.5 26 L24 18 L29.5 26 L33 15"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle className="logo-dot" cx="38" cy="10" r="5" strokeWidth="2" />
    </svg>
  );
}

/** The mark and the game's name, at the top of every screen. */
export function Wordmark() {
  return (
    <p className="wordmark">
      <LogoMark />
      <span>{t.wordmark}</span>
    </p>
  );
}
