import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  DEFAULT_THEME_ICON,
  THEME_ICONS,
  USER_THEME_DESCRIPTION_MAX_CHARS,
  USER_THEME_MAX_ARTICLES,
  USER_THEME_NAME_MAX_CHARS,
  mayBeArticleTitle,
  sameTitle,
  userThemeInputSchema,
  userThemeProblem,
} from '@wiki-sprint/shared';
import type { ThemeIcon as ThemeIconId, UserThemeDetail } from '@wiki-sprint/shared';
import { ArticleError, fetchArticle } from '../../article/api';
import { ThemeIcon } from '../../components/ThemeIcon';
import { useSession } from '../../state/store';
import { createUserTheme, updateUserTheme } from '../../state/user-themes';
import { t } from '../../text/id';
import { TitleBox } from '../lobby/PairPicker';

type ThemeEditorProps = {
  /** The theme being changed; null makes a new one. */
  theme: UserThemeDetail | null;
  onSaved: () => void;
  onCancel: () => void;
};

/**
 * Adds one article at a time. The title typed is looked up on Wikipedia, which says whether
 * the article exists and what it is really called; that name is what goes into the list.
 */
function ArticleAdder({ articles, onAdd }: { articles: string[]; onAdd(title: string): void }) {
  const [typed, setTyped] = useState('');
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const messageId = useId();
  const alive = useRef(true);
  // The list as it is now: a lookup takes a while, and an article may be removed meanwhile.
  const held = useRef(articles);
  held.current = articles;

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  async function lookUp(title: string): Promise<string | null> {
    try {
      const article = await fetchArticle(title, { apiContact: useSession.getState().apiContact });
      if (!mayBeArticleTitle(article.title)) return t.themes.addNotArticle;
      if (held.current.some((other) => sameTitle(other, article.title)))
        return t.themes.addDuplicate;
      onAdd(article.title);
      return null;
    } catch (error) {
      return error instanceof ArticleError && error.kind === 'missing'
        ? t.themes.addMissing
        : t.themes.addUnreachable;
    }
  }

  async function add(): Promise<void> {
    const title = typed.trim();
    if (title === '' || checking) return;
    if (articles.length >= USER_THEME_MAX_ARTICLES) {
      setProblem(t.themes.addFull);
      return;
    }
    if (articles.some((held) => sameTitle(held, title))) {
      setProblem(t.themes.addDuplicate);
      return;
    }
    setChecking(true);
    setProblem(null);
    const refusal = await lookUp(title);
    if (!alive.current) return;
    setChecking(false);
    setProblem(refusal);
    if (refusal === null) setTyped('');
  }

  return (
    <div
      className="article-adder"
      data-testid="article-adder"
      onKeyDown={(event) => {
        // Enter on a suggestion picks it; Enter on the typed title adds it, and never saves.
        if (event.key !== 'Enter' || event.defaultPrevented) return;
        event.preventDefault();
        void add();
      }}
    >
      <TitleBox
        label={t.themes.addLabel}
        value={typed}
        invalid={problem !== null}
        describedBy={problem === null ? undefined : messageId}
        disabled={checking}
        searchFailedText={t.themes.searchFailed}
        onChange={(value) => {
          setTyped(value);
          setProblem(null);
        }}
      />
      <button
        type="button"
        className="btn btn-secondary"
        disabled={checking || typed.trim() === ''}
        onClick={() => void add()}
      >
        {checking ? t.settings.checking : t.themes.add}
      </button>
      {problem !== null && (
        <p id={messageId} role="alert" className="notice article-adder-note">
          {problem}
        </p>
      )}
    </div>
  );
}

