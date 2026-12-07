import { useEffect, useId, useRef, useState } from 'react';
import {
  ROUND_COUNT_MAX,
  TURN_SEC_OPTIONS,
  isUserThemeId,
  playsByTurns,
} from '@wiki-sprint/shared';
import type {
  ClientView,
  Mode,
  RoundConfig,
  SessionSettings,
  SettingsView,
  TeamPlay,
  ThemeInfo,
  UserThemeSummary,
} from '@wiki-sprint/shared';
import { useAccount } from '../../state/account';
import {
  previewView,
  sameSettings,
  themeFallbacks,
  toSettings,
  withMode,
  withPerRound,
  withRound,
  withRoundCount,
} from '../../state/settings-draft';
import { useSession } from '../../state/store';
import { settingsNoticeText, t } from '../../text/id';
import { RoundTable } from './RoundTable';
import { SettingsSummary } from './SettingsSummary';
import { UserThemePicker } from './UserThemePicker';

const MODES: Mode[] = ['balapan', 'tim-lawan-waktu', 'estafet', 'tim-lawan-tim'];
const TEAM_PLAYS: TeamPlay[] = ['serentak', 'estafet'];

type SegmentedProps<V extends string> = {
  legend: string;
  name: string;
  value: V;
  options: { value: V; label: string }[];
  disabled?: boolean;
  columns4?: boolean;
  onChange: (value: V) => void;
};

