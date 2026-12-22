// Verifies: Rule 11.7
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { startDebugSession } from '../debug/session.js';
import { compileModuleJs, generateModuleJs } from './cpu-codegen.js';
import type { CpuValue } from './cpu-runtime.js';
import type { ModuleDecl } from './ir/index.js';
import { compileModule, type CpuPrecision } from './oracle.js';
import { optimizeAt, type OptLevel } from './passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];
const PRECISIONS: readonly CpuPrecision[] = ['f64', 'f32'];
const OUTSIDE = [2, 3, -1, 1000, 2147483647, -2147483648] as const;

const DECLARATIONS = `"use typeshade";
class Inner { a: f32; w: vec2; }
class Item { n: f32; v: vec2; m: mat2x2; list: array<f32, 2>; inner: Inner; }
class Counter { hits: atomic<u32>; }
const TILE: override<u32> = 2;
declare const at: storage<array<i32>>;
declare const xs: storage<array<f32>, "read_write">;
declare const vs: storage<array<vec2>, "read_write">;
declare const items: storage<array<Item>, "read_write">;
declare const held: storage<array<vec2, 2>, "read_write">;
declare const counts: storage<array<atomic<u32>>, "read_write">;
declare const counters: storage<array<Counter>, "read_write">;
let tile: workgroup<array<f32, TILE>>;
let tiles: workgroup<array<vec2, 2>>;
function bump(p: Inner): f32 { p.a += 1.; p.w = vec2(9., 9.); return 3.; }
function rename(p: Item): void { p.n = 7.; p.inner.a = 8.; p.v.y = 6.; }
function fill(p: array<f32, 2>): void { p[0] = 4.; p[1] = 5.; }
`;

const program = (body: string): string =>
  `${DECLARATIONS}@compute([1, 1, 1]) export function k(): void {\n  let i = at[0];\n  ${body}\n}\n`;

const item = (n: number): CpuValue => ({
  n,
  v: [n + 1, n + 2],
  m: [n, 0, 0, n],
  list: [n + 3, n + 4],
  inner: { a: n + 5, w: [n + 6, n + 7] },
});

type Memory = Record<string, CpuValue>;

const memory = (i: number): Memory => ({
  at: [i],
  xs: [1, 2],
  vs: [
    [1, 2],
    [3, 4],
  ] as never,
  items: [item(10), item(20)] as never,
  held: [
    [5, 6],
    [7, 8],
  ] as never,
  counts: [1, 2],
  counters: [{ hits: 3 }, { hits: 4 }] as never,
});

type Engine = (m: ModuleDecl, precision: CpuPrecision, bindings: Memory) => void;

const dispatched =
  (make: typeof compileModule): Engine =>
  (m, precision, bindings) => {
    const cpu = make(m, { precision });
    for (const [name, value] of Object.entries(bindings)) cpu.setBinding(name, value);
    cpu.dispatch('k', 1);
  };

const stepped: Engine = (m, precision, bindings) => {
  const session = startDebugSession(m, 'k', [], { precision, bindings });
  session.continue();
  expect(session.done).toBe(true);
};

const ENGINES: Readonly<Record<string, Engine>> = {
  oracle: dispatched(compileModule),
  generated: dispatched(compileModuleJs),
  debugger: stepped,
};

type Check = (after: Memory, run: string, i: number) => void;

function eachRun(source: string, indices: readonly number[], check: Check): void {
  const { module } = bothTake(source).result;
  for (const level of LEVELS) {
    const m = optimizeAt(module, level);
    for (const precision of PRECISIONS)
      for (const [name, engine] of Object.entries(ENGINES))
        for (const i of indices) {
          const bindings = memory(i);
          engine(m, precision, bindings);
          check(bindings, `${name} ${level} ${precision} index ${i}`, i);
        }
  }
}

