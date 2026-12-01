import type { SameMistake } from './same-mistake-type.js';

export const IMPORT_MISTAKES: readonly SameMistake[] = [
  {
    typescript: 2307,
    typeshade: new Set(['TS8072']),
    reason:
      'An import of a file that is not there, or that the host does not serve as a shader ' +
      'module (Rule 3.9): both on the module specifier.',
  },
  {
    typescript: 2305,
    typeshade: new Set(['TS8072']),
    reason: 'An import of a name the module does not export, on the name.',
  },
  {
    typescript: 2724,
    typeshade: new Set(['TS8072']),
    reason: 'The same, where TypeScript has a spelling to suggest, which the compiler names too.',
  },
  {
    typescript: 2614,
    typeshade: new Set(['TS8072']),
    reason: 'The same, where TypeScript suggests a default import, which no shader module has.',
  },
  {
    typescript: 2459,
    typeshade: new Set(['TS8072']),
    reason: 'An import of a name the module declares and does not export.',
  },
  {
    typescript: 1192,
    typeshade: new Set(['TS8072']),
    reason: 'A default import, which no shader module has, on the name it binds.',
  },
  {
    typescript: 2613,
    typeshade: new Set(['TS8072']),
    reason: 'The same, where TypeScript suggests the named import the module does have.',
  },
  {
    typescript: 2711,
    typeshade: new Set(['TS8072']),
    reason:
      'An `import(...)` call, which TypeScript reports as a call that needs a `Promise` and the ' +
      'compiler refuses as an import on its specifier (Rule 3.9).',
  },
];
