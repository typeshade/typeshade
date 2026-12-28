// Verifies: Rule 7.1

import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";
type F = (a: f32) => f32;
class P { x: f32 = 1.; }
function sq(a: f32): f32 { return a * a; }
function pick(k: f32): f32 { ${body} }
@fragment export function fs(): vec4 { return vec4(pick(1.), 0., 0., 1.); }
`;

const REFUSED = [
  [
    'two objects',
    'const a = new P(); const b = a;',
    'TS8003',
    'P: whether two names are one object is not supported yet (change 0142, stage 2). To compare what they hold, compare the fields one by one.',
  ],
  [
    'two functions',
    'const a: F = sq; const b = a;',
    'TS8002',
    '(p1: f32) => f32: comparing function values is not supported yet (change 0162: a later proposal defines the identity of a closure and its equality). Compare a field the functions share, or the tags the program holds.',
  ],
  [
    'two arrays',
    'const a: array<f32, 2> = [k, 1.]; const b = a;',
    'TS8003',
    'array<f32, 2>: WGSL compares scalars and vectors, not an array. Compare it element by element.',
  ],
  [
    'two matrices',
    'const a = mat2(k, 0., 0., k); const b = a;',
    'TS8003',
    'mat2x2: WGSL compares scalars and vectors, not a matrix. Compare it column by column, all(m[0] === n[0]).',
  ],
] as const;

describe('the loose operators compare what the strict ones compare', () => {
  for (const [name, setup, code, text] of REFUSED) {
    for (const op of ['===', '!==', '==', '!=']) {
      it(`refuses ${op} of ${name}`, () => {
        bothRefuse(program(`${setup} return a ${op} b ? 1. : 0.;`), code, `Cannot ${op} ${text}`);
      });
    }
  }
  for (const [name, setup, test] of [
    ['numbers', '', 'k == 1.'],
    ['a vector and an operation on one', 'const a = vec3(k);', 'all((a * 2.) == vec3(2.))'],
    [
      'a loop counter and a u32 bound',
      'const n: u32 = u32(k); let c = 0.; for (let i = 0; i != n; i++) { c += 1.; }',
      'c == 1.',
    ],
    ['bools', 'const a = k > 0.;', 'a != false'],
    ['vectors', 'const a = vec2(k);', 'all(a == vec2(1.))'],
    [
      'an optional object and undefined',
      'const a: P | undefined = k > 0. ? new P() : undefined;',
      'a != undefined',
    ],
    ['an optional function and null', 'const a: F | null = k > 0. ? sq : null;', 'a == null'],
  ] as const) {
    it(`takes a comparison of ${name}`, () => {
      bothTake(program(`${setup} return ${test} ? 1. : 0.;`));
    });
  }
});