const FORMS: readonly (readonly [string, string, (m: Memory) => void])[] = [
  ['an element of a storage array', 'xs[i] = 5.;', (m) => put(m, ['xs', 1], 5)],
  ['a compound assignment to an element', 'xs[i] += 5.; xs[i]++;', (m) => put(m, ['xs', 1], 8)],
  [
    'a vector element of a storage array',
    'vs[i] = vec2(8., 9.);',
    (m) => put(m, ['vs', 1], [8, 9]),
  ],
  [
    'a compound assignment to a vector element',
    'vs[i] += vec2(1., 2.);',
    (m) => put(m, ['vs', 1], [4, 6]),
  ],
  [
    'a matrix product into a vector element',
    'vs[i] *= mat2x2(1., 2., 3., 4.);',
    (m) => put(m, ['vs', 1], [11, 25]),
  ],
  [
    'matrix products into fields',
    'items[i].v *= mat2x2(1., 2., 3., 4.); items[i].m *= mat2x2(1., 2., 3., 4.);',
    (m) => {
      put(m, ['items', 1, 'v'], [65, 151]);
      put(m, ['items', 1, 'm'], [20, 40, 60, 80]);
    },
  ],
  ['a component through an element', 'vs[i].x = 5.;', (m) => put(m, ['vs', 1, 0], 5)],
  [
    'a compound assignment through an element',
    'vs[i].x += 5.; vs[i][1] *= 2.;',
    (m) => put(m, ['vs', 1], [8, 8]),
  ],
  ['a component at two run-time indices', 'vs[i][i] = 5.;', (m) => put(m, ['vs', 1, 1], 5)],
  [
    'an element of a fixed-size storage array',
    'held[i] = vec2(1., 1.); held[i].y -= 3.;',
    (m) => put(m, ['held', 1], [1, -2]),
  ],
  [
    'a struct element',
    'items[i] = { n: 1., v: vec2(1., 2.), m: mat2x2(1., 2., 3., 4.), list: [1., 2.], inner: { a: 3., w: vec2(4., 5.) } };',
    (m) =>
      put(m, ['items', 1], {
        n: 1,
        v: [1, 2],
        m: [1, 2, 3, 4],
        list: [1, 2],
        inner: { a: 3, w: [4, 5] },
      }),
  ],
  ['a scalar field', 'items[i].n += 1.;', (m) => put(m, ['items', 1, 'n'], 21)],
  [
    'a vector field',
    'items[i].v = vec2(1., 1.); items[i].v[0] = 5.; items[i].v.y += 2.;',
    (m) => put(m, ['items', 1, 'v'], [5, 3]),
  ],
  [
    'a matrix field',
    'items[i].m[1] = vec2(1., 2.); items[i].m[0][1] += 4.; items[i].m[i].x = 9.;',
    (m) => put(m, ['items', 1, 'm'], [20, 4, 9, 2]),
  ],
  [
    'a list field',
    'items[i].list[1] = 5.; items[i].list[i] += 1.;',
    (m) => put(m, ['items', 1, 'list'], [23, 6]),
  ],
  [
    'a field of a nested struct',
    'items[i].inner.w.x = 5.; items[i].inner.a *= 2.;',
    (m) => put(m, ['items', 1, 'inner'], { a: 50, w: [5, 27] }),
  ],
  [
    'an atomic element',
    'atomicAdd(counts[i], 5); atomicStore(counts[i], atomicLoad(counts[0]) + 8);',
    (m) => put(m, ['counts', 1], 9),
  ],
  [
    'an atomic field of an element',
    'atomicMax(counters[i].hits, 9);',
    (m) => put(m, ['counters', 1, 'hits'], 9),
  ],
  [
    'a call that writes a nested struct',
    'let r = bump(items[i].inner);',
    (m) => put(m, ['items', 1, 'inner'], { a: 26, w: [9, 9] }),
  ],
  [
    'a call that writes an element',
    'rename(items[i]);',
    (m) => {
      put(m, ['items', 1, 'n'], 7);
      put(m, ['items', 1, 'inner', 'a'], 8);
      put(m, ['items', 1, 'v', 1], 6);
    },
  ],
  [
    'a call that writes a list field',
    'fill(items[i].list);',
    (m) => put(m, ['items', 1, 'list'], [4, 5]),
  ],
];

function put(m: Memory, path: readonly (string | number)[], value: CpuValue): void {
  let at = m as unknown as Record<string | number, unknown>;
  for (const key of path.slice(0, -1)) at = at[key] as Record<string | number, unknown>;
  at[path.at(-1)!] = value;
}

