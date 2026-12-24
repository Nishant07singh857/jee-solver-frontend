// ESLint flat config (Next 16: `next lint` hata diya gaya hai,
// isliye seedha ESLint CLI chalta hai — package.json "lint" script).
import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';

export default defineConfig([
  ...nextVitals,
  {
    rules: {
      'no-unused-vars': ['error', {
        args: 'after-used',
        ignoreRestSiblings: true,
        varsIgnorePattern: '^_',
        argsIgnorePattern: '^_',
        caughtErrors: 'none',
      }],
    },
  },
  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    // next-pwa generated output (P3): after a local production
    // build these exist in public/ and `npm run lint` would lint
    // minified generated code. CI lints before building, so this
    // only bit local runs — but local/CI must agree.
    'public/sw.js',
    'public/workbox-*.js',
    'coverage/**',
  ]),
]);
