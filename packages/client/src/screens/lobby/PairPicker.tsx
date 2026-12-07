import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { ArticlePair } from '@wiki-sprint/shared';
import { fetchArticle, searchTitles } from '../../article/api';
import { validatePair } from '../../state/settings-draft';
import type { PairRejection } from '../../state/settings-draft';
import { useSession } from '../../state/store';
import { t } from '../../text/id';

const SEARCH_DEBOUNCE_MS = 300;

const REJECTIONS: Record<PairRejection, string> = {
  same: t.settings.pairSame,
  'start-missing': t.settings.pairMissing,
  'target-missing': t.settings.pairMissing,
  unreachable: t.settings.pairUnreachable,
};

type TitleBoxProps = {
  label: string;
  value: string;
  invalid: boolean;
  describedBy: string | undefined;
  disabled: boolean;
  /** What to say when the search itself failed; the pair picker's own words when left out. */
  searchFailedText?: string;
  onChange: (value: string) => void;
};

/** A text box that suggests article titles as you type, usable with arrow keys, Enter and Escape. */
export function TitleBox({
  label,
  value,
  invalid,
  describedBy,
  disabled,
  searchFailedText = t.settings.searchFailed,
  onChange,
}: TitleBoxProps) {
  const id = useId();
  const listId = `${id}-list`;
  const [options, setOptions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [searched, setSearched] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);
  const searching = useRef(false);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      latest.current++;
    },
    [],
  );

  function cancelSearch(): void {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    latest.current++;
    searching.current = false;
  }

  async function search(query: string, ticket: number): Promise<void> {
    let found: string[];
    try {
      found = await searchTitles(query, { apiContact: useSession.getState().apiContact });
    } catch {
      if (ticket !== latest.current) return;
      searching.current = false;
      setFailed(true);
      setOptions([]);
      setSearched(true);
      setOpen(true);
      return;
    }
    if (ticket !== latest.current) return;
    searching.current = false;
    setFailed(false);
    setOptions(found);
    setActive(-1);
    setSearched(true);
    setOpen(true);
  }

  function type(text: string): void {
    onChange(text);
    cancelSearch();
    setActive(-1);
    if (text.trim() === '') {
      setOptions([]);
      setSearched(false);
      setFailed(false);
      setOpen(false);
      return;
    }
    const ticket = latest.current;
    searching.current = true;
    timer.current = setTimeout(() => void search(text, ticket), SEARCH_DEBOUNCE_MS);
  }

  function pick(title: string): void {
    cancelSearch();
    onChange(title);
    setOptions([]);
    setSearched(false);
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (options.length === 0) return;
      event.preventDefault();
      setOpen(true);
      const down = event.key === 'ArrowDown';
      setActive((current) =>
        current === -1
          ? down
            ? 0
            : options.length - 1
          : (current + (down ? 1 : -1) + options.length) % options.length,
      );
      return;
    }
    if (event.key === 'Enter' && open && active >= 0) {
      event.preventDefault();
      pick(options[active]!);
      return;
    }
    if (event.key === 'Escape' && (open || searching.current)) {
      event.preventDefault();
      event.stopPropagation();
      cancelSearch();
      setOpen(false);
      setActive(-1);
    }
  }

  const showList = open && options.length > 0;
  const showEmpty = open && searched && options.length === 0;
  return (
    <div className="relative">
      <label htmlFor={id} className="label block">
        {label}
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        className="field mt-1"
        autoComplete="off"
        spellCheck={false}
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        disabled={disabled}
        onChange={(event) => type(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          cancelSearch();
          setOpen(false);
        }}
      />
      <ul id={listId} role="listbox" className="options" hidden={!showList}>
        {options.map((title, index) => (
          <li
            key={title}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            className="option"
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => pick(title)}
          >
            {title}
          </li>
        ))}
      </ul>
      {showEmpty && (
        <p className="hint mt-1" role="status">
          {failed ? searchFailedText : t.settings.noResults}
        </p>
      )}
    </div>
  );
}

type PairPickerProps = {
  initial: ArticlePair | null;
  /** The picker is on the room's shared screen, where everyone sees what is typed. */
  shared: boolean;
  onUse: (pair: ArticlePair) => void;
  onCancel: () => void;
};

export function PairPicker({ initial, shared, onUse, onCancel }: PairPickerProps) {
  const [start, setStart] = useState(initial?.start ?? '');
  const [target, setTarget] = useState(initial?.target ?? '');
  const [checking, setChecking] = useState(false);
  const [rejection, setRejection] = useState<PairRejection | null>(null);
  const messageId = useId();
  const alive = useRef(true);

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  async function use(): Promise<void> {
    setChecking(true);
    setRejection(null);
    const apiContact = useSession.getState().apiContact;
    const result = await validatePair(start, target, (title) =>
      fetchArticle(title, { apiContact }),
    );
    if (!alive.current) return;
    setChecking(false);
    if (result.ok) onUse(result.pair);
    else setRejection(result.reason);
  }

  const edit = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setRejection(null);
  };
  const describedBy = rejection === null ? undefined : messageId;
  return (
    <div
      className="pair-picker"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
      {shared && (
        <p className="notice" data-testid="pair-shared-hint">
          {t.settings.sharedScreenHint}
        </p>
      )}
      <p className="hint">{t.settings.searchHint}</p>
      <TitleBox
        label={t.settings.startArticle}
        value={start}
        invalid={rejection === 'start-missing' || rejection === 'same'}
        describedBy={describedBy}
        disabled={checking}
        onChange={edit(setStart)}
      />
      <TitleBox
        label={t.settings.targetArticle}
        value={target}
        invalid={rejection === 'target-missing' || rejection === 'same'}
        describedBy={describedBy}
        disabled={checking}
        onChange={edit(setTarget)}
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
          disabled={checking || start.trim() === '' || target.trim() === ''}
          onClick={() => void use()}
        >
          {checking ? t.settings.checking : t.settings.usePair}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          {t.settings.cancelPair}
        </button>
      </div>
    </div>
  );
}