describe('a write past the end of an array leaves memory as it was (Rule 1.3, #2484)', () => {
  for (const [name, body, change] of FORMS) {
    it(`${name}: dropped on each engine, at each level`, () => {
      const source = program(body);
      eachRun(source, OUTSIDE, (after, run, i) => {
        expect({ run, after }).toStrictEqual({ run, after: memory(i) });
        expect(Object.keys(after['xs']!)).toEqual(['0', '1']);
        expect(Object.keys(after['vs']!)).toEqual(['0', '1']);
      });
    });

    it(`${name}: stored in range on each engine, at each level`, () => {
      const want = memory(1);
      change(want);
      eachRun(program(body), [1], (after, run) =>
        expect({ run, after }).toStrictEqual({ run, after: want }),
      );
    });
  }

  const LOCALS: readonly (readonly [string, string, readonly [number, number]])[] = [
    [
      'a local array',
      'let a: array<f32, 2> = [1., 2.]; a[i] = 5.; a[i] += 1.; xs[0] = a[0]; xs[1] = a[1];',
      [1, 2],
    ],
    [
      'a local array of vectors',
      'let a = [vec2(1., 2.), vec2(3., 4.)]; a[i].x = 5.; a[i][i] += 1.; xs[0] = a[0].x; xs[1] = a[1].y;',
      [1, 4],
    ],
    [
      'a local array of matrices',
      'let a = [mat2x2(1., 2., 3., 4.), mat2x2(5., 6., 7., 8.)]; a[i][1][1] += 1.; a[i][i] = vec2(9., 9.); xs[0] = a[0][1][1]; xs[1] = a[1][1][1];',
      [4, 8],
    ],
    [
      'a workgroup array sized by an override',
      'tile[0] = 3.; tile[1] = 4.; tile[i] = 5.; tile[i] += 1.; xs[0] = tile[0]; xs[1] = tile[1];',
      [3, 4],
    ],
    [
      'a workgroup array of vectors',
      'tiles[i].x = 5.; tiles[i] += vec2(1., 1.); xs[0] = tiles[0].x; xs[1] = tiles[1].y;',
      [0, 0],
    ],
  ];
  for (const [name, body, xs] of LOCALS)
    it(`${name} keeps its elements`, () => {
      eachRun(program(body), OUTSIDE, (after, run) =>
        expect({ run, xs: after['xs'] }).toStrictEqual({ run, xs: [...xs] }),
      );
    });

  it('takes the bound of a fixed-size binding from its type when the host binds a longer list', () => {
    const { module } = bothTake(program('held[i] = vec2(9., 9.); held[i].x += 1.;')).result;
    for (const engine of Object.values(ENGINES)) {
      const bindings = {
        ...memory(2),
        held: [
          [0, 0],
          [0, 0],
          [1, 1],
        ] as never,
      };
      engine(module, 'f64', bindings);
      expect(bindings.held).toEqual([
        [0, 0],
        [0, 0],
        [1, 1],
      ] as never);
    }
  });

  it.each([
    { TILE: 4, want: [4, 8] },
    { TILE: 1, want: [4, 4] },
  ])('takes the bound of an override-sized array from the size $TILE the host sets', (run) => {
    const { module } = bothTake(
      program(`
  tile[1] = 9.; tile[i & 1] = 9.;
  for (let j = 0; j < 2; j++) { tile[j] = 4.; }
  tile[i] = 7.; tile[i] += 1.;
  xs[0] = tile[0]; xs[1] = tile[min(i, i32(TILE) - 1)];`),
    ).result;
    for (const level of LEVELS)
      for (const make of [compileModule, compileModuleJs]) {
        const cpu = make(optimizeAt(module, level), { overrides: { TILE: run.TILE } });
        const bindings = memory(3);
        for (const [name, value] of Object.entries(bindings)) cpu.setBinding(name, value);
        cpu.dispatch('k', 1);
        expect(bindings['xs']).toEqual([...run.want]);
      }
  });

  it('keeps a short list that the host gives a fixed-size parameter', () => {
    const { module } = bothTake(`"use typeshade";
export function f(p: array<f32, 4>): f32 {
  p[3] = 8.;
  for (let j = 0; j < 4; j++) { p[j] = 1.; }
  return p[0];
}
`).result;
    for (const make of [compileModule, compileModuleJs]) {
      const list = [5, 6];
      make(module).fns['f']!(list);
      expect(list).toEqual([1, 1]);
    }
  });

  it('reads a component of a swizzle', () => {
    const source = program(
      'let v = vec4(1., 2., 3., 4.); let j = 1; xs[0] = v.zyx.x + v.zyx[j] + v.xyz.zy.y; xs[1] = vs[i].yx.x;',
    );
    eachRun(source, [1, ...OUTSIDE], (after, run) =>
      expect({ run, xs: after['xs'] }).toStrictEqual({ run, xs: [7, 4] }),
    );
  });

  it('gives a callee the last element, and drops what the callee writes', () => {
    const source = `${DECLARATIONS}
function grown(p: Inner): f32 { p.a += 1.; return p.a; }
@compute([1, 1, 1]) export function k(): void { let i = at[0]; xs[0] = grown(items[i].inner); }
`;
    eachRun(source, [2], (after, run) => {
      expect({ run, xs: after['xs'] }).toStrictEqual({ run, xs: [26, 2] });
      expect(after['items']).toEqual(memory(2)['items']!);
    });
  });

  it('writes no test for an index that the loop or the type keeps in range', () => {
    const source = `"use typeshade";
export function f(x: array<f32>, out: array<f32>): void {
  const n = x.length;
  for (let i = 0; i < n; i++) { x[i] = f32(i); }
  for (let i = 0; i < x.length; i += 2) { x[i] = x[i] * 2.; }
  for (let i = 0; i < x.length; i++) { out[i] = x[i]; }
}
export function g(y: f32): f32 {
  let a: array<f32, 4> = [1., 2., 3., 4.];
  for (let j = 0; j < 4; j++) { a[j] = y; }
  a[2] = y;
  return a[3];
}
`;
    const { module } = bothTake(source).result;
    const code = generateModuleJs(module).fns.join('\n');
    expect(code.match(/\.length/g)).toHaveLength(1);
    expect(code).toMatch(/< \$a1\.length && \(\$a1\[/);
  });
});
