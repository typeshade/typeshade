// Verifies: Rule 8.4 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake, NO_LIBRARY_WARNING } from '../../testing/both-halves.js';
import { buildManifest } from '../../core/manifest.js';
import { reflect } from '../../core/reflect.js';
import { evalEntry } from './eval-entry.js';
import { compileTsSources } from './module.js';

const entry = (body: string): string =>
  `"use typeshade";\n${body}\nexport function f(x: f32): f32 { return ${'RESULT'}; }\n`;

const program = (functions: string, result: string): string =>
  entry(functions).replace('RESULT', result);

const asFragment = (source: string): string =>
  source.replace(
    /export function f\(x: f32\): f32 \{ return (.*); \}\n$/,
    '@fragment export function fs(): vec4 { const x = 3.; return vec4($1, 0., 0., 1.); }\n',
  );

const run = (source: string, x: number): unknown =>
  evalEntry(bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] }).result.module, 'f', [x]);

const cases: readonly {
  readonly name: string;
  readonly source: string;
  readonly inputs: readonly (readonly [number, number])[];
}[] = [
  {
    name: 'direct recursion',
    source: program(
      'function fact(n: u32): u32 { if (n <= 1) { return 1; } return n * fact(n - 1); }',
      'f32(fact(u32(x)))',
    ),
    inputs: [
      [0, 1],
      [1, 1],
      [5, 120],
      [10, 3628800],
    ],
  },
  {
    name: 'two calls in one expression',
    source: program(
      'function fib(n: u32): u32 { if (n < 2) { return n; } return fib(n - 1) + fib(n - 2); }',
      'f32(fib(u32(x)))',
    ),
    inputs: [
      [0, 0],
      [1, 1],
      [10, 55],
    ],
  },
  {
    name: 'mutual recursion through a conditional',
    source: program(
      `function isEven(n: u32): bool { return n == 0 ? true : isOdd(n - 1); }
function isOdd(n: u32): bool { return n == 0 ? false : isEven(n - 1); }`,
      'isEven(u32(x)) ? 1 : 0',
    ),
    inputs: [
      [0, 1],
      [1, 0],
      [10, 1],
      [11, 0],
    ],
  },
  {
    name: 'a cycle of three functions',
    source: program(
      `function a(n: u32): u32 { return n == 0 ? 1 : b(n - 1) + 1; }
function b(n: u32): u32 { return n == 0 ? 2 : c(n - 1) + 2; }
function c(n: u32): u32 { return n == 0 ? 3 : a(n - 1) + 3; }`,
      'f32(a(u32(x)) + b(u32(x)))',
    ),
    inputs: [
      [0, 3],
      [1, 8],
      [2, 12],
      [7, 32],
    ],
  },
  {
    name: 'a call inside a loop with continue',
    source: program(
      `function walk(n: u32): u32 {
  let t: u32 = 0;
  for (let i = 0; i < 4; i++) {
    if (i == 2) { continue; }
    if (n > 0) { t += walk(n - 1); }
    t += 1;
  }
  return t;
}`,
      'f32(walk(u32(x)))',
    ),
    inputs: [
      [0, 3],
      [1, 12],
      [3, 120],
    ],
  },
  {
    name: 'a call on the right of a short-circuit operator',
    source: program(
      'function below(n: u32): bool { return n == 0 || (n % 7 != 6 && below(n - 1)); }',
      'below(u32(x)) ? 1 : 0',
    ),
    inputs: [
      [0, 1],
      [5, 1],
      [6, 0],
      [20, 0],
    ],
  },
  {
    name: 'vector parameters and locals on the stack',
    source: program(
      `function g(v: vec3, n: u32): vec3 {
  if (n == 0) { return v; }
  const w = v * 2.;
  return g(w, n - 1) + v;
}`,
      'g(vec3(1., 1., 1.), u32(x)).x',
    ),
    inputs: [
      [0, 1],
      [1, 3],
      [2, 7],
      [5, 63],
    ],
  },
  {
    name: 'a call in every clause of a switch',
    source: program(
      `function sw(n: u32): u32 {
  switch (n % 3) {
    case 0: return n == 0 ? 0 : sw(n - 1) + 1;
    case 1: return sw(n - 1) + 10;
    default: return sw(n - 1) + 100;
  }
}`,
      'f32(sw(u32(x)))',
    ),
    inputs: [
      [0, 0],
      [1, 10],
      [2, 110],
      [3, 111],
      [4, 121],
    ],
  },
  {
    name: 'a recursive function that returns nothing',
    source: program(
      `let acc: f32 = 0;
function bump(n: u32): void { if (n == 0) { return; } acc += f32(n); bump(n - 1); }
function reach(n: u32): f32 { acc = 0; bump(n); return acc; }`,
      'reach(u32(x))',
    ),
    inputs: [
      [0, 0],
      [1, 1],
      [4, 10],
    ],
  },
  {
    name: 'a fixed-size array as a parameter',
    source: program(
      `function r(b: array<f32, 2>, n: u32): f32 {
  if (n < 1) { return b[n]; }
  return r(b, n - 1) + b[1];
}
function from(x: f32): f32 { const b: array<f32, 2> = [1., 2.]; return r(b, u32(x)); }`,
      'from(x)',
    ),
    inputs: [
      [0, 1],
      [1, 3],
      [3, 7],
    ],
  },
  {
    name: 'arrays as a local, a result and a value kept across a call',
    source: program(
      `function turn(b: array<vec2, 3>, n: u32): array<vec2, 3> {
  if (n == 0) { return b; }
  const c: array<vec2, 3> = [b[1], b[2], b[0] + vec2(1., 2.)];
  const d = turn(c, n - 1);
  return [d[0] + b[n % 3], d[1], d[2]];
}
function from(x: f32): f32 {
  const b: array<vec2, 3> = [vec2(1., 2.), vec2(3., 4.), vec2(5., 6.)];
  const e = turn(b, u32(x));
  return e[0].x * 100. + e[1].y * 10. + e[2].x;
}`,
      'from(x)',
    ),
    inputs: [
      [0, 145],
      [1, 662],
      [2, 1544],
    ],
  },
  {
    name: 'an array beside a held function value and a captured variable',
    source: program(
      `type F = (v: f32) => f32;
function twice(v: f32): f32 { return v * 2.; }
function square(v: f32): f32 { return v * v; }
function r(f: F, b: array<f32, 2>, n: u32): f32 {
  let s = b[0];
  const add = (v: f32) => { s += v; return s; };
  add(f(b[1]));
  if (n == 0) { return s; }
  const c: array<f32, 2> = [b[1], s];
  return r(f, c, n - 1) + add(1.);
}
function from(x: f32): f32 {
  let k: F = square;
  if (x > 1.) { k = twice; }
  const b: array<f32, 2> = [x, 3.];
  return r(k, b, 2);
}`,
      'from(x)',
    ),
    inputs: [
      [0, 7160],
      [2, 75],
    ],
  },
];

