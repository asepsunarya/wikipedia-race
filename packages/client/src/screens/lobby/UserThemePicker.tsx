import { useEffect, useId, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { USER_THEME_SEARCH_MAX_CHARS } from '@wiki-sprint/shared';
import type { UserThemeSummary } from '@wiki-sprint/shared';
import { userThemeLook } from '../../components/ThemeIcon';
import { listUserThemes } from '../../state/user-themes';
import { t } from '../../text/id';
import { ThemeCard } from './ThemeCard';

const SEARCH_DEBOUNCE_MS = 300;
/** How far below the visible part of the list its end may be when the next page is asked for. */
const LOAD_AHEAD = '0px 0px 240px 0px';

type UserThemePickerProps = {
  /** Someone is signed in on this device, so the list can be narrowed to their own themes. */
  signedIn: boolean;
  /** The theme the room plays now, marked in the list when it shows up there. */
  selectedId: string | null;
  /** The element the list scrolls in; reaching its end there brings the next page. */
  scrollRoot: RefObject<HTMLElement | null>;
  onUse: (theme: UserThemeSummary) => void;
};

type Listing = {
  /** `loading` is a list being started over; `more` is its next page on the way. */
  status: 'loading' | 'more' | 'ready' | 'failed';
  themes: UserThemeSummary[];
  nextCursor: string | null;
};

/**
 * Finds a theme someone made: a search by name over every such theme, newest first, as cards.
 * The list grows by itself when its end scrolls into view, and by a button at its end for
 * whoever does not scroll. It works the same for a host who is not signed in.
 */
export function UserThemePicker({ signedIn, selectedId, scrollRoot, onUse }: UserThemePickerProps) {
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
  // A request is on its way or about to be: no page is asked for until it has been answered.
  const busy = useRef(true);
  const cards = useRef<HTMLUListElement>(null);
  const listEnd = useRef<HTMLDivElement>(null);
  // Where the cards of a page asked for by the button will start, for the focus to move there.
  const focusFrom = useRef<number | null>(null);

  useEffect(
    () => () => {
      latest.current++;
    },
    [],
  );

  async function load(cursor: string | null, kept: UserThemeSummary[]): Promise<void> {
    const ticket = ++latest.current;
    busy.current = true;
    setListing((current) => ({ ...current, status: cursor === null ? 'loading' : 'more' }));
    const result = await listUserThemes({ search, mine: mine && signedIn, cursor });
    if (ticket !== latest.current) return;
    busy.current = false;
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
    // dropped, and no further page is asked for until the new list is there, so no page of the
    // old search can be asked for with the new words.
    latest.current++;
    busy.current = true;
    focusFrom.current = null;
    setListing((current) => ({ ...current, status: 'loading' }));
    const timer = setTimeout(() => void load(null, []), search === '' ? 0 : SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, mine, signedIn]);

  const { status, themes, nextCursor } = listing;

  function loadNext(): void {
    if (busy.current) return;
    void load(nextCursor, themes);
  }

  // The end of the list coming into view asks for the next page. A page that failed is not
  // asked for again this way: that takes the button.
  const hasMore = status === 'ready' && nextCursor !== null;
  useEffect(() => {
    if (!hasMore || listEnd.current === null || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadNext();
      },
      { root: scrollRoot.current, rootMargin: LOAD_AHEAD },
    );
    observer.observe(listEnd.current);
    return () => observer.disconnect();
  }, [hasMore, nextCursor]);

  // The button that brought a page goes away or stays behind: the focus moves to the new cards.
  useEffect(() => {
    if (status !== 'ready' || focusFrom.current === null) return;
    const added = cards.current?.querySelectorAll<HTMLElement>('.theme-card') ?? [];
    added[Math.min(focusFrom.current, added.length - 1)]?.focus();
    focusFrom.current = null;
  }, [status, themes.length]);

  return (
    <div className="theme-search" data-testid="theme-picker">
      <div>
        <label htmlFor={`${id}-search`} className="label block">
          {t.settings.themeSearch}
        </label>
        <input
          id={`${id}-search`}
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
      {themes.length > 0 && (
        <ul className="theme-grid" ref={cards}>
          {themes.map((theme) => (
            <li key={theme.id}>
              <ThemeCard
                look={userThemeLook(theme.id, theme.icon)}
                name={theme.name}
                description={theme.description}
                meta={t.themes.byOwner(theme.articleCount, theme.owner)}
                selected={theme.id === selectedId}
                onChoose={() => onUse(theme)}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="theme-list-end" ref={listEnd} data-testid="theme-list-end">
        {status === 'failed' && (
          <p role="alert" className="notice">
            {t.settings.themeSearchFailed}
          </p>
        )}
        {(status === 'failed' || (status !== 'loading' && nextCursor !== null)) && (
          <button
            type="button"
            className="btn btn-secondary btn-small"
            aria-disabled={status === 'more'}
            onClick={() => {
              if (busy.current) return;
              focusFrom.current = themes.length;
              loadNext();
            }}
          >
            {status === 'failed' && t.themes.retry}
            {status === 'more' && t.settings.themeLoadingMore}
            {status === 'ready' && t.settings.themeMore}
          </button>
        )}
        {status === 'ready' && nextCursor === null && themes.length > 0 && (
          <p className="hint" role="status">
            {t.settings.themeAllLoaded}
          </p>
        )}
      </div>
    </div>
  );
}
