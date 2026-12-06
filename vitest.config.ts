import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const sharedEntry = fileURLToPath(new URL('./packages/shared/src/index.ts', import.meta.url));
const testkitEntry = fileURLToPath(
  new URL('./packages/shared/src/engine/testkit.ts', import.meta.url),
);

export default defineConfig({
  resolve: {
    alias: [
      { find: '@wiki-sprint/shared/testkit', replacement: testkitEntry },
      { find: /^@wiki-sprint\/shared$/, replacement: sharedEntry },
    ],
  },
  test: {
    include: ['packages/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
  },
});
