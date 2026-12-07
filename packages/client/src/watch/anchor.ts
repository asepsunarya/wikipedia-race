/** A reading position that means the same on every screen: a block of the article and how far through it. */
export type Anchor = { block: number; offset: number };

/** Where a block lies along the scroll axis, in whatever origin the caller measures from. */
export type Span = { top: number; height: number };

const WRAPPERS = 'section, .mw-parser-output';
const OFFSET_DECIMALS = 1000;

/**
 * The block elements of an article body in document order: headings, paragraphs, lists, tables
 * and figures. The wrappers Wikipedia puts around them are opened, not counted.
 */
export function articleBlocks(body: Element): Element[] {
  return [...body.children].flatMap((child) =>
    child.matches(WRAPPERS) ? articleBlocks(child) : [child],
  );
}

/** A block that takes room on this screen; one the layout hides has no place to read at. */
function laidOut(span: Span): boolean {
  return span.height > 0;
}

/** The index of the block that comes first on the screen, which the style sheet may reorder. */
function firstOnScreen(blocks: Span[]): number {
  let first = -1;
  blocks.forEach((span, index) => {
    if (laidOut(span) && (first === -1 || span.top < blocks[first]!.top)) first = index;
  });
  return first;
}

/**
 * The anchor of the reading line `line`: the top-most block that still shows below it, and the
 * part of that block already above it. Above the first block the anchor is that block's start;
 * past the last one it is the end of the block that ends last.
 */
export function anchorAt(blocks: Span[], line: number): Anchor {
  let top = -1;
  let last = -1;
  blocks.forEach((span, index) => {
    if (!laidOut(span)) return;
    const lastEnd = last === -1 ? -Infinity : blocks[last]!.top + blocks[last]!.height;
    if (span.top + span.height > lastEnd) last = index;
    if (span.top + span.height <= line) return;
    if (top === -1 || span.top < blocks[top]!.top) top = index;
  });
  if (top === -1) return last === -1 ? { block: 0, offset: 0 } : { block: last, offset: 1 };
  const span = blocks[top]!;
  const through = Math.min(Math.max((line - span.top) / span.height, 0), 1);
  return { block: top, offset: Math.round(through * OFFSET_DECIMALS) / OFFSET_DECIMALS };
}

/**
 * Where to scroll so that the anchor sits on the reading line, with `blocks` measured from the
 * top of the scrolled content. The very start of the article is the top of the page, so its
 * title shows too. Null when this screen has no such block to scroll to.
 */
export function scrollTopFor(blocks: Span[], anchor: Anchor): number | null {
  const span = blocks[anchor.block];
  if (span === undefined || !laidOut(span)) return null;
  if (anchor.offset === 0 && anchor.block === firstOnScreen(blocks)) return 0;
  return Math.max(span.top + anchor.offset * span.height, 0);
}

/** The blocks of `body` measured from `origin`, a y position in the viewport. */
export function measureBlocks(body: Element, origin: number): Span[] {
  return articleBlocks(body).map((block) => {
    const rect = block.getBoundingClientRect();
    return { top: rect.top - origin, height: rect.height };
  });
}
