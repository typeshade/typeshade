import type { SameMistake } from './same-mistake-type.js';

export const SAME_MISTAKE_SECOND: readonly SameMistake[] = [
  {
    typescript: 2561,
    typeshade: new Set(['TS8010']),
    reason: 'The same, with a suggestion.',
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
  {
    typescript: 2349,
    typeshade: new Set(['TS8004']),
    reason: 'A call of a name that is not a function (`discard()`).',
  },
  {
    typescript: 7009,
    typeshade: new Set(['TS8035', 'TS8022']),
    reason:
      'A `new` on a function or a WGSL constructor, which is called without it, or on a name a ' +
      'file compiled on its own imports and cannot see.',
  },
  {
    typescript: 2351,
    typeshade: new Set(['TS8035']),
    reason:
      'A `new` on a value, an enum, `Math`, `console` or `Symbol`, none of which has a ' +
      'constructor.',
  },
  {
    typescript: 2693,
    typeshade: new Set(['TS8035', 'TS8022', 'TS8004']),
    reason:
      'A type read as a value: a `new` on an interface, a type alias or a WGSL type with no ' +
      'constructor, and a type the library declares read or called (`Number(x)`).',
  },
  {
    typescript: 2708,
    typeshade: new Set(['TS8035', 'TS8022']),
    reason:
      'A `new` through a namespace that holds types alone (`new N.I()`), and such a namespace ' +
      'read as a value.',
  },
  {
    typescript: 7017,
    typeshade: new Set(['TS8022']),
    reason: 'A `new` on a member of `globalThis`, a name nothing declares.',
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
    typescript: 2554,
    typeshade: new Set(['TS8019', 'TS8003']),
    reason:
      'The wrong number of arguments. For a `Math` member the compiler expands it says so as ' +
      'TS8003 (`Math.hypot(x)`: `hypot expects 2 or 3 arguments.`).',
  },
  {
    typescript: 2558,
    typeshade: new Set(['TS8019']),
    reason: 'The wrong number of type arguments on the same call or construction.',
  },
  {
    typescript: 2322,
    typeshade: new Set(['TS8003']),
    reason: 'A value of the wrong type, assigned or declared.',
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
    typescript: 2345,
    typeshade: new Set(['TS8003', 'TS8019', 'TS8036']),
    reason: 'An argument of the wrong type, or too few components for a vector constructor.',
  },
  {
    typescript: 2769,
    typeshade: new Set(['TS8003', 'TS8019', 'TS8036']),
    reason: 'The same at an overloaded callee, the math builtins and the vector constructors.',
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
