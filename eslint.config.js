import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'
import jsxUsesVars from './eslint-rules/jsx-uses-vars.js'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    plugins: {
      local: { rules: { 'jsx-uses-vars': jsxUsesVars } },
    },
    rules: {
      // Counts `<m.div>` as a use of `m` (framer-motion), which
      // no-unused-vars does not see on its own.
      'local/jsx-uses-vars': 'error',
      // ignoreRestSiblings: `const { chart, ...rest } = msg` drops `chart` on
      // purpose; that is not an unused variable.
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', ignoreRestSiblings: true }],
    },
  },
  {
    // caches.default is one store for staging and production. edgeCache keeps
    // them apart, so Worker code has to go through it.
    files: ['worker/**/*.js'],
    ignores: ['worker/edgeCache.js', 'worker/**/*.test.js'],
    rules: {
      'no-restricted-properties': ['error', {
        object: 'caches',
        property: 'default',
        message: 'Use edgeCache from worker/edgeCache.js.',
      }],
    },
  },
  {
    files: ['functions/**/*.js'],
    languageOptions: {
      globals: globals.node,
      sourceType: 'commonjs',
    },
  },
  {
    // Regression test is ESM (vitest). The functions override above would
    // otherwise parse it as CommonJS.
    files: ['functions/**/*.test.js'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
      },
    },
  },
])
