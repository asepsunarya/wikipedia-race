import { useEffect, useId, useRef, useState } from 'react';
import {
  CAPACITY_OPTIONS,
  ROUND_COUNT_MAX,
  TURN_SEC_OPTIONS,
  capacityAllowed,
  isUserThemeId,
  playsByTurns,
} from '@wiki-sprint/shared';
import type {
  Capacity,
  ClientView,
  Mode,
  RoundConfig,
  SessionSettings,
  SettingsView,
  TeamPlay,
  ThemeInfo,
  UserThemeSummary,
} from '@wiki-sprint/shared';
import { ThemeTile, builtInThemeLook, userThemeLook } from '../../components/ThemeIcon';
import type { ThemeLook } from '../../components/ThemeIcon';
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
import { loadUserTheme } from '../../state/user-themes';
import { settingsNoticeText, t } from '../../text/id';
import { RoundTable } from './RoundTable';
import { SettingsSummary } from './SettingsSummary';
import { ThemeDialog } from './ThemeDialog';

const MODES: Mode[] = ['balapan', 'tim-lawan-waktu', 'estafet', 'tim-lawan-tim'];
const TEAM_PLAYS: TeamPlay[] = ['serentak', 'estafet'];

type SegmentedProps<V extends string> = {
  legend: string;
  name: string;
  value: V;
  /** An option the room cannot take right now is shown, but cannot be chosen. */
  options: { value: V; label: string; disabled?: boolean }[];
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
              disabled={disabled === true || option.disabled === true}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type ThemeChooserProps = {
  id: string;
  settings: SettingsView;
  themes: ThemeInfo[];
  firstRound: number;
  /** The server keeps themes made by people, so the chooser offers to look for one. */
  userThemes: boolean;
  signedIn: boolean;
  /** Themes people made that this panel has seen, for the look and words of a chosen one. */
  knownUserThemes: UserThemeSummary[];
  onChange: (theme: string | null) => void;
  onUseUserTheme: (theme: UserThemeSummary) => void;
  /** The dialog opens: an edit the server does not see until a theme is chosen. */
  onOpen: () => void;
};

/** The chosen theme as its card shows it: its tile and a line about what it holds. */
function currentTheme(
  settings: SettingsView,
  chosen: ThemeInfo | undefined,
  knownUserThemes: UserThemeSummary[],
): { look: ThemeLook; line: string } {
  if (settings.theme === null)
    return { look: builtInThemeLook(null), line: t.settings.themeMixedHint };
  const { id } = settings.theme;
  if (!isUserThemeId(id))
    return {
      look: builtInThemeLook(id),
      line:
        chosen === undefined ? '' : t.settings.themeHint(chosen.description, chosen.articleCount),
    };
  const known = knownUserThemes.find((theme) => theme.id === id);
  if (known === undefined) return { look: userThemeLook(id), line: t.settings.themeUserLine };
  return {
    look: userThemeLook(id, known.icon),
    line: known.description || t.themes.byOwner(known.articleCount, known.owner),
  };
}

/**
 * Where random pairs come from: every topic, or one theme. The chosen theme shows as a small
 * card; its button opens a dialog with every theme to choose from. What the choice means for
 * the rounds is said in the lines below the card.
 */
function ThemeChooser({
  id,
  settings,
  themes,
  firstRound,
  userThemes,
  signedIn,
  knownUserThemes,
  onChange,
  onUseUserTheme,
  onOpen,
}: ThemeChooserProps) {
  const [choosing, setChoosing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasChoosing = useRef(false);
  const chosen = themes.find((theme) => theme.id === settings.theme?.id);
  const fallbacks = chosen === undefined ? [] : themeFallbacks(settings, chosen, firstRound);
  const { look, line } = currentTheme(settings, chosen, knownUserThemes);
  const ofUser = settings.theme !== null && isUserThemeId(settings.theme.id);

  // The dialog is gone and the page behind it can be used again: the focus goes back to the
  // button that opened it.
  useEffect(() => {
    if (wasChoosing.current && !choosing) trigger.current?.focus();
    wasChoosing.current = choosing;
  }, [choosing]);

  return (
    <div data-testid="theme">
      <p id={`${id}-theme`} className="label">
        {t.settings.theme}
      </p>
      <div
        className="theme-current mt-1"
        role="group"
        aria-labelledby={`${id}-theme`}
        data-testid="theme-current"
      >
        <ThemeTile look={look} />
        <div className="theme-current-words">
          <p className="theme-current-name" data-testid="theme-current-name">
            {settings.theme?.name ?? t.settings.themeMixed}
          </p>
          <p className="theme-current-line" data-testid="theme-current-line">
            {line}
          </p>
        </div>
        <button
          type="button"
          ref={trigger}
          className="btn btn-secondary btn-small"
          aria-haspopup="dialog"
          onClick={() => {
            onOpen();
            setChoosing(true);
          }}
        >
          {t.settings.themeChange}
        </button>
      </div>
      <div className="hint mt-1" data-testid="theme-hint">
        {ofUser && <p>{t.settings.themeUserHint}</p>}
        {fallbacks.map(({ wanted, used }) => (
          <p key={wanted}>
            {t.settings.themeFallback(t.difficulties[wanted], t.difficulties[used])}
          </p>
        ))}
      </div>
      {choosing && (
        <ThemeDialog
          selectedId={settings.theme?.id ?? null}
          themes={themes}
          userThemes={userThemes}
          signedIn={signedIn}
          onChoose={(theme) => {
            setChoosing(false);
            onChange(theme);
          }}
          onUseUserTheme={(theme) => {
            setChoosing(false);
            onUseUserTheme(theme);
          }}
          onClose={() => setChoosing(false)}
        />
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
  // Themes people made that the room plays or the host chose here: their names, for the panel
  // to show a choice the server has not confirmed yet, and their icons for its card.
  const [picked, setPicked] = useState<UserThemeSummary[]>([]);
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const heldThemeId = view.settings.theme?.id ?? null;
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
  const seated = view.players.filter((p) => p.role === 'player').length;
  const seatedRef = useRef(seated);
  seatedRef.current = seated;

  function keep(next: SessionSettings | null): void {
    draftRef.current = next;
    setDraft(next);
  }

  // A lobby opened by a reload has not asked yet who is signed in and what the server keeps.
  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  // A room that already plays a theme someone made, such as after a reload: only its name came
  // with the room, so the rest is asked for. Without an answer the card shows the default icon.
  useEffect(() => {
    if (!userThemes || heldThemeId === null || !isUserThemeId(heldThemeId)) return;
    if (pickedRef.current.some((theme) => theme.id === heldThemeId)) return;
    let left = false;
    void loadUserTheme(heldThemeId).then((result) => {
      if (left || !result.ok) return;
      const theme = result.value;
      setPicked((before) => [...before.filter((other) => other.id !== theme.id), theme]);
    });
    return () => {
      left = true;
    };
  }, [userThemes, heldThemeId]);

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
    setNotice(settingsNoticeText(ack.reason, seatedRef.current));
  }

  /**
   * A picker or the theme dialog opens at a round's result while "Lanjut otomatis" counts down.
   * The server cannot see a dialog, so the countdown is paused as "Jeda" would: no round starts
   * while the host is still choosing, and the host resumes it when done.
   */
  function holdAdvance(): void {
    if (view.advance != null && view.advance.at !== null)
      void send('host:advance', { paused: true }, { quiet: true });
  }

  const settings = draft === null ? view.settings : previewView(draft, [...themes, ...picked]);
  // A room past 20 has no relay to offer; a line under the modes says why.
  const crowded = !capacityAllowed({ mode: 'estafet', teamPlay: 'serentak' }, settings.capacity);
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
          <div>
            <Segmented
              legend={t.settings.mode}
              name={`${id}-mode`}
              value={settings.mode}
              options={MODES.map((mode) => ({
                value: mode,
                label: t.modes[mode],
                disabled: !capacityAllowed(
                  { mode, teamPlay: mode === 'tim-lawan-tim' ? settings.teamPlay : 'serentak' },
                  settings.capacity,
                ),
              }))}
              columns4
              onChange={(mode) => void change((s) => withMode(s, mode))}
            />
            {crowded && (
              <p className="hint mt-1" data-testid="mode-reason">
                {t.settings.capacityTurnBased}
              </p>
            )}
          </div>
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
                disabled: !capacityAllowed({ mode: settings.mode, teamPlay }, settings.capacity),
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
          knownUserThemes={picked}
          onOpen={holdAdvance}
          onChange={(theme) => void change((s) => ({ ...s, theme }))}
          onUseUserTheme={(theme) => {
            setPicked((before) => [...before.filter((other) => other.id !== theme.id), theme]);
            void change((s) => ({ ...s, theme: theme.id }));
          }}
        />
        <div data-testid="capacity">
          <Segmented<`${Capacity}`>
            legend={t.settings.capacity}
            name={`${id}-capacity`}
            value={`${settings.capacity}`}
            options={CAPACITY_OPTIONS.map((capacity) => ({
              value: `${capacity}` as const,
              label: t.settings.capacityOption(capacity),
              disabled: capacity < seated || !capacityAllowed(settings, capacity),
            }))}
            columns4
            onChange={(value) =>
              void change((s) => ({ ...s, capacity: Number(value) as Capacity }))
            }
          />
          {playsByTurns(settings) && (
            <p className="hint mt-1" data-testid="capacity-reason">
              {t.settings.capacityTurnBased}
            </p>
          )}
          {seated > CAPACITY_OPTIONS[0] && (
            <p className="hint mt-1" data-testid="capacity-players">
              {t.settings.capacityBelowPlayers(seated)}
            </p>
          )}
        </div>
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
        <div data-testid="auto-advance-setting">
          <Segmented
            legend={t.settings.autoAdvance}
            name={`${id}-auto-advance`}
            value={settings.autoAdvance ? 'on' : 'off'}
            options={[
              { value: 'off', label: t.settings.autoAdvanceOff },
              { value: 'on', label: t.settings.autoAdvanceOn },
            ]}
            onChange={(value) => void change((s) => ({ ...s, autoAdvance: value === 'on' }))}
          />
          <p className="hint mt-1">{t.settings.autoAdvanceHint}</p>
        </div>
      </div>
      <div className="mt-6">
        <RoundTable
          settings={settings}
          firstRound={played}
          shared={view.you.role === 'presenter'}
          onRound={(index, patch: Partial<RoundConfig>) =>
            void change((s) => withRound(s, index, patch, played))
          }
          onPicker={holdAdvance}
        />
      </div>
    </section>
  );
}
