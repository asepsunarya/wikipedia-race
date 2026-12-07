import { CheckIcon } from '../../components/icons';
import { ThemeTile } from '../../components/ThemeIcon';
import type { ThemeLook } from '../../components/ThemeIcon';

type ThemeCardProps = {
  look: ThemeLook;
  name: string;
  description: string;
  /** What the theme holds, in a line at the foot of the card; empty for none. */
  meta: string;
  selected: boolean;
  onChoose: () => void;
};

/** A theme as a card to press: its tile, name and description. The chosen one wears a tick. */
export function ThemeCard({ look, name, description, meta, selected, onChoose }: ThemeCardProps) {
  return (
    <button
      type="button"
      className="theme-card"
      aria-pressed={selected}
      data-testid="theme-card"
      onClick={onChoose}
    >
      <span className="theme-card-top">
        <ThemeTile look={look} />
        {selected && (
          <span className="theme-card-check" data-testid="theme-card-check">
            <CheckIcon />
          </span>
        )}
      </span>
      <span className="theme-card-name">{name}</span>
      {description !== '' && <span className="theme-card-text">{description}</span>}
      {meta !== '' && <span className="theme-card-meta">{meta}</span>}
    </button>
  );
}
