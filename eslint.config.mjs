// Flat config: `typescript-eslint`'s recommended set, as in vscode-typeshade, with the one
// convention this repository already follows: a binding whose name starts with `_` is unused
// on purpose (an `Exact<…>` type assertion, a parameter a callback signature requires).
//
// Formatting is `bun fmt`'s (`bun run format:check`), and the `;` in shader source is
// `bun run format:semicolons`; neither is a lint rule. `*.shade.ts` is shader source, not a
// TypeScript module (`vec4` is a shader type there, not an import), so it is not linted.
//
// The layer order of `src/` (scripts/code-shape/layer-order.json) is a lint rule too:
// `layerLintConfigs` makes one `no-restricted-imports` object for each layer and each depth. It
// is syntactic only, like the rest of this config, and `*.test.ts` files are outside it.
//
// Unused `eslint-disable` directives are not reported: the ones for
// `@typescript-eslint/no-deprecated` name a rule that needs type-aware linting, which this
// config does not run, and they stay for when it does.
import tseslint from 'typescript-eslint';
import { layerLintConfigs } from './scripts/code-shape/layer-lint.mjs';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'coverage/**',
      '.codebase-memory/**',
      'examples/**/*.shade.ts',
      'journeys/**/*.shade.ts',
      // The common modules' shader source: a stage attribute on a function is the language's own
      // attribute (change 0130), which ESLint's TypeScript parser refuses.
      'src/algorithms/**/*.shade.ts',
      'src/random/**/*.shade.ts',
      // Host views, generated and git-ignored (surface §64).
      '**/*.shade.typeshade.ts',
      // The host faces of the common modules, baked by scripts/bake-common-modules.ts (change
      // 0072): the generated module and its declarations, as a host view is.
      'src/algorithms/face.ts',
      'src/algorithms/face.gl.ts',
      'src/algorithms/view.ts',
      'src/random/face.ts',
      'src/random/face.gl.ts',
      'src/random/view.ts',
      // The JavaScript form of the libm, baked by scripts/bake-libm.ts (change 0042): generated
      // code, as a host face is.
      'src/core/libm/*.generated.ts',
    ],
  },
  ...tseslint.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
        },
      ],
    },
  },
  ...layerLintConfigs(),
);
