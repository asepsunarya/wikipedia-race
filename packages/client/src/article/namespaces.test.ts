import { describe, expect, it } from 'vitest';
import { NON_ARTICLE_NAMESPACES } from '@wiki-sprint/shared';
import namespaces from './namespaces.json';

describe('namespace names', () => {
  it('are the same list for the browser and for the server', () => {
    expect([...NON_ARTICLE_NAMESPACES]).toEqual(namespaces);
  });
});
