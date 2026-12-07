import { useEffect, useId, useRef, useState } from 'react';
import type { ArticlePair } from '@wiki-sprint/shared';
import { fetchArticle } from '../../article/api';
import namespaces from '../../article/namespaces.json';
import { validateBan } from '../../state/settings-draft';
import type { BanRejection } from '../../state/settings-draft';
import { useSession } from '../../state/store';
import { t } from '../../text/id';
import { TitleBox } from './PairPicker';

const REJECTIONS: Record<BanRejection, string> = {
  full: t.settings.bannedFull,
  duplicate: t.settings.bannedDuplicate,
  endpoint: t.settings.bannedEndpoint,
  missing: t.settings.pairMissing,
  'not-article': t.settings.bannedNotArticle,
  unreachable: t.settings.pairUnreachable,
};

type BanAdderProps = {
  banned: readonly string[];
  /** The pair the host picked for the round, whose start and target cannot be forbidden. */
  pair: ArticlePair | null;
  onAdd: (title: string) => void;
  onCancel: () => void;
};

/**
 * Forbids one more article in a round: the same title search as the pair picker, and the
 * article is looked up before it is taken, so the title kept is the one a move onto it carries.
 */
export function BanAdder({ banned, pair, onAdd, onCancel }: BanAdderProps) {
  const [typed, setTyped] = useState('');
  const [checking, setChecking] = useState(false);
  const [rejection, setRejection] = useState<BanRejection | null>(null);
  const messageId = useId();
  const alive = useRef(true);

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  async function add(): Promise<void> {
    setChecking(true);
    setRejection(null);
    const apiContact = useSession.getState().apiContact;
    const result = await validateBan(typed, { banned, pair }, namespaces, (title) =>
      fetchArticle(title, { apiContact }),
    );
    if (!alive.current) return;
    setChecking(false);
    if (result.ok) onAdd(result.title);
    else setRejection(result.reason);
  }

  return (
    <div
      className="pair-picker mt-3"
      data-testid="ban-adder"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
      <p className="hint">{t.settings.searchHint}</p>
      <TitleBox
        label={t.settings.bannedTitle}
        value={typed}
        invalid={rejection !== null}
        describedBy={rejection === null ? undefined : messageId}
        disabled={checking}
        searchFailedText={t.settings.bannedSearchFailed}
        onChange={(value) => {
          setTyped(value);
          setRejection(null);
        }}
      />
      {rejection !== null && (
        <p id={messageId} role="alert" className="notice">
          {REJECTIONS[rejection]}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="btn btn-primary"
          disabled={checking || typed.trim() === ''}
          onClick={() => void add()}
        >
          {checking ? t.settings.checking : t.settings.bannedUse}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          {t.settings.cancelPair}
        </button>
      </div>
    </div>
  );
}
