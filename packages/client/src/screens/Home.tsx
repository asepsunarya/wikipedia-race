import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { nameSchema } from '@wiki-sprint/shared';
import { loadName } from '../state/identity';
import { normaliseCode } from '../state/invite';
import { useSession } from '../state/store';
import { nameNoticeText, t } from '../text/id';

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
    <section aria-labelledby="rules-heading">
      <h2 id="rules-heading" className="label">
        {t.home.rulesHeading}
      </h2>
      <ol className="mt-3 border-b border-line">
        {t.home.rules.map((rule, index) => (
          <li key={rule} className="flex gap-4 border-t border-line py-3">
            <span className="num text-muted">{index + 1}</span>
            <span>{rule}</span>
          </li>
        ))}
      </ol>
    </section>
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
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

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
    <div className="shell grid gap-x-8 gap-y-12 pt-8 md:grid-cols-12 md:pt-12">
      <h1 className="sr-only">{t.home.title}</h1>
      <div className="md:col-span-6 lg:col-span-5">
        {message !== null && (
          <p role="alert" className="notice mb-8">
            {message}
          </p>
        )}
        {invite !== null ? (
          <>
            <form onSubmit={joinInvite} aria-labelledby="invite-heading">
              <h2 id="invite-heading" className="label">
                {t.home.joinHeading}
              </h2>
              <p className="room-code mt-3">{invite}</p>
              <div className="mt-8">{nameField}</div>
              <button
                type="submit"
                className="btn btn-primary mt-6 w-full sm:w-auto"
                disabled={pending || !online}
              >
                {t.home.join}
              </button>
            </form>
            <section className="rule mt-10 pt-6" aria-labelledby="other-heading">
              <h2 id="other-heading" className="label">
                {t.home.otherRoomHeading}
              </h2>
              <button
                type="button"
                className="btn btn-secondary mt-4 w-full sm:w-auto"
                onClick={create}
                disabled={pending || !online}
              >
                {t.home.create}
              </button>
            </section>
          </>
        ) : (
          <>
            {nameField}
            <section className="rule mt-10 pt-6" aria-labelledby="create-heading">
              <h2 id="create-heading" className="label">
                {t.home.createHeading}
              </h2>
              <p className="mt-2">{t.home.createHint}</p>
              <button
                type="button"
                className="btn btn-primary mt-4 w-full sm:w-auto"
                onClick={create}
                disabled={pending || !online}
              >
                {t.home.create}
              </button>
            </section>
            <section className="rule mt-10 pt-6" aria-labelledby="join-heading">
              <h2 id="join-heading" className="label">
                {t.home.joinHeading}
              </h2>
              <form onSubmit={joinWithCode} className="mt-4">
                <label htmlFor="room-code" className="block font-medium">
                  {t.home.codeLabel}
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="room-code"
                    className="field field-code w-40"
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
                  <button type="submit" className="btn btn-secondary" disabled={pending || !online}>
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
      </div>
      <div className="md:col-span-5 md:col-start-8">
        <Rules />
      </div>
    </div>
  );
}
