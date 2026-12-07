import { useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { isUserThemeId } from '@wiki-sprint/shared';
import type { ThemeInfo, UserThemeSummary } from '@wiki-sprint/shared';
import { Dialog } from '../../components/Dialog';
import { builtInThemeLook } from '../../components/ThemeIcon';
import { t } from '../../text/id';
import { ThemeCard } from './ThemeCard';
import { UserThemePicker } from './UserThemePicker';

type Tab = 'built-in' | 'user';
const TABS: Tab[] = ['built-in', 'user'];
const TAB_LABELS: Record<Tab, string> = {
  'built-in': t.settings.themeTabBuiltIn,
  user: t.settings.themeTabUser,
};

type ThemeDialogProps = {
  /** The id of the theme the room plays now; null for Campuran. */
  selectedId: string | null;
  themes: ThemeInfo[];
  /** The server keeps themes made by people, so the dialog has a tab to look for one. */
  userThemes: boolean;
  signedIn: boolean;
  onChoose: (theme: string | null) => void;
  onUseUserTheme: (theme: UserThemeSummary) => void;
  onClose: () => void;
};

/**
 * Where the host chooses the theme: Campuran and the built-in themes as cards, and on a second
 * tab the themes people made. Choosing a card is the whole action; whoever opened the dialog
 * closes it.
 */
export function ThemeDialog({
  selectedId,
  themes,
  userThemes,
  signedIn,
  onChoose,
  onUseUserTheme,
  onClose,
}: ThemeDialogProps) {
  const id = useId();
  const [tab, setTab] = useState<Tab>(
    userThemes && selectedId !== null && isUserThemeId(selectedId) ? 'user' : 'built-in',
  );
  const body = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const shown: Tab = userThemes ? tab : 'built-in';

  function onTabKey(event: KeyboardEvent): void {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = TABS[(TABS.indexOf(shown) + step + TABS.length) % TABS.length]!;
    setTab(next);
    tabs.current?.querySelector<HTMLElement>(`#${CSS.escape(`${id}-tab-${next}`)}`)?.focus();
  }

  return (
    <Dialog
      title={t.settings.themeDialogHeading}
      closeLabel={t.settings.themeDialogClose}
      onClose={onClose}
    >
      {userThemes && (
        <div
          className="theme-tabs"
          role="tablist"
          aria-label={t.settings.themeTabs}
          ref={tabs}
          onKeyDown={onTabKey}
        >
          {TABS.map((each) => (
            <button
              key={each}
              type="button"
              role="tab"
              id={`${id}-tab-${each}`}
              className="theme-tab"
              aria-selected={each === shown}
              aria-controls={`${id}-panel`}
              tabIndex={each === shown ? 0 : -1}
              onClick={() => setTab(each)}
            >
              {TAB_LABELS[each]}
            </button>
          ))}
        </div>
      )}
      <div
        className="modal-body"
        ref={body}
        id={`${id}-panel`}
        role={userThemes ? 'tabpanel' : undefined}
        aria-labelledby={userThemes ? `${id}-tab-${shown}` : undefined}
        data-testid="theme-dialog-body"
      >
        {shown === 'built-in' ? (
          <ul className="theme-grid">
            <li>
              <ThemeCard
                look={builtInThemeLook(null)}
                name={t.settings.themeMixed}
                description={t.settings.themeMixedHint}
                meta=""
                selected={selectedId === null}
                onChoose={() => onChoose(null)}
              />
            </li>
            {themes.map((theme) => (
              <li key={theme.id}>
                <ThemeCard
                  look={builtInThemeLook(theme.id)}
                  name={theme.name}
                  description={theme.description}
                  meta={t.themes.articleCount(theme.articleCount)}
                  selected={theme.id === selectedId}
                  onChoose={() => onChoose(theme.id)}
                />
              </li>
            ))}
          </ul>
        ) : (
          <UserThemePicker
            signedIn={signedIn}
            selectedId={selectedId}
            scrollRoot={body}
            onUse={onUseUserTheme}
          />
        )}
      </div>
    </Dialog>
  );
}
