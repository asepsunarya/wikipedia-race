import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { nameSchema } from '@wiki-sprint/shared';
import { Avatar } from '../components/Avatar';
import {
  signInFailed,
  signInUrl,
  suggestedName,
  useAccount,
  withoutSignInMark,
} from '../state/account';
import { loadName } from '../state/identity';
import { normaliseCode } from '../state/invite';
import { useSession } from '../state/store';
import { nameNoticeText, t } from '../text/id';
import { MyThemes } from './themes/MyThemes';

function NameField({
  value,
  onChange,
  invalid,
}: {
  value: string;
  onChange(value: string): void;
  invalid: boolean;
}) {
  return (
    <div>
      <label htmlFor="player-name" className="block font-medium">
        {t.home.nameLabel}
      </label>
      <input
        id="player-name"
        className="field mt-2"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="nickname"
        spellCheck={false}
        aria-describedby="player-name-hint"
        aria-invalid={invalid}
      />
      <p id="player-name-hint" className="hint mt-2">
        {t.home.nameHint}
      </p>
    </div>
  );
}

function Rules() {
  return (
    <section className="panel" aria-labelledby="rules-heading">
      <h2 id="rules-heading" className="panel-tag">
        {t.home.rulesHeading}
      </h2>
      <ol className="rules">
        {t.home.rules.map((rule, index) => (
          <li key={rule}>
            <span className="num rank-badge">{index + 1}</span>
            <span>{rule}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Signing in is an extra, never a gate: the row is absent when the server cannot sign anyone
 * in, and the forms above work the same whoever is signed in.
 */
function AccountRow({
  onProblem,
  onThemes,
}: {
  onProblem(message: string): void;
  onThemes(): void;
}) {
  const user = useAccount((s) => s.user);
  const signInAvailable = useAccount((s) => s.signInAvailable);
  const themesAvailable = useAccount((s) => s.themesAvailable);
  const signOut = useAccount((s) => s.signOut);

  async function leave(): Promise<void> {
    // The connection was opened as the signed-in user; a fresh page opens one that is not.
    if (await signOut()) location.reload();
    else onProblem(t.account.signOutFailed);
  }

  if (user !== null)
    return (
      <div className="account-row" data-testid="account">
        <p className="account-who">
          <Avatar name={user.name} tone={0} />
          <span className="min-w-0">
            <span className="label block">{t.account.signedInAs}</span>
            <span className="account-name">{user.name}</span>
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          {themesAvailable && (
            <button type="button" className="btn btn-secondary btn-small" onClick={onThemes}>
              {t.account.myThemes}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => void leave()}
          >
            {t.account.signOut}
          </button>
        </div>
      </div>
    );
  if (!signInAvailable) return null;
  return (
    <div className="account-row" data-testid="account">
      <a className="btn btn-secondary btn-small" href={signInUrl(document.baseURI, location)}>
        {t.account.signIn}
      </a>
      <p className="hint">{t.account.signInHint}</p>
    </div>
  );
}

export function Home() {
  const invite = useSession((s) => s.invite);
  const notice = useSession((s) => s.notice);
  const createRoom = useSession((s) => s.createRoom);
  const joinRoom = useSession((s) => s.joinRoom);
  const online = useSession((s) => s.online);
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(() =>
    signInFailed(location.search) ? t.account.signInFailed : null,
  );
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  // The signed-in user's own themes take the place of the home screen while they are open.
  const [showThemes, setShowThemes] = useState(false);
  const loadAccount = useAccount((s) => s.load);
  const user = useAccount((s) => s.user);

  useEffect(() => {
    if (signInFailed(location.search)) history.replaceState(null, '', withoutSignInMark(location));
    void loadAccount();
  }, [loadAccount]);

  // A signed-in user with no nickname on this device is offered their given name to start from.
  useEffect(() => {
    if (user !== null) setName((current) => (current === '' ? suggestedName(user) : current));
  }, [user]);

  async function run(action: (validName: string) => Promise<void>): Promise<void> {
    if (busy.current) return;
    const parsed = nameSchema.safeParse(name);
    if (!parsed.success) {
      setProblem(nameNoticeText(parsed.error.issues));
      return;
    }
    setProblem(null);
    busy.current = true;
    setPending(true);
    try {
      await action(parsed.data);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function create(): void {
    void run(createRoom);
  }

  function joinInvite(event: FormEvent): void {
    event.preventDefault();
    if (invite !== null) void run((validName) => joinRoom(invite, validName));
  }

  function joinWithCode(event: FormEvent): void {
    event.preventDefault();
    const room = normaliseCode(code);
    if (room === null) {
      setProblem(t.notice.badCode);
      return;
    }
    void run((validName) => joinRoom(room, validName));
  }

  // Every screen opens at its top; this one is switched to without the session changing.
  const shownThemes = useRef(false);
  useEffect(() => {
    if (shownThemes.current !== showThemes) window.scrollTo({ top: 0 });
    shownThemes.current = showThemes;
  }, [showThemes]);

  if (showThemes && user !== null) return <MyThemes onBack={() => setShowThemes(false)} />;

  const message = problem ?? notice;
  const nameField = (
    <NameField
      value={name}
      onChange={(value) => {
        setName(value);
        setProblem(null);
      }}
      invalid={problem === t.notice.badName || problem === t.notice.nameHidden}
    />
  );

  return (
    <div className="shell home">
      <div className="panel panel-tail home-main">
        <h1 className="panel-tag">{t.home.title}</h1>
        {message !== null && (
          <p role="alert" className="notice mb-6">
            {message}
          </p>
        )}
        {invite !== null ? (
          <form onSubmit={joinInvite} aria-labelledby="invite-heading">
            <h2 id="invite-heading" className="home-heading">
              {t.home.joinHeading}
            </h2>
            <p className="room-code mt-2">{invite}</p>
            <div className="mt-6">{nameField}</div>
            <button
              type="submit"
              className="btn btn-primary btn-large mt-6 w-full sm:w-auto"
              disabled={pending || !online}
            >
              {t.home.join}
            </button>
          </form>
        ) : (
          <>
            {nameField}
            <section className="mt-8" aria-labelledby="join-heading">
              <h2 id="join-heading" className="home-heading">
                {t.home.joinHeading}
              </h2>
              <form onSubmit={joinWithCode} className="mt-3">
                <label htmlFor="room-code" className="block font-medium">
                  {t.home.codeLabel}
                </label>
                <div className="mt-2 flex flex-wrap gap-3">
                  <input
                    id="room-code"
                    className="field field-code w-44"
                    value={code}
                    onChange={(event) => {
                      setCode(event.target.value);
                      setProblem(null);
                    }}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={8}
                    aria-describedby="room-code-hint"
                    aria-invalid={problem === t.notice.badCode}
                  />
                  <button type="submit" className="btn btn-primary" disabled={pending || !online}>
                    {t.home.join}
                  </button>
                </div>
                <p id="room-code-hint" className="hint mt-2">
                  {t.home.codeHint}
                </p>
              </form>
            </section>
          </>
        )}
        <AccountRow onProblem={setProblem} onThemes={() => setShowThemes(true)} />
      </div>
      <div className="home-side">
        <section
          className="panel choice-panel"
          aria-labelledby={invite !== null ? 'other-heading' : 'create-heading'}
        >
          <h2 id={invite !== null ? 'other-heading' : 'create-heading'} className="choice-heading">
            {invite !== null ? t.home.otherRoomHeading : t.home.createHeading}
          </h2>
          {invite === null && <p className="choice-hint">{t.home.createHint}</p>}
          <button
            type="button"
            className="choice-bar"
            onClick={create}
            disabled={pending || !online}
          >
            {t.home.create}
          </button>
        </section>
        <Rules />
      </div>
    </div>
  );
}
