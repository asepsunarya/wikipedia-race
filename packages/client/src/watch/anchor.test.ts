import { describe, expect, it } from 'vitest';
import { anchorAt, articleBlocks, scrollTopFor } from './anchor';
import type { Span } from './anchor';

/** Three blocks of 100, 200 and 100, one after the other from 0. */
const BLOCKS: Span[] = [
  { top: 0, height: 100 },
  { top: 100, height: 200 },
  { top: 300, height: 100 },
];

describe('anchorAt', () => {
  it('names the top-most block still showing and how far through it the line is', () => {
    expect(anchorAt(BLOCKS, 0)).toEqual({ block: 0, offset: 0 });
    expect(anchorAt(BLOCKS, 25)).toEqual({ block: 0, offset: 0.25 });
    expect(anchorAt(BLOCKS, 100)).toEqual({ block: 1, offset: 0 });
    expect(anchorAt(BLOCKS, 250)).toEqual({ block: 1, offset: 0.75 });
  });

  it('is the start of the first block above the article and the end of the last below it', () => {
    expect(anchorAt(BLOCKS, -80)).toEqual({ block: 0, offset: 0 });
    expect(anchorAt(BLOCKS, 900)).toEqual({ block: 2, offset: 1 });
    expect(anchorAt([], 10)).toEqual({ block: 0, offset: 0 });
  });

  it('lands in the gap between two blocks on the start of the next one', () => {
    const spaced = [BLOCKS[0]!, { top: 120, height: 80 }];
    expect(anchorAt(spaced, 110)).toEqual({ block: 1, offset: 0 });
  });

  it('skips blocks the layout hides and follows the order on screen, not in the document', () => {
    const reordered: Span[] = [
      { top: 200, height: 100 },
      { top: 0, height: 0 },
      { top: 0, height: 200 },
    ];
    expect(anchorAt(reordered, 50)).toEqual({ block: 2, offset: 0.25 });
    expect(anchorAt(reordered, 250)).toEqual({ block: 0, offset: 0.5 });
  });

  it('keeps the offset to three decimals, so a still reader repeats the same anchor', () => {
    expect(anchorAt([{ top: 0, height: 300 }], 100)).toEqual({ block: 0, offset: 0.333 });
  });
});

describe('scrollTopFor', () => {
  it('scrolls the same part of the same block to the line on a differently laid out screen', () => {
    const narrow: Span[] = [
      { top: 40, height: 300 },
      { top: 340, height: 800 },
      { top: 1140, height: 200 },
    ];
    expect(scrollTopFor(narrow, anchorAt(BLOCKS, 250))).toBe(940);
    expect(scrollTopFor(narrow, { block: 0, offset: 0.5 })).toBe(190);
  });

  it('goes to the very top for the start of the article, so its title shows', () => {
    expect(scrollTopFor([{ top: 90, height: 100 }], { block: 0, offset: 0 })).toBe(0);
    const reordered: Span[] = [
      { top: 300, height: 100 },
      { top: 90, height: 200 },
    ];
    expect(scrollTopFor(reordered, { block: 1, offset: 0 })).toBe(0);
    expect(scrollTopFor(reordered, { block: 0, offset: 0 })).toBe(300);
  });

  it('answers null for a block this screen does not have or does not show', () => {
    expect(scrollTopFor(BLOCKS, { block: 3, offset: 0 })).toBeNull();
    expect(scrollTopFor([{ top: 0, height: 0 }], { block: 0, offset: 0.5 })).toBeNull();
  });
});

describe('articleBlocks', () => {
  it('lists the blocks in document order and opens the wrappers around them', () => {
    const body = document.createElement('div');
    body.innerHTML =
      '<div class="mw-parser-output"><p id="a"></p><section><h2 id="b"></h2>' +
      '<div class="wiki-scroll" id="c"><table><tbody><tr><td><p></p></td></tr></tbody></table></div>' +
      '<section><ul id="d"><li></li></ul></section></section></div>';
    expect(articleBlocks(body).map((el) => el.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});