const arrayOfArrays = /\b\w+\[\d+\]\[\d+\]/;

describe('a function may take part in a call cycle (Rule 8.4, change 0163)', () => {
  for (const c of cases) {
    it(`both halves take ${c.name}, and the CPU oracle gives its value`, () => {
      for (const [x, want] of c.inputs) expect(run(c.source, x), `x = ${x}`).toBe(want);
    });

    it(`the WGSL and GLSL of ${c.name} come from the state machine`, () => {
      const r = bothTake(asFragment(c.source)).result;
      expect(r.wgsl).toContain('_rs_run');
      expect(r.glsl?.fragment ?? '').toContain('_rs_run');
      expect(r.glsl?.fragment ?? '').not.toMatch(arrayOfArrays);
    });
  }
});

describe('a struct that the compiler makes to hold an array', () => {
  const programs: readonly [what: string, name: string, source: string][] = [
    [
      'on the stack of a call cycle',
      '_rs_box_array_f32_2',
      `function r(b: array<f32, 2>, n: u32): f32 { if (n < 1) { return b[n]; } return r(b, n - 1) + b[1]; }
function run(x: f32): f32 { const b: array<f32, 2> = [x, 2.]; return r(b, 3); }`,
    ],
    [
      'in the cell of a function value',
      'cell_box_array_f32_2',
      `type F = (a: f32) => f32;
function sq(a: f32): f32 { return a * a; }
function run(x: f32): f32 {
  const xs: array<f32, 2> = [x, 4.];
  let g: F = sq;
  g = (a: f32) => a + xs[0];
  xs[0] = 7.;
  return g(2.);
}`,
    ],
  ];
  for (const [what, name, functions] of programs)
    it(`is in the emit, and reflect() and the manifest leave it out, ${what}`, () => {
      const { module, wgsl } = bothTake(`"use typeshade";
class Kept { a: f32 = 1.; }
${functions}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  const k = new Kept();
  return vec4(run(uv.x), k.a, 0., 1.);
}
`).result;
      expect(wgsl).toContain(`struct ${name}`);
      for (const listed of [reflect(module).structs, buildManifest(module).structs]) {
        const names = listed.map((s) => s.name);
        expect(names).toContain('Kept');
        expect(names.filter((n) => n.includes('box'))).toEqual([]);
      }
    });
});

describe('a full stack is a RangeError, as in JavaScript', () => {
  const deep = program(
    'function d(n: u32): u32 { if (n == 0) { return 0; } return 1 + d(n - 1); }',
    'f32(d(u32(x)))',
  );

  it('the CPU oracle rejects with RangeError at the line of the call', () => {
    expect(run(deep, 100)).toBe(100);
    expect(() => run(deep, 5000)).toThrow(RangeError);
    expect(() => run(deep, 5000)).toThrow(/Maximum call stack size exceeded \(.*:2\)/);
  });

  it('the GPU module records the overflow with code 1 in the error record of change 0161', () => {
    const wgsl = bothTake(
      `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
function d(n: u32): u32 { if (n == 0) { return 0; } return 1 + d(n - 1); }
@compute([4]) export function main(g: builtin<"global_invocation_id">) { out[g.x] = f32(d(g.x * 100)); }
`,
    ).result.wgsl!;
    expect(wgsl).toContain('atomicMax(&_err.word, 16777216u);');
  });
});

describe('what is not a cycle, and what is left', () => {
  it('a shared helper called twice is not a cycle and is not rewritten', () => {
    const r = bothTake(
      program(
        `function h(n: u32): u32 { return n + 1; }
function g(n: u32): u32 { return h(n) + h(n + 1); }`,
        'f32(g(u32(x)))',
      ),
    ).result;
    expect(r.wgsl).not.toContain('_rs_run');
  });

  it('a cycle across files, through an import alias, is taken', () => {
    const r = compileTsSources([
      {
        fileName: 'a.ts',
        source: `"use typeshade";
import { helper as h } from "./b";
export function top(n: i32): i32 { if (n <= 0) { return i32(0); } return h(n - 1); }
`,
      },
      {
        fileName: 'b.ts',
        source: `"use typeshade";
import { top } from "./a";
export function helper(n: i32): i32 { if (n <= 0) { return i32(1); } return top(n - 1); }
`,
      },
    ]);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('_rs_run');
  });
});
