import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ArticleView } from './ArticleView';

const mounted: (() => void)[] = [];

function render(html: string): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const article = { title: 'Alfa', displayTitle: 'Alfa', html };
  act(() => root.render(<ArticleView article={article} disabled={false} />));
  mounted.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

describe('ArticleView', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    window.scrollTo = () => undefined;
  });

  afterEach(() => {
    for (const unmount of mounted.splice(0)) unmount();
  });

  it('leaves no empty frame where an image failed to load', () => {
    const page = render(
      '<div class="mw-parser-output"><figure><img src="https://upload.wikimedia.org/a.png" width="200" height="100"><figcaption>Peta</figcaption></figure><p>Teks.</p></div>',
    );
    const image = page.querySelector('img');
    expect(image).not.toBeNull();
    act(() => {
      image!.dispatchEvent(new Event('error'));
    });
    expect(page.querySelector('figure')?.hidden).toBe(true);
    expect(page.textContent).toContain('Teks.');
  });
});
