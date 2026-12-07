import type { ReactNode } from 'react';
import { DEFAULT_THEME_ICON } from '@wiki-sprint/shared';
import type { ThemeIcon as ThemeIconId } from '@wiki-sprint/shared';

/**
 * One glyph per icon a theme may carry, drawn on a 24px grid as strokes in the text colour.
 * They sit beside the theme's name, which says what they mean, so they are decoration.
 */
export const THEME_GLYPHS: Record<ThemeIconId, ReactNode> = {
  campuran: (
    <path d="M3 7h3c5.5 0 6 10 11.5 10H21M18 14l3 3-3 3M3 17h3c1.6 0 2.8-.9 3.8-2.2M13.7 9.2C14.7 7.9 15.9 7 17.5 7H21M18 4l3 3-3 3" />
  ),
  geografi: (
    <>
      <path d="M12 21.5c-4.7-4.4-7-8.2-7-11.4a7 7 0 0 1 14 0c0 3.2-2.3 7-7 11.4Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  tokoh: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5" />
    </>
  ),
  makanan: (
    <path d="M3.5 12h17c0 4.7-3.8 8.5-8.5 8.5S3.5 16.7 3.5 12ZM9.5 3c1.2 1.6-1.2 3.4 0 5M14.5 3c1.2 1.6-1.2 3.4 0 5" />
  ),
  sains: <path d="M9 3h6M10 3v6.5L4.9 18a2 2 0 0 0 1.7 3h10.8a2 2 0 0 0 1.7-3L14 9.5V3M7.5 15h9" />,
  sejarah: <path d="M3.5 9.5 12 3.5l8.5 6ZM6.5 13v4.5M12 13v4.5M17.5 13v4.5M3.5 21h17" />,
  olahraga: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 8.2 3.6 2.6-1.4 4.2H9.8l-1.4-4.2ZM12 8.2V3M15.6 10.8l4.9-1.6M14.2 15l3.1 4.2M9.8 15l-3.1 4.2M8.4 10.8 3.5 9.2" />
    </>
  ),
  budaya: (
    <path d="M5 4.5h14v7a7 7 0 0 1-14 0ZM8.3 9.5h2.4M13.3 9.5h2.4M9.3 14c1.6 1.3 3.8 1.3 5.4 0" />
  ),
  teknologi: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="10" y="10" width="4" height="4" />
      <path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3" />
    </>
  ),
  alam: <path d="M6 18C6 10 11 5 20 4c-1 9-6 14-14 14ZM4 20l9.5-9.5" />,
  bintang: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9Z" />,
  buku: (
    <path d="M12 6.5c-2-1.5-4.5-2-8-2v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-13c-3.5 0-6 .5-8 2ZM12 6.5v13" />
  ),
  musik: (
    <>
      <path d="M9 18V5.5l10-2V16" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="16" r="2.5" />
    </>
  ),
  film: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M8 4.5v15M16 4.5v15M3.5 9.5H8M3.5 14.5H8M16 9.5h4.5M16 14.5h4.5" />
    </>
  ),
  hati: (
    <path d="M12 20.5C7 16.8 3.5 13.6 3.5 9.6 3.5 6.9 5.6 5 8 5c1.6 0 3.1.8 4 2.1C12.9 5.8 14.4 5 16 5c2.4 0 4.5 1.9 4.5 4.6 0 4-3.5 7.2-8.5 10.9Z" />
  ),
  bendera: <path d="M5.5 21V4M5.5 4.5h13l-3 4 3 4h-13" />,
  jejak: (
    <>
      <path d="M12 12.5c-3 0-5.5 2.6-5.5 5 0 1.6 1.3 2.5 2.8 2.5 1 0 1.7-.5 2.7-.5s1.7.5 2.7.5c1.5 0 2.8-.9 2.8-2.5 0-2.4-2.5-5-5.5-5Z" />
      <circle cx="5.5" cy="10.5" r="1.5" />
      <circle cx="9.3" cy="6" r="1.5" />
      <circle cx="14.7" cy="6" r="1.5" />
      <circle cx="18.5" cy="10.5" r="1.5" />
    </>
  ),
  roket: (
    <>
      <path d="M12 3c3 2.4 4.5 5.8 4.5 9.3V17h-9v-4.7C7.5 8.8 9 5.4 12 3ZM7.5 13.5l-3 3.5v3h3M16.5 13.5l3 3.5v3h-3M12 19.5v2" />
      <circle cx="12" cy="10.5" r="1.5" />
    </>
  ),
};

export function ThemeIcon({ icon }: { icon: ThemeIconId }) {
  return (
    <svg
      className="theme-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {THEME_GLYPHS[icon]}
    </svg>
  );
}

/** How a theme's tile looks: its glyph, and which of the tile colours it sits on. */
export type ThemeLook = { icon: ThemeIconId; tone: number };

/** The tile colours every theme may get; the built-in themes have two more of their own. */
const SHARED_TONES = 8;

/** Campuran and the nine built-in themes, by id: the server sends no pictures for them. */
const BUILT_IN_LOOKS: Record<string, ThemeLook> = {
  'bawaan:geografi': { icon: 'geografi', tone: 1 },
  'bawaan:tokoh': { icon: 'tokoh', tone: 0 },
  'bawaan:makanan': { icon: 'makanan', tone: 5 },
  'bawaan:sains': { icon: 'sains', tone: 4 },
  'bawaan:sejarah': { icon: 'sejarah', tone: 2 },
  'bawaan:olahraga': { icon: 'olahraga', tone: 3 },
  'bawaan:budaya': { icon: 'budaya', tone: 8 },
  'bawaan:teknologi': { icon: 'teknologi', tone: 6 },
  'bawaan:alam': { icon: 'alam', tone: 9 },
};
const MIXED_LOOK: ThemeLook = { icon: 'campuran', tone: 7 };

/** A tile colour that is always the same for the same id. */
function toneOf(id: string): number {
  let sum = 0;
  for (const character of id) sum += character.codePointAt(0)!;
  return sum % SHARED_TONES;
}

/** The look of a built-in theme, or of Campuran for no theme; one not known here gets the book. */
export function builtInThemeLook(id: string | null): ThemeLook {
  if (id === null) return MIXED_LOOK;
  return BUILT_IN_LOOKS[id] ?? { icon: DEFAULT_THEME_ICON, tone: toneOf(id) };
}

/** The look of a theme someone made: the icon they chose, on a colour that follows from its id. */
export function userThemeLook(id: string, icon: ThemeIconId = DEFAULT_THEME_ICON): ThemeLook {
  return { icon, tone: toneOf(id) };
}

/** A theme's glyph on its rounded, coloured tile. */
export function ThemeTile({ look }: { look: ThemeLook }) {
  return (
    <span className={`theme-tile theme-tile-${look.tone}`} data-icon={look.icon}>
      <ThemeIcon icon={look.icon} />
    </span>
  );
}
