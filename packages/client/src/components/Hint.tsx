import { useEffect, useRef, useState } from 'react';
import { HINT_PENALTY, sameTitle } from '@wiki-sprint/shared';
import type { Article } from '../article/api';
import { useSession } from '../state/store';
import { t } from '../text/id';
import { hints } from './reader';

/**
 * Where the player's hint stands. Every state but `idle` belongs to the step it was made on:
 * once the player moves to another article it no longer shows. `failed` keeps the link that was
 * found when only telling the server went wrong.
 */
type HintState =
  | { kind: 'idle' }
  | { kind: 'asking' | 'looking' | 'none'; step: number }
  | { kind: 'failed'; step: number; title?: string }
  | { kind: 'shown'; step: number; title: string };

const IDLE: HintState = { kind: 'idle' };

export type HintControl = {
  state: HintState;
  /** A hint is being found or reported: the player stays on the article until that is over. */
  busy(): boolean;
  ask(): void;
  cancel(): void;
  take(): Promise<void>;
};

type HintPlace = {
  round: number;
  step: number;
  target: string;
  /** The open article, once it is the one the server has the player on. */
  article: Article | null;
  previous: string | undefined;
  /** The articles the round forbids: no hint points at one, or through one. */
  banned: readonly string[];
  /** The server has the player's hint for this round as taken. */
  used: boolean;
};

/**
 * What to show at `step`. Once the server has the hint as taken, a link found for it is shown
 * even if the answer to the request never came, and nothing says the hint is still unused.
 */
function visible(state: HintState, step: number, used: boolean): HintState {
  if (state.kind === 'idle' || state.step !== step) return IDLE;
  if (!used || state.kind === 'shown' || state.kind === 'looking') return state;
  return state.kind === 'failed' && state.title !== undefined
    ? { kind: 'shown', step, title: state.title }
    : IDLE;
}

/**
 * The round's one hint for the player reading `article` at `step`. The link is looked up by this
 * browser first; only when one is found is the server told the hint was taken, and only once it
 * has accepted that is the link shown. So a lookup that finds nothing, fails or runs out of time
 * costs nothing. The server is only told while the player is still on the article the link was
 * found in.
 */
export function useHint(at: HintPlace): HintControl {
  const send = useSession((s) => s.send);
  const [state, setState] = useState<HintState>(IDLE);
  const pending = useRef(false);
  const latest = useRef(at);
  useEffect(() => {
    latest.current = at;
  });
  const { round, step, target, article, previous, banned, used } = at;

  async function taken(from: Article): Promise<HintState> {
    const stillThere = (): boolean => {
      const now = latest.current;
      return (
        now.round === round &&
        now.step === step &&
        now.article !== null &&
        sameTitle(now.article.title, from.title)
      );
    };
    let title: string;
    try {
      const hint = await hints.find(from, target, previous, banned);
      if (hint.kind === 'none') return { kind: 'none', step };
      title = hint.title;
    } catch {
      return { kind: 'failed', step };
    }
    if (!stillThere()) return IDLE;
    const ack = await send('hint:request', { round, step }, { quiet: true });
    if (!stillThere()) return IDLE;
    // "Already taken" is the answer to a request whose first answer was lost: the link is owed.
    if (ack.ok || ack.reason === 'hint-used') return { kind: 'shown', step, title };
    return { kind: 'failed', step, title };
  }

  async function take(): Promise<void> {
    if (article === null || pending.current) return;
    pending.current = true;
    setState({ kind: 'looking', step });
    try {
      setState(await taken(article));
    } finally {
      pending.current = false;
    }
  }

  return {
    state: visible(state, step, used),
    busy: () => pending.current,
    ask: () => setState({ kind: 'asking', step }),
    cancel: () => setState(IDLE),
    take,
  };
}

/** The button beside Back. Once the hint is taken it stays, switched off, for the rest of the round. */
export function HintButton({
  hint,
  used,
  ready,
}: {
  hint: HintControl;
  used: boolean;
  /** The article the server has the player on is open, so a hint can be found for it. */
  ready: boolean;
}) {
  const busy = hint.state.kind === 'asking' || hint.state.kind === 'looking';
  return (
    <button
      type="button"
      className="btn btn-secondary btn-small shrink-0"
      data-testid="hint-button"
      disabled={used || busy || !ready}
      onClick={hint.ask}
    >
      {used ? t.hint.used : t.hint.button}
    </button>
  );
}

/**
 * What the hint says under the trail: the question with its cost, the link to try, or why not.
 * "Ya" waits for `ready`, the same as the button: without the article there is nothing to find.
 */
export function HintLine({ hint, ready }: { hint: HintControl; ready: boolean }) {
  const yes = useRef<HTMLButtonElement>(null);
  const asking = hint.state.kind === 'asking';
  useEffect(() => {
    if (asking) yes.current?.focus();
  }, [asking]);
  switch (hint.state.kind) {
    case 'idle':
      return null;
    case 'asking':
      return (
        <div
          className="hint-line"
          role="group"
          aria-labelledby="hint-question"
          data-testid="hint-confirm"
        >
          <p id="hint-question">{t.hint.confirm(HINT_PENALTY)}</p>
          <span className="hint-line-actions">
            <button
              type="button"
              className="btn btn-primary btn-small"
              ref={yes}
              disabled={!ready}
              onClick={() => void hint.take()}
            >
              {t.hint.yes}
            </button>
            <button type="button" className="btn btn-secondary btn-small" onClick={hint.cancel}>
              {t.hint.cancel}
            </button>
          </span>
        </div>
      );
    case 'looking':
      return (
        <p className="hint-line" role="status" data-testid="hint-line">
          {t.hint.looking}
        </p>
      );
    case 'shown':
      return (
        <p className="hint-line" role="status" data-testid="hint-line">
          {t.hint.found(hint.state.title)}
        </p>
      );
    case 'none':
    case 'failed':
      return (
        <p className="hint-line" role="status" data-testid="hint-line">
          {hint.state.kind === 'none' ? t.hint.none : t.hint.failed}
        </p>
      );
  }
}
