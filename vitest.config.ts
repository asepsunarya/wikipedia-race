import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const sharedEntry = fileURLToPath(new URL('./packages/shared/src/index.ts', import.meta.url));
const testkitEntry = fileURLToPath(
  new URL('./packages/shared/src/engine/testkit.ts', import.meta.url),
);

const resolve = {
  alias: [
    { find: '@wiki-sprint/shared/testkit', replacement: testkitEntry },
    { find: /^@wiki-sprint\/shared$/, replacement: sharedEntry },
  ],
};

export default defineConfig({
  resolve,
  test: {
    projects: [
      {
        resolve,
        test: {
          name: 'node',
          include: ['packages/{shared,server}/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
        },
      },
      {
        resolve,
        test: {
          name: 'client',
          environment: 'jsdom',
          setupFiles: ['packages/client/src/test-setup.ts'],
          include: ['packages/client/**/*.test.{ts,tsx}'],
        },
      },
    ],
  },
});
