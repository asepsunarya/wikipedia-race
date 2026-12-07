/** Eight soft tile colours, given out in seat order. */
const TONES = 8;

/**
 * A player's initial on a rounded tile. The initial is drawn by the style sheet, so it adds no
 * text to the row; the name beside it says who it is.
 */
export function Avatar({ name, tone }: { name: string; tone: number }) {
  const initial = (Array.from(name.trim())[0] ?? '').toLocaleUpperCase('id');
  return (
    <span className={`avatar avatar-${tone % TONES}`} data-initial={initial} aria-hidden="true" />
  );
}