export function ThemeEditor({ theme, onSaved, onCancel }: ThemeEditorProps) {
  const id = useId();
  const [name, setName] = useState(theme?.name ?? '');
  const [description, setDescription] = useState(theme?.description ?? '');
  const [icon, setIcon] = useState<ThemeIconId>(theme?.icon ?? DEFAULT_THEME_ICON);
  const [articles, setArticles] = useState<string[]>(theme?.articles ?? []);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const alive = useRef(true);

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (saving) return;
    const parsed = userThemeInputSchema.safeParse({ name, description, articles, icon });
    if (!parsed.success) {
      setProblem(t.themes.problems[userThemeProblem(parsed.error.issues)]);
      return;
    }
    setProblem(null);
    setSaving(true);
    const result =
      theme === null
        ? await createUserTheme(parsed.data)
        : await updateUserTheme(theme.id, parsed.data);
    if (!alive.current) return;
    setSaving(false);
    if (result.ok) onSaved();
    else setProblem(t.themes.failures[result.reason]);
  }

  const edit =
    <V,>(setter: (value: V) => void) =>
    (value: V): void => {
      setter(value);
      setProblem(null);
    };
  return (
    <form
      className="theme-editor"
      onSubmit={(event) => void save(event)}
      noValidate
      data-testid="theme-editor"
    >
      <h2 className="home-heading">
        {theme === null ? t.themes.newHeading : t.themes.editHeading}
      </h2>
      <div>
        <label htmlFor={`${id}-name`} className="label block">
          {t.themes.name}
        </label>
        <input
          id={`${id}-name`}
          className="field mt-1"
          value={name}
          maxLength={USER_THEME_NAME_MAX_CHARS * 2}
          autoComplete="off"
          aria-describedby={`${id}-name-hint`}
          onChange={(event) => edit(setName)(event.target.value)}
        />
        <p id={`${id}-name-hint`} className="hint mt-1">
          {t.themes.nameHint}
        </p>
      </div>
      <div>
        <label htmlFor={`${id}-description`} className="label block">
          {t.themes.description}
        </label>
        <input
          id={`${id}-description`}
          className="field mt-1"
          value={description}
          maxLength={USER_THEME_DESCRIPTION_MAX_CHARS * 2}
          autoComplete="off"
          aria-describedby={`${id}-description-hint`}
          onChange={(event) => edit(setDescription)(event.target.value)}
        />
        <p id={`${id}-description-hint`} className="hint mt-1">
          {t.themes.descriptionHint}
        </p>
      </div>
      <fieldset data-testid="icon-picker">
        <legend className="label mb-1">{t.themes.icon}</legend>
        <div className="icon-choices">
          {THEME_ICONS.map((each) => (
            <label key={each} className="icon-choice" title={t.themes.icons[each]}>
              <input
                type="radio"
                name={`${id}-icon`}
                value={each}
                checked={icon === each}
                aria-label={t.themes.icons[each]}
                onChange={() => edit(setIcon)(each)}
              />
              <ThemeIcon icon={each} />
            </label>
          ))}
        </div>
      </fieldset>
      <section aria-labelledby={`${id}-articles`} className="theme-articles">
        <div className="theme-articles-head">
          <h3 id={`${id}-articles`} className="label">
            {t.themes.articles}
          </h3>
          <p className="num count-pill" data-testid="article-counter">
            {t.themes.counter(articles.length)}
          </p>
        </div>
        <p className="hint">{t.themes.addHint}</p>
        <ArticleAdder
          articles={articles}
          onAdd={(title) => {
            setArticles((current) => [...current, title]);
            setProblem(null);
          }}
        />
        {articles.length === 0 ? (
          <p className="hint">{t.themes.noArticles}</p>
        ) : (
          <ol className="article-list" data-testid="article-list">
            {articles.map((title) => (
              <li key={title}>
                <span className="min-w-0 wrap-anywhere">{title}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  aria-label={t.themes.removeArticleLabel(title)}
                  onClick={() => {
                    setArticles((current) => current.filter((other) => other !== title));
                    setProblem(null);
                  }}
                >
                  {t.themes.removeArticle}
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
      {problem !== null && (
        <p role="alert" className="notice" data-testid="theme-problem">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? t.themes.saving : t.themes.save}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          {t.themes.cancel}
        </button>
      </div>
    </form>
  );
}