export function Segmented<V extends string>({
  legend,
  name,
  value,
  options,
  disabled,
  columns4,
  onChange,
}: SegmentedProps<V>) {
  return (
    <fieldset>
      <legend className="label mb-1">{legend}</legend>
      <div className={columns4 ? 'segmented segmented-4' : 'segmented'}>
        {options.map((option) => (
          <label key={option.value} className="segment">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={disabled}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The select's entry that opens the list of themes people made; no theme has this id. */
const USER_THEMES_OPTION = 'cari-tema-pengguna';

type ThemeChooserProps = {
  id: string;
  settings: SettingsView;
  themes: ThemeInfo[];
  firstRound: number;
  /** The server keeps themes made by people, so the chooser offers to look for one. */
  userThemes: boolean;
  signedIn: boolean;
  onChange: (theme: string | null) => void;
  onUseUserTheme: (theme: UserThemeSummary) => void;
};

function themeHint(settings: SettingsView, chosen: ThemeInfo | undefined): string {
  if (chosen !== undefined) return t.settings.themeHint(chosen.description, chosen.articleCount);
  if (settings.theme === null) return t.settings.themeMixedHint;
  return isUserThemeId(settings.theme.id) ? t.settings.themeUserHint : '';
}

/**
 * Where random pairs come from: every topic, or one theme. A list too long for pills, so a
 * select, with what the chosen theme holds as a hint below it. Themes people made are too many
 * to list: the last entry opens a search for them under the select.
 */
function ThemeChooser({
  id,
  settings,
  themes,
  firstRound,
  userThemes,
  signedIn,
  onChange,
  onUseUserTheme,
}: ThemeChooserProps) {
  const [picking, setPicking] = useState(false);
  const select = useRef<HTMLSelectElement>(null);
  const chosen = themes.find((theme) => theme.id === settings.theme?.id);
  const fallbacks = chosen === undefined ? [] : themeFallbacks(settings, chosen, firstRound);

  function closePicker(): void {
    setPicking(false);
    select.current?.focus();
  }

  return (
    <div data-testid="theme">
      <label htmlFor={`${id}-theme`} className="label block">
        {t.settings.theme}
      </label>
      <select
        id={`${id}-theme`}
        ref={select}
        className="field mt-1"
        value={settings.theme?.id ?? ''}
        aria-describedby={`${id}-theme-hint`}
        onChange={(event) => {
          if (event.target.value === USER_THEMES_OPTION) {
            setPicking(true);
            return;
          }
          setPicking(false);
          onChange(event.target.value === '' ? null : event.target.value);
        }}
      >
        <option value="">{t.settings.themeMixed}</option>
        {settings.theme !== null && chosen === undefined && (
          <option value={settings.theme.id}>{settings.theme.name}</option>
        )}
        {themes.map((theme) => (
          <option key={theme.id} value={theme.id}>
            {theme.name}
          </option>
        ))}
        {userThemes && <option value={USER_THEMES_OPTION}>{t.settings.themeUser}</option>}
      </select>
      <div id={`${id}-theme-hint`} className="hint mt-1" data-testid="theme-hint">
        <p>{themeHint(settings, chosen)}</p>
        {fallbacks.map(({ wanted, used }) => (
          <p key={wanted}>
            {t.settings.themeFallback(t.difficulties[wanted], t.difficulties[used])}
          </p>
        ))}
      </div>
      {picking && userThemes && (
        <div className="mt-3">
          <UserThemePicker
            signedIn={signedIn}
            onUse={(theme) => {
              closePicker();
              onUseUserTheme(theme);
            }}
            onClose={closePicker}
          />
        </div>
      )}
    </div>
  );
}

/**
 * The settings: a form for the host, a short summary for everyone else.
 */
export function SettingsPanel({ view }: { view: ClientView }) {
  return view.you.isHost ? (
    <SettingsForm view={view} />
  ) : (
    <SettingsSummary settings={view.settings} />
  );
}

/**
 * The host's settings. The form always shows the settings the server holds; a change goes out as
 * a complete settings object and only shows once the server has accepted it.
 */
function SettingsForm({ view }: { view: ClientView }) {
  const send = useSession((s) => s.send);
  const themes = useSession((s) => s.themes);
  const userThemes = useAccount((s) => s.themesAvailable);
  const signedIn = useAccount((s) => s.user !== null);
  const loadAccount = useAccount((s) => s.load);
  // Themes people made that the host chose here: their names, for the panel to show a choice
  // the server has not confirmed yet.
  const [picked, setPicked] = useState<UserThemeSummary[]>([]);
  const between = view.phase === 'round-result';
  const played = between ? view.outcomes.length : 0;
  const id = useId();
  const [inFlight, setInFlight] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  // What the host chose and the server has not confirmed yet. It is what the panel shows, and the
  // base for the next change, so quick changes build on each other and an older answer cannot undo
  // a newer choice. A refusal drops it and the panel falls back to the settings the server holds.
  const [draft, setDraft] = useState<SessionSettings | null>(null);
  const draftRef = useRef<SessionSettings | null>(null);
  // The settings of the latest view. A change can be made by a callback from an earlier render,
  // such as a pair whose check outlasted a view, so it reads them here rather than from its render.
  const held = useRef(view.settings);
  const waiting = useRef(0);

  function keep(next: SessionSettings | null): void {
    draftRef.current = next;
    setDraft(next);
  }

  // A lobby opened by a reload has not asked yet who is signed in and what the server keeps.
  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  useEffect(() => {
    held.current = view.settings;
    if (waiting.current === 0) keep(null);
  }, [view.settings]);

  useEffect(() => {
    const current = draftRef.current;
    if (inFlight === 0 && current !== null && sameSettings(current, toSettings(view.settings)))
      keep(null);
  }, [inFlight, view.settings]);

  async function change(edit: (s: SessionSettings) => SessionSettings): Promise<void> {
    const next = edit(draftRef.current ?? toSettings(held.current));
    keep(next);
    waiting.current++;
    setInFlight(waiting.current);
    setNotice(null);
    const ack = await send('host:settings', { settings: next }, { quiet: true });
    waiting.current--;
    setInFlight(waiting.current);
    if (ack.ok) return;
    keep(null);
    setNotice(settingsNoticeText(ack.reason));
  }

  const settings = draft === null ? view.settings : previewView(draft, [...themes, ...picked]);
  const roundOptions = Array.from(
    { length: ROUND_COUNT_MAX - Math.max(played, 1) + 1 },
    (_, i) => Math.max(played, 1) + i,
  );
  const heading = between ? t.settings.betweenHeading : t.settings.heading;
  return (
    <section className="panel" aria-labelledby={`${id}-heading`} data-testid="settings">
      <h2 id={`${id}-heading`} className="panel-tag">
        {heading}
      </h2>
      <p className="hint panel-corner" aria-live="polite">
        {inFlight > 0 ? t.settings.saving : ''}
      </p>
      {between && <p className="hint">{t.settings.betweenHint}</p>}
      {notice !== null && (
        <p role="alert" className="notice mt-3">
          {notice}
        </p>
      )}
      <div className="mt-2 grid gap-5">
        {!between && (
          <Segmented
            legend={t.settings.mode}
            name={`${id}-mode`}
            value={settings.mode}
            options={MODES.map((mode) => ({ value: mode, label: t.modes[mode] }))}
            columns4
            onChange={(mode) => void change((s) => withMode(s, mode))}
          />
        )}
        {!between && settings.mode === 'tim-lawan-tim' && (
          <div data-testid="team-play">
            <Segmented
              legend={t.settings.teamPlay}
              name={`${id}-team-play`}
              value={settings.teamPlay}
              options={TEAM_PLAYS.map((teamPlay) => ({
                value: teamPlay,
                label: t.teamPlays[teamPlay],
              }))}
              onChange={(teamPlay) => void change((s) => ({ ...s, teamPlay }))}
            />
            <p className="hint mt-1">{t.settings.teamPlayHint[settings.teamPlay]}</p>
          </div>
        )}
        <ThemeChooser
          id={id}
          settings={settings}
          themes={themes}
          firstRound={played}
          userThemes={userThemes}
          signedIn={signedIn}
          onChange={(theme) => void change((s) => ({ ...s, theme }))}
          onUseUserTheme={(theme) => {
            setPicked((before) => [...before.filter((other) => other.id !== theme.id), theme]);
            void change((s) => ({ ...s, theme: theme.id }));
          }}
        />
        <div className="round-controls">
          <div>
            <label htmlFor={`${id}-count`} className="label block">
              {t.settings.roundCount}
            </label>
            <select
              id={`${id}-count`}
              className="field mt-1"
              value={settings.roundCount}
              onChange={(event) =>
                void change((s) => withRoundCount(s, Number(event.target.value)))
              }
            >
              {roundOptions.map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
          </div>
          {playsByTurns(settings) && (
            <div>
              <label htmlFor={`${id}-turn`} className="label block">
                {t.settings.turnSec}
              </label>
              <select
                id={`${id}-turn`}
                className="field mt-1"
                value={settings.turnSec}
                onChange={(event) =>
                  void change((s) => ({
                    ...s,
                    turnSec: Number(event.target.value) as SessionSettings['turnSec'],
                  }))
                }
              >
                {TURN_SEC_OPTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {t.settings.seconds(sec)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <Segmented
          legend={t.settings.arrange}
          name={`${id}-per-round`}
          value={settings.perRound ? 'each' : 'same'}
          options={[
            { value: 'same', label: t.settings.sameForAll },
            { value: 'each', label: t.settings.perRound },
          ]}
          onChange={(value) => void change((s) => withPerRound(s, value === 'each', played))}
        />
        {settings.mode === 'balapan' && (
          <div data-testid="hints">
            <Segmented
              legend={t.settings.hints}
              name={`${id}-hints`}
              value={settings.hints ? 'on' : 'off'}
              options={[
                { value: 'on', label: t.settings.hintsOn },
                { value: 'off', label: t.settings.hintsOff },
              ]}
              onChange={(value) => void change((s) => ({ ...s, hints: value === 'on' }))}
            />
            <p className="hint mt-1">{t.settings.hintsHint[settings.hints ? 'on' : 'off']}</p>
          </div>
        )}
      </div>
      <div className="mt-6">
        <RoundTable
          settings={settings}
          firstRound={played}
          shared={view.you.role === 'presenter'}
          onRound={(index, patch: Partial<RoundConfig>) =>
            void change((s) => withRound(s, index, patch, played))
          }
        />
      </div>
    </section>
  );
}
