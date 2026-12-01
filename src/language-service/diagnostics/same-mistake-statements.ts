import type { SameMistake } from './same-mistake-type.js';

export const STATEMENT_MISTAKES: readonly SameMistake[] = [
  {
    typescript: 1155,
    typeshade: new Set(['TS8033']),
    reason: 'A workgroup variable declared const without an initializer must instead use let.',
  },
  {
    typescript: 2314,
    typeshade: new Set(['TS8033']),
    reason: 'A bare workgroup type is missing the type argument the compiler names.',
  },
  {
    typescript: 1108,
    typeshade: new Set(['TS8014']),
    reason: 'A `return` at the top level of the file.',
  },
  {
    typescript: 1113,
    typeshade: new Set(['TS8017']),
    reason: 'A second default clause in one switch, reported at that clause.',
  },
  {
    typescript: 1105,
    typeshade: new Set(['TS8014', 'TS8009']),
    reason: 'A `break` at the top level or outside a loop or switch.',
  },
  {
    typescript: 1104,
    typeshade: new Set(['TS8014', 'TS8009']),
    reason: 'A `continue` at the top level or outside a loop.',
  },
  {
    typescript: 1107,
    typeshade: new Set(['TS8009']),
    reason: 'A `break` or `continue` with no target inside its function.',
  },
  {
    typescript: 1101,
    typeshade: new Set(['TS8014']),
    reason: 'A `with` statement at the top level.',
  },
  {
    typescript: 2410,
    typeshade: new Set(['TS8014']),
    reason: 'The same `with` statement, which TypeScript reports twice.',
  },
  {
    typescript: 1202,
    typeshade: new Set(['TS8014', 'TS8072']),
    reason:
      'An `import x = require("./m")` at the top level, which the compiler refuses as an import ' +
      'it does not follow (Rule 3.9).',
  },
  {
    typescript: 1315,
    typeshade: new Set(['TS8014']),
    reason: 'An `export as namespace` at the top level.',
  },
  {
    typescript: 2588,
    typeshade: new Set(['TS8005']),
    reason: 'A write to a `const` local or a read-only resource.',
  },
  {
    typescript: 2540,
    typeshade: new Set(['TS8005']),
    reason: 'A write to a `readonly` field outside its constructor.',
  },
  {
    typescript: 1215,
    typeshade: new Set(['TS8068', 'TS8022']),
    reason:
      'A declaration that binds `eval` or `arguments`, which strict mode forbids, and a write of ' +
      'such a name nothing declares (`eval = 1.`).',
  },
  {
    typescript: 1210,
    typeshade: new Set(['TS8068', 'TS8022']),
    reason: 'The same in a class, which TypeScript says is strict code of its own.',
  },
  {
    typescript: 1100,
    typeshade: new Set(['TS8068', 'TS8022']),
    reason: 'The same in a file TypeScript does not take for a module.',
  },
];
