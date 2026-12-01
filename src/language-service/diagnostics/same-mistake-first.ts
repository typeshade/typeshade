import type { SameMistake } from './same-mistake-type.js';

export const SAME_MISTAKE_FIRST: readonly SameMistake[] = [
  {
    typescript: 2304,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002', 'TS8033']),
    reason:
      'An unknown name: a value, a function or a type, `Date` among them; the retired ' +
      '`perInvocation` wrapper has its own module-variable remedy.',
  },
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
    typescript: 2583,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002']),
    reason:
      'The same for a name of a later ECMAScript library (`Map`, `Promise`), which TypeScript ' +
      'offers to find there, and which a shader does not have either.',
  },
  {
    typescript: 2585,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8035']),
    reason:
      'A `Map` or a `Set` read as a value (`const m = Map`, `new Map()`): the library declares each as the type ' +
      "of a kernel function's parameter (change 0080), and TypeScript offers its constructor in a " +
      'later ECMAScript library, which a shader does not have.',
  },
  {
    typescript: 2584,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002']),
    reason: 'The same for a name of the DOM (`document`).',
  },
  {
    typescript: 2591,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002', 'TS8072']),
    reason:
      'The same for a name of Node (`process`, `require`, `Buffer`), and `require("./x")`, which ' +
      'the compiler refuses as an import (Rule 3.9).',
  },
  {
    typescript: 2580,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002', 'TS8072']),
    reason: 'The same for a name of Node, where TypeScript offers its types to install.',
  },
  {
    typescript: 2867,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002']),
    reason: 'An unknown Bun name, where TypeScript offers host types a shader cannot use.',
  },
  {
    typescript: 2868,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002']),
    reason: 'The same Bun name when TypeScript also suggests changing tsconfig types.',
  },
  {
    typescript: 2552,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002']),
    reason:
      "The same, where TypeScript has a spelling to suggest (`clmap`: Did you mean 'clamp'?), " +
      'which the compiler names as well.',
  },
  {
    typescript: 2448,
    typeshade: new Set(['TS8022']),
    reason: 'A `let` or `const` read above its declaration.',
  },
  {
    typescript: 2454,
    typeshade: new Set(['TS8022']),
    reason: 'The same read, which TypeScript also reports as used before it is assigned.',
  },
  {
    typescript: 2339,
    typeshade: new Set(['TS8022', 'TS8035']),
    reason:
      'A member the value does not have: a swizzle out of range, a field, a method or a static ' +
      'not declared.',
  },
  {
    typescript: 2551,
    typeshade: new Set(['TS8022', 'TS8035']),
    reason:
      "The same, with a suggestion (`.xyzw` on a `vec3`: 'xyz'), where the compiler names the " +
      'member it is spelled like, or what is out of range.',
  },
  {
    typescript: 1245,
    typeshade: new Set(['TS8035']),
    reason: 'An `abstract` method written with a body.',
  },
  {
    typescript: 1318,
    typeshade: new Set(['TS8035']),
    reason: 'An `abstract` accessor written with a body.',
  },
  {
    typescript: 1267,
    typeshade: new Set(['TS8035']),
    reason: 'An `abstract` field written with an initializer, a function or a value.',
  },
  {
    typescript: 1244,
    typeshade: new Set(['TS8035']),
    reason: 'An `abstract` method or accessor in a class that is not abstract, or in a mixin.',
  },
  {
    typescript: 1253,
    typeshade: new Set(['TS8035']),
    reason: 'The same for an `abstract` field, which the compiler refuses when it has a body.',
  },
  {
    typescript: 2676,
    typeshade: new Set(['TS8035']),
    reason: 'A getter and a setter of which one is `abstract`, and has a body.',
  },
  {
    typescript: 2512,
    typeshade: new Set(['TS8035']),
    reason: 'An `abstract` overload signature of a method whose body is not.',
  },
  {
    typescript: 2393,
    typeshade: new Set(['TS8035']),
    reason: 'A method with two bodies, which TypeScript reports on each and the compiler once.',
  },
  {
    typescript: 2392,
    typeshade: new Set(['TS8035']),
    reason: 'The same for a constructor.',
  },
  {
    typescript: 2300,
    typeshade: new Set(['TS8035']),
    reason: 'The same for two getters, or a field and a member of one name.',
  },
  {
    typescript: 2515,
    typeshade: new Set(['TS8035']),
    reason:
      'A class that is not abstract and leaves an abstract member unimplemented, where the ' +
      'compiler says so of the class, or of a member of a base that is abstract and has a body.',
  },
  {
    typescript: 2654,
    typeshade: new Set(['TS8035']),
    reason: 'The same for several members.',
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
    typescript: 1015,
    typeshade: new Set(['TS8020']),
    reason: 'A parameter written `x?: T = d`, optional and with a default (change 0093).',
  },
  {
    typescript: 1016,
    typeshade: new Set(['TS8020']),
    reason: 'A required parameter after an optional one (change 0093).',
  },
  {
    typescript: 2353,
    typeshade: new Set(['TS8010']),
    reason: 'An object literal that names a field its struct does not have.',
  },
];
