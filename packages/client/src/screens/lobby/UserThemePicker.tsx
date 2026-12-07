import { useEffect, useId, useRef, useState } from 'react';
import { USER_THEME_SEARCH_MAX_CHARS } from '@wiki-sprint/shared';
import type { UserThemeSummary } from '@wiki-sprint/shared';
import { listUserThemes } from '../../state/user-themes';
import { t } from '../../text/id';

const SEARCH_DEBOUNCE_MS = 300;

type UserThemePickerProps = {
  /** Someone is signed in on this device, so the list can be narrowed to their own themes. */
  signedIn: boolean;
  onUse: (theme: UserThemeSummary) => void;
  onClose: () => void;
};

type Listing = {
  status: 'loading' | 'ready' | 'failed';
  themes: UserThemeSummary[];
  nextCursor: string | null;
};

/**
 * Finds a theme someone made: a search by name over every such theme, newest first. It opens
 * under the theme select and works the same for a host who is not signed in.
 */
export function UserThemePicker({ signedIn, onUse, onClose }: UserThemePickerProps) {
  const id = useId();
  const [search, setSearch] = useState('');
  const [mine, setMine] = useState(false);
  const [listing, setListing] = useState<Listing>({
    status: 'loading',
    themes: [],
    nextCursor: null,
  });
  // Each request takes a ticket; an answer that is no longer the latest is dropped.
  const latest = useRef(0);
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    box.current?.focus();
    return () => {
      latest.current++;
    };
  }, []);

  async function load(cursor: string | null, kept: UserThemeSummary[]): Promise<void> {
    const ticket = ++latest.current;
    setListing((current) => ({ ...current, status: 'loading' }));
    const result = await listUserThemes({ search, mine: mine && signedIn, cursor });
    if (ticket !== latest.current) return;
    if (result.ok)
      setListing({
        status: 'ready',
        themes: [...kept, ...result.value.themes],
        nextCursor: result.value.nextCursor,
      });
    else setListing({ status: 'failed', themes: kept, nextCursor: cursor });
  }

  // A new search starts the list over, once typing has paused.
  useEffect(() => {
    // The list on screen belongs to the search before: its answer, if still under way, is
    // dropped, and "Muat lagi" goes until the new list is there, so no page of the old search
    // can be asked for with the new words.
    latest.current++;
    setListing((current) => ({ ...current, status: 'loading' }));
    const timer = setTimeout(() => void load(null, []), search === '' ? 0 : SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, mine, signedIn]);

  const { status, themes, nextCursor } = listing;
  return (
    <section
      className="theme-picker"
      aria-labelledby={`${id}-heading`}
      data-testid="theme-picker"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="theme-picker-head">
        <h3 id={`${id}-heading`} className="font-bold">
          {t.settings.themePickerHeading}
        </h3>
        <button type="button" className="btn btn-secondary btn-small" onClick={onClose}>
          {t.settings.themePickerClose}
        </button>
      </div>
      <div>
        <label htmlFor={`${id}-search`} className="label block">
          {t.settings.themeSearch}
        </label>
        <input
          id={`${id}-search`}
          ref={box}
          type="search"
          className="field mt-1"
          autoComplete="off"
          spellCheck={false}
          maxLength={USER_THEME_SEARCH_MAX_CHARS}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {signedIn && (
        <label className="check-line">
          <input
            type="checkbox"
            checked={mine}
            onChange={(event) => setMine(event.target.checked)}
          />
          {t.settings.themeMineOnly}
        </label>
      )}
      <p className="hint" role="status">
        {status === 'loading' ? t.settings.themeSearching : ''}
        {status === 'ready' && themes.length === 0 ? t.settings.themeNoResults : ''}
      </p>
      {status === 'failed' && (
        <p role="alert" className="notice">
          {t.settings.themeSearchFailed}
        </p>
      )}
      {themes.length > 0 && (
        <ul className="theme-rows">
          {themes.map((theme) => (
            <li key={theme.id} className="theme-row" data-testid="theme-row">
              <div className="min-w-0">
                <p className="theme-row-name">{theme.name}</p>
                {theme.description !== '' && <p className="theme-row-text">{theme.description}</p>}
                <p className="hint">{t.themes.byOwner(theme.articleCount, theme.owner)}</p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-small"
                aria-label={t.settings.themeUseLabel(theme.name)}
                onClick={() => onUse(theme)}
              >
                {t.settings.themeUse}
              </button>
            </li>
          ))}
        </ul>
      )}
      {status !== 'loading' && (status === 'failed' || nextCursor !== null) && (
        <button
          type="button"
          className="btn btn-secondary btn-small justify-self-start"
          onClick={() => void load(nextCursor, themes)}
        >
          {status === 'failed' ? t.themes.retry : t.settings.themeMore}
        </button>
      )}
    </section>
  );
}
