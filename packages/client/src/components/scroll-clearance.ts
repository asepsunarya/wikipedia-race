import { useEffect } from 'react';
import type { RefObject } from 'react';

type Edge = 'top' | 'bottom';

const PADDING = { top: 'scrollPaddingTop', bottom: 'scrollPaddingBottom' } as const;

/** Whether the element stays put at that edge of the viewport while the page scrolls. */
function pinnedAt(el: HTMLElement, edge: Edge): boolean {
  const style = getComputedStyle(el);
  const pinned = style.position === 'sticky' || style.position === 'fixed';
  return pinned && style[edge] === '0px';
}

/**
 * While `ref` stays at the `edge` of the viewport (sticky or fixed), pads the page's scroll area
 * there by its height, so a control that gets keyboard focus scrolls into view clear of it
 * instead of under it. The height is measured, because the element can grow or open.
 */
export function useScrollClearance(ref: RefObject<HTMLElement | null>, edge: Edge = 'top'): void {
  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const root = document.documentElement;
    const property = PADDING[edge];
    const update = (): void => {
      root.style[property] = pinnedAt(el, edge) ? `${el.offsetHeight}px` : '';
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      root.style[property] = '';
    };
  }, [ref, edge]);
}
