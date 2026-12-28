import type { SameMistake } from './same-mistake-type.js';

export const STATEMENT_MISTAKES: readonly SameMistake[] = [
  {
    typescript: 2391,
    typeshade: new Set(['TS8020']),
    reason:
      'A function with no body, of one signature or several, which the compiler reports once, ' +
      'on its last signature.',
  },
  {
    typescript: 1155,
    typeshade: new Set(['TS8033']),
    reason: 'A workgroup variable declared const without an initializer must instead use let.',
  },
  {
    typescript: 2314,
    typeshade: new Set(['TS8033', 'TS8002']),
    reason: 'A workgroup or an extern type with the wrong number of type arguments.',
  },
  {
    typescript: 1039,
    typeshade: new Set(['TS8099']),
    reason: 'An initializer on a global the host supplies.',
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
    typeshade: new Set(['TS8014', 'TS8099']),
    reason: 'A `with` statement at the top level, or in a function, which the compiler refuses.',
  },
  {
    typescript: 2410,
    typeshade: new Set(['TS8014', 'TS8099']),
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
    typeshade: new Set(['TS8005', 'TS8008']),
    reason:
      'A write to a `const` local or a read-only resource, and a `for-of` that names a `const` ' +
      'as its element, which the compiler refuses as a loop that declares no element.',
  },
  {
    typescript: 2356,
    typeshade: new Set(['TS8018']),
    reason:
      '`++` or `--` on a vector or a matrix, which TypeScript reports as an arithmetic operand ' +
      'that is no number, and the compiler as an operator it cannot apply to that type.',
  },
  {
    typescript: 2695,
    typeshade: new Set(['TS8099']),
    reason: 'The left side of a comma expression, which the compiler refuses as an operator.',
  },
  {
    typescript: 2790,
    typeshade: new Set(['TS8099']),
    reason: 'The operand of `delete`, which the compiler refuses as an unsupported expression.',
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
