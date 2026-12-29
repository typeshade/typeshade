import type { SameMistake } from './same-mistake-type.js';

export const NAME_MISTAKES: readonly SameMistake[] = [
  {
    typescript: 2304,
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002', 'TS8033', 'TS8028']),
    reason:
      'An unknown name: a value, a function or a type, `Date` among them; the retired ' +
      '`perInvocation` wrapper has its own module-variable remedy. A utility type where ' +
      'options stand (`Readonly<O>`) is refused as not supported yet, and the library does ' +
      'not declare it.',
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
    typeshade: new Set(['TS8022', 'TS8004', 'TS8002', 'TS8099']),
    reason:
      "The same, where TypeScript has a spelling to suggest (`clmap`: Did you mean 'clamp'?), " +
      'which the compiler names as well.',
  },
  {
    typescript: 2448,
    typeshade: new Set(['TS8022', 'TS8004']),
    reason: 'A `let` or `const` read or called above its declaration.',
  },
  {
    typescript: 2454,
    typeshade: new Set(['TS8022', 'TS8004']),
    reason: 'The same read, which TypeScript also reports as used before it is assigned.',
  },
  {
    typescript: 2339,
    typeshade: new Set(['TS8022', 'TS8035', 'TS8099', 'TS8002']),
    reason:
      'A member the value does not have: a swizzle out of range, a field, a method or a static ' +
      'not declared, or a method of an array that the compiler refuses by name (`xs.reverse()`).',
  },
  {
    typescript: 2313,
    typeshade: new Set(['TS8002']),
    reason: 'A type parameter whose constraint leads back to it.',
  },
  {
    typescript: 2576,
    typeshade: new Set(['TS8022', 'TS8035']),
    reason:
      'The same, for a static member read or called on a value of the class, where the ' +
      'compiler says that the member is static.',
  },
  {
    typescript: 2612,
    typeshade: new Set(['TS8035']),
    reason:
      'A field that a derived class declares again with no value, where the compiler says what ' +
      'JavaScript then does to the value of the base class.',
  },
  {
    typescript: 2551,
    typeshade: new Set(['TS8022', 'TS8035']),
    reason:
      "The same, with a suggestion (`.xyzw` on a `vec3`: 'xyz'), where the compiler names the " +
      'member it is spelled like, or what is out of range.',
  },
  {
    typescript: 2694,
    typeshade: new Set(['TS8002']),
    reason: 'A dotted type that names no class of the namespace.',
  },
  {
    typescript: 2749,
    typeshade: new Set(['TS8002']),
    reason:
      "A value's name written as a type (`uniform<frame>` for `Frame`), where TypeScript offers " +
      '`typeof frame`, which is no TypeShade type, and the compiler the type it is spelled like.',
  },
];
