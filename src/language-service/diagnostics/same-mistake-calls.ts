import type { SameMistake } from './same-mistake-type.js';

export const CALL_MISTAKES: readonly SameMistake[] = [
  {
    typescript: 2371,
    typeshade: new Set(['TS8020']),
    reason: 'A default on a parameter of a `declare function` (Rule 6.12).',
  },
  {
    typescript: 7010,
    typeshade: new Set(['TS8020']),
    reason: 'A `declare function` with no result type (Rule 6.12).',
  },
  {
    typescript: 1184,
    typeshade: new Set(['TS8099']),
    reason: '`declare` on a statement inside a function body.',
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
    typescript: 2347,
    typeshade: new Set(['TS8004']),
    reason: 'Type arguments on a call of an enum or a namespace (`E<f32>(1.)`).',
  },
  {
    typescript: 2348,
    typeshade: new Set(['TS8004']),
    reason: 'A call of a class, which is built with `new` (`Pos(1.)`).',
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
    typescript: 2345,
    typeshade: new Set(['TS8003', 'TS8019', 'TS8036', 'TS8041']),
    reason: 'An argument of the wrong type, or too few components for a vector constructor.',
  },
  {
    typescript: 2769,
    typeshade: new Set(['TS8003', 'TS8019', 'TS8036', 'TS8041']),
    reason: 'The same at an overloaded callee, the math builtins and the vector constructors.',
  },
];
