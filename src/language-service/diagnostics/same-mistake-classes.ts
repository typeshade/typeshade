import type { SameMistake } from './same-mistake-type.js';

export const CLASS_MISTAKES: readonly SameMistake[] = [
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
    typescript: 2511,
    typeshade: new Set(['TS8035']),
    reason: 'A `new` on an `abstract` class.',
  },
  {
    typescript: 2684,
    typeshade: new Set(['TS8035']),
    reason:
      'A static that builds its value with `new this()` (change 0020), called through an ' +
      '`abstract` class, whose constructor type is not the one its `this` parameter takes.',
  },
];
