import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '.claude/',
      'service/',
      'replica/',
      'tests/',
      'work/',
      'config/',
      '**/dist/',
      '.superpowers/',
      'node_modules/',
      'test-results/',
      'playwright-report/',
      'data/.cache/',
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
);
