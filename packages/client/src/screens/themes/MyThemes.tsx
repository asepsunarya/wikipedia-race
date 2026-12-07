import { useEffect, useRef, useState } from 'react';
import type { UserThemeDetail, UserThemeSummary } from '@wiki-sprint/shared';
import { ThemeTile, userThemeLook } from '../../components/ThemeIcon';
import { deleteUserTheme, listUserThemes, loadUserTheme } from '../../state/user-themes';
import { t } from '../../text/id';
import { ThemeEditor } from './ThemeEditor';

type Listing = {
  status: 'loading' | 'ready' | 'failed';
  themes: UserThemeSummary[];
  nextCursor: string | null;
};

/** What the screen shows: the list, or the editor with a new theme or one of the list. */
type Editing = { theme: UserThemeDetail | null } | null;

function ThemeRow({
  theme,
  onEdit,
  onRemoved,
  onProblem,
}: {
  theme: UserThemeSummary;
  onEdit(): void;
  onRemoved(): void;
  onProblem(message: string): void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (asking) cancel.current?.focus();
  }, [asking]);

  async function remove(): Promise<void> {
    setBusy(true);
    const result = await deleteUserTheme(theme.id);
    // A theme already gone is what was asked for.
    if (result.ok || result.reason === 'not-found') onRemoved();
    else {
      setBusy(false);
      setAsking(false);
      onProblem(
        result.reason === 'unavailable' ? t.themes.removeFailed : t.themes.failures[result.reason],
      );
    }
  }

  return (
    <li className="theme-row" data-testid="my-theme">
      <ThemeTile look={userThemeLook(theme.id, theme.icon)} />
      <div className="theme-row-words">
        <p className="theme-row-name">{theme.name}</p>
        {theme.description !== '' && <p className="theme-row-text">{theme.description}</p>}
        <p className="hint">{t.themes.articleCount(theme.articleCount)}</p>
      </div>
      {asking ? (
        <div
          className="theme-row-actions"
          role="group"
          aria-label={t.themes.removeQuestion(theme.name)}
        >
          <p className="font-medium">{t.themes.removeQuestion(theme.name)}</p>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            ref={cancel}
            disabled={busy}
            onClick={() => setAsking(false)}
          >
            {t.themes.removeCancel}
          </button>
          <button
            type="button"
            className="btn btn-stop btn-small"
            disabled={busy}
            onClick={() => void remove()}
          >
            {t.themes.removeConfirm}
          </button>
        </div>
      ) : (
        <div className="theme-row-actions">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            aria-label={t.themes.editLabel(theme.name)}
            onClick={onEdit}
          >
            {t.themes.edit}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            aria-label={t.themes.removeLabel(theme.name)}
            onClick={() => setAsking(true)}
          >
            {t.themes.remove}
          </button>
        </div>
      )}
    </li>
  );
}

/** The themes the signed-in user made: make one, change one, delete one. */
export function MyThemes({ onBack }: { onBack(): void }) {
  const [listing, setListing] = useState<Listing>({
    status: 'loading',
    themes: [],
    nextCursor: null,
  });
  const [editing, setEditing] = useState<Editing>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef(0);
  const opening = useRef(false);

  async function load(cursor: string | null, kept: UserThemeSummary[]): Promise<void> {
    const ticket = ++latest.current;
    setListing((current) => ({ ...current, status: 'loading' }));
    const result = await listUserThemes({ search: '', mine: true, cursor });
    if (ticket !== latest.current) return;
    if (result.ok)
      setListing({
        status: 'ready',
        themes: [...kept, ...result.value.themes],
        nextCursor: result.value.nextCursor,
      });
    else {
      setListing({ status: 'failed', themes: kept, nextCursor: cursor });
      setProblem(
        result.reason === 'unavailable' ? t.themes.loadFailed : t.themes.failures[result.reason],
      );
    }
  }

  useEffect(() => {
    void load(null, []);
    return () => {
      latest.current++;
    };
  }, []);

  async function open(theme: UserThemeSummary): Promise<void> {
    // One theme is opened at a time; a second press while it loads does nothing.
    if (opening.current) return;
    opening.current = true;
    setProblem(null);
    const ticket = latest.current;
    const result = await loadUserTheme(theme.id);
    opening.current = false;
    // The screen was left, or its list asked for again, while the theme was on its way.
    if (ticket !== latest.current) return;
    if (result.ok) setEditing({ theme: result.value });
    else
      setProblem(
        result.reason === 'unavailable' ? t.themes.loadFailed : t.themes.failures[result.reason],
      );
  }

  function backToList(): void {
    setEditing(null);
    setProblem(null);
    void load(null, []);
  }

  const { status, themes, nextCursor } = listing;
  return (
    <div className="shell my-themes" data-testid="my-themes">
      <div className="panel">
        <h1 className="panel-tag">{t.themes.heading}</h1>
        {editing !== null ? (
          <ThemeEditor
            theme={editing.theme}
            onSaved={backToList}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <div className="grid gap-4">
            <p className="text-muted">{t.themes.intro}</p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  // A theme still on its way to the editor no longer takes its place.
                  latest.current++;
                  setProblem(null);
                  setEditing({ theme: null });
                }}
              >
                {t.themes.create}
              </button>
              <button type="button" className="btn btn-secondary" onClick={onBack}>
                {t.themes.back}
              </button>
            </div>
            {problem !== null && (
              <p role="alert" className="notice">
                {problem}
              </p>
            )}
            <p className="hint" role="status">
              {status === 'loading' ? t.themes.loading : ''}
              {status === 'ready' && themes.length === 0 ? t.themes.empty : ''}
            </p>
            {themes.length > 0 && (
              <ul className="theme-rows">
                {themes.map((theme) => (
                  <ThemeRow
                    key={theme.id}
                    theme={theme}
                    onEdit={() => void open(theme)}
                    onRemoved={() => {
                      setProblem(null);
                      setListing((current) => ({
                        ...current,
                        themes: current.themes.filter((other) => other.id !== theme.id),
                      }));
                    }}
                    onProblem={setProblem}
                  />
                ))}
              </ul>
            )}
            {status !== 'loading' && (status === 'failed' || nextCursor !== null) && (
              <button
                type="button"
                className="btn btn-secondary btn-small justify-self-start"
                onClick={() => {
                  setProblem(null);
                  void load(nextCursor, themes);
                }}
              >
                {status === 'failed' ? t.themes.retry : t.themes.more}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
