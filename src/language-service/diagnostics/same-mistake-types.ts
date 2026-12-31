import type { SameMistake } from './same-mistake-type.js';

export const TYPE_MISTAKES: readonly SameMistake[] = [
  {
    typescript: 2717,
    typeshade: new Set(['TS8023']),
    reason:
      'A field that two declarations of one struct type apart, on the field, where the compiler ' +
      'refuses the second declaration.',
  },
  {
    typescript: 2567,
    typeshade: new Set(['TS8014']),
    reason: 'A "declare enum" of a library type name in a file with no import or export.',
  },
  {
    typescript: 2353,
    typeshade: new Set(['TS8010', 'TS8028']),
    reason:
      'An object literal that names a field its struct does not have, or an option that ' +
      '"uniform" or "storage" does not take.',
  },
  {
    typescript: 2561,
    typeshade: new Set(['TS8010', 'TS8028']),
    reason: 'The same, with a suggestion.',
  },
  {
    typescript: 1117,
    typeshade: new Set(['TS8028']),
    reason: 'An option that "uniform" or "storage" is given twice.',
  },
  {
    typescript: 2322,
    typeshade: new Set(['TS8003']),
    reason: 'A value of the wrong type, assigned or declared.',
  },
  {
    typescript: 2366,
    typeshade: new Set(['TS8021']),
    reason:
      'A function whose result is not void reaches the end of its body, where the front end ' +
      'refuses it at the result type before the backend runs (Rule 12.6).',
  },
  {
    typescript: 2355,
    typeshade: new Set(['TS8021']),
    reason: 'The same, for a body that holds no statement that returns (Rule 12.6).',
  },
  {
    typescript: 18047,
    typeshade: new Set(['TS8003']),
    reason: 'A nullable value read before its absence has been excluded (Rule 7.10, change 0098).',
  },
  {
    typescript: 18049,
    typeshade: new Set(['TS8003']),
    reason: 'A nullable value read before its absence has been excluded (Rule 7.10, change 0098).',
  },
  {
    typescript: 2531,
    typeshade: new Set(['TS8003']),
    reason: 'A nullable value read before its absence has been excluded (Rule 7.10, change 0098).',
  },
  {
    typescript: 2533,
    typeshade: new Set(['TS8003']),
    reason: 'A nullable value read before its absence has been excluded (Rule 7.10, change 0098).',
  },
  {
    typescript: 2721,
    typeshade: new Set(['TS8003']),
    reason:
      'A call of a function value that may be null (Rule 7.10, Rule 8.17): the compiler ' +
      'follows the same narrowing and names the test to write.',
  },
  {
    typescript: 2722,
    typeshade: new Set(['TS8003']),
    reason:
      'A call of a function value that may be undefined (Rule 7.10, Rule 8.17): the compiler ' +
      'follows the same narrowing and names the test to write.',
  },
  {
    typescript: 2723,
    typeshade: new Set(['TS8003']),
    reason:
      'A call of a function value that may be null or undefined (Rule 7.10, Rule 8.17): the compiler ' +
      'follows the same narrowing and names the test to write.',
  },
  {
    typescript: 18048,
    typeshade: new Set(['TS8003']),
    reason:
      "An optional value read where its `T` is needed (`'v' is possibly 'undefined'`): the " +
      'compiler follows the same narrowing and names the test to write (Rule 7.10, change 0088).',
  },
  {
    typescript: 2538,
    typeshade: new Set(['TS8003']),
    reason:
      "An optional used as an index (`Type 'undefined' cannot be used as an index type`), which " +
      'the compiler reports as the same un-narrowed read (Rule 7.10, change 0088).',
  },
  {
    typescript: 2532,
    typeshade: new Set(['TS8003']),
    reason:
      "The same read through a member or an index (`Object is possibly 'undefined'`), which " +
      'the compiler reports on the object (Rule 7.10, change 0088).',
  },
  {
    typescript: 2365,
    typeshade: new Set(['TS8003']),
    reason:
      'Operands that do not combine: a comparison of two vectors of different sizes, or of a ' +
      'vector and a scalar, which TypeScript reports as an operator it cannot apply.',
  },
  {
    typescript: 2367,
    typeshade: new Set(['TS8003']),
    reason:
      'The same at `===` and `!==`, which TypeScript reports as a comparison of two types that ' +
      'have no overlap.',
  },
  {
    typescript: 7053,
    typeshade: new Set(['TS8003']),
    reason:
      'A `Record` indexed by a value that is none of its keys, a number or another key type ' +
      '(change 0081), which TypeScript reports as an index it cannot type.',
  },
  {
    typescript: 2678,
    typeshade: new Set(['TS8003', 'TS8017']),
    reason:
      'A `case` label that is no value of the switch: a number over a key type, a string that ' +
      'is none of its members, or a member over a number (change 0081).',
  },
  {
    typescript: 2456,
    typeshade: new Set(['TS8002']),
    reason:
      'A type alias that is defined in terms of itself, on the name of each alias of the circle.',
  },
  {
    typescript: 2315,
    typeshade: new Set(['TS8002']),
    reason: 'The same, where such an alias takes a type argument.',
  },
  {
    typescript: 2344,
    typeshade: new Set(['TS8003']),
    reason: 'A written type argument that does not fit the constraint of its type parameter.',
  },
  {
    typescript: 2344,
    typeshade: new Set(['TS8028']),
    reason:
      'A type at an options place that is no object type, or is an object type of options ' +
      'that no reader takes, where the compiler gives the one refusal at the same span (change 0171).',
  },
  {
    typescript: 2559,
    typeshade: new Set(['TS8010', 'TS8020', 'TS8028']),
    reason:
      'An option object that the attribute type does not take, where the compiler names the ' +
      'option: the invariant option belongs on builtin<"position">.',
  },
];
