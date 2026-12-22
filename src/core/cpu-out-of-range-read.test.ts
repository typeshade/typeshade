// Verifies: Rule 11.7
import { describe, expect, it } from 'bun:test';
import { startDebugSession } from '../debug/session.js';
import { bothTake } from '../testing/both-halves.js';
import { compileModuleJs, generateModuleJs } from './cpu-codegen.js';
import type { CpuValue } from './cpu-runtime.js';
import { compileModule, type CpuPrecision } from './oracle.js';
import { optimizeAt, type OptLevel } from './passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];
const PRECISIONS: readonly CpuPrecision[] = ['f64', 'f32'];
const OUTSIDE = [3, 4, 1000, 2147483647, -1, -2147483648] as const;

const DECLARATIONS = `"use typeshade";
class Item { n: f32; v: vec3; flags: array<u32, 3>; }
const TILE: override<u32> = 3;
const TABLE: array<f32, 3> = [7., 8., 9.];
declare const at: storage<array<i32>>;
declare const xs: storage<array<f32>, "read_write">;
declare const vs: storage<array<vec3>, "read_write">;
declare const items: storage<array<Item>, "read_write">;
declare const fixed: storage<array<vec2, 3>, "read_write">;
declare const counts: storage<array<atomic<u32>>, "read_write">;
declare const picked: storage<array<f32>, "read_write">;
let tile: workgroup<array<f32, TILE>>;
function third(p: array<f32, 3>, i: i32): f32 { return p[i]; }
`;

type Memory = Record<string, CpuValue>;
type Engine = (body: string, level: OptLevel, precision: CpuPrecision, m: Memory) => CpuValue;

const memory = (i: number): Memory => ({
  at: [i],
  xs: [1, 2, 3],
  vs: [
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
  ] as never,
  items: [10, 20, 30].map((n) => ({
    n,
    v: [n + 1, n + 2, n + 3],
    flags: [n, n + 1, n + 2],
  })) as never,
  fixed: [
    [1, 2],
    [3, 4],
    [5, 6],
  ] as never,
  counts: [4, 5, 6],
  picked: [0, 0, 0],
});

const BUILT = 'let s: Short = { a: [1., 2., 3., 4.], k: 0. };';

const program = (body: string): string =>
  `${DECLARATIONS}@compute([1, 1, 1]) export function k(): void {\n  let i = at[0];\n  ${body}\n}\n`;

const modules = new Map<string, ReturnType<typeof bothTake>['result']['module']>();
const moduleOf = (source: string, level: OptLevel) => {
  const key = `${level}\n${source}`;
  if (!modules.has(key)) modules.set(key, optimizeAt(bothTake(source).result.module, level));
  return modules.get(key)!;
};

const dispatched =
  (make: typeof compileModule): Engine =>
  (body, level, precision, m) => {
    const cpu = make(moduleOf(program(body), level), { precision });
    for (const [name, value] of Object.entries(m)) cpu.setBinding(name, value);
    cpu.dispatch('k', 1);
    return m['picked']!;
  };

const ENGINES: Readonly<Record<string, Engine>> = {
  oracle: dispatched(compileModule),
  generated: dispatched(compileModuleJs),
  debugger: (body, level, precision, m) => {
    const module = moduleOf(program(body), level);
    const session = startDebugSession(module, 'k', [], { precision, bindings: m });
    session.continue();
    expect(session.done).toBe(true);
    return m['picked']!;
  },
};

function everyRun(body: string, i: number, want: readonly number[], length = 3): void {
  for (const level of LEVELS)
    for (const precision of PRECISIONS)
      for (const [name, engine] of Object.entries(ENGINES)) {
        const run = `${name} ${level} ${precision} index ${i}`;
        const m = memory(i);
        for (const list of ['xs', 'vs', 'items', 'counts'])
          m[list] = (m[list] as number[]).slice(0, length);
        expect({ run, picked: engine(body, level, precision, m) }).toStrictEqual({
          run,
          picked: [...want],
        });
      }
}

const FORMS: readonly (readonly [string, string, readonly number[]])[] = [
  ['a storage array', 'picked[0] = xs[i];', [3, 0, 0]],
  [
    'a storage array of vectors',
    'let v = vs[i]; picked[0] = v.x; picked[1] = v.y; picked[2] = v.z;',
    [7, 8, 9],
  ],
  [
    'a vector operation on an element',
    'let v = vs[i] * 2. + vs[i]; picked[0] = v.x; picked[1] = dot(vs[i], vs[i]); picked[2] = dot(vs[i].xz, vs[i].xz);',
    [21, 194, 130],
  ],
  [
    'a field of an element',
    'picked[0] = items[i].n; picked[1] = items[i].v[i]; picked[2] = f32(items[i].flags[i]);',
    [30, 33, 32],
  ],
  ['a fixed-size storage array', 'picked[0] = fixed[i].y; picked[1] = fixed[i][1];', [6, 6, 0]],
  [
    'a vector',
    'let v = vec3(1., 2., 4.); picked[0] = v[i]; let w = vec3(v[i], xs[0], v[i]); picked[1] = w.x; picked[2] = w.z;',
    [4, 4, 4],
  ],
  [
    'a matrix',
    'let m = mat3x3(1., 2., 3., 4., 5., 6., 7., 8., 9.); picked[0] = m[i][0]; picked[1] = m[0][i]; picked[2] = m[i][i];',
    [7, 3, 9],
  ],
  [
    'a column of a matrix',
    'let m = mat3x3(1., 2., 3., 4., 5., 6., 7., 8., 9.); let c = m[i] * 2.; picked[0] = c.x; picked[1] = c.y; picked[2] = c.z;',
    [14, 16, 18],
  ],
  [
    'a local array',
    'let a: array<f32, 3> = [5., 6., 7.]; picked[0] = a[i]; picked[1] = third(a, i);',
    [7, 7, 0],
  ],
  ['a module constant', 'picked[0] = TABLE[i];', [9, 0, 0]],
  [
    'a workgroup array sized by an override',
    'tile[0] = 1.; tile[1] = 2.; tile[2] = 5.; picked[0] = tile[i];',
    [5, 0, 0],
  ],
  [
    'an atomic element',
    'picked[0] = f32(atomicLoad(counts[i])); picked[1] = f32(atomicAdd(counts[i], 1)); picked[2] = f32(atomicLoad(counts[i]));',
    [6, 6, 6],
  ],
  [
    'a compound assignment that reads one element and writes another',
    'picked[1] += xs[i]; picked[1] *= vs[i].y;',
    [0, 24, 0],
  ],
];

describe('a read at an index out of range is the last element (Rule 1.3, change 0042 D4, #2485)', () => {
  for (const [name, body, want] of FORMS)
    it(`${name}: one value on each engine, at each level`, () => {
      for (const i of OUTSIDE) everyRun(body, i, want);
    });

  it('reads the index itself in range', () => {
    everyRun('picked[0] = xs[i]; picked[1] = vs[i][i]; picked[2] = items[i].v[i];', 1, [2, 5, 22]);
  });

  it.each([
    { TILE: 5, last: 6 },
    { TILE: 1, last: 2 },
  ])('reads the last element of an array the host sizes to $TILE', ({ TILE, last }) => {
    const source = program(`
  for (let j = 0; j < 5; j++) { tile[j] = f32(j) + 2.; }
  picked[0] = tile[i]; picked[1] = tile[2]; picked[2] = tile[i & 1];`);
    for (const level of LEVELS)
      for (const make of [compileModule, compileModuleJs]) {
        const cpu = make(moduleOf(source, level), { overrides: { TILE } });
        const m = memory(7);
        for (const [name, value] of Object.entries(m)) cpu.setBinding(name, value);
        cpu.dispatch('k', 1);
        expect(m['picked']).toEqual([last, Math.min(4, last), Math.min(3, last)]);
      }
  });

  it('reads the zero value of the element type from an array with no element', () => {
    const body =
      'picked[0] = xs[i] + 1.; picked[1] = vs[i].y + items[i].v.z + 2.; picked[2] = f32(atomicLoad(counts[i])) + 3.;';
    for (const i of [0, 5, -1]) everyRun(body, i, [1, 2, 3], 0);
  });

  it.each([
    ['a local copy of the list', 'let a = src[0].a;', 'a'],
    ['a list assigned whole', 'let a: array<f32, 4> = [1., 2., 3., 4.]; a = src[0].a;', 'a'],
    ['a struct built around the list', 'let s: Short = { a: src[0].a, k: 0. };', 's.a'],
    ['a field that a call replaces', `${BUILT} refill(s);`, 's.a'],
    ['a field that a method replaces', `${BUILT} s.reset();`, 's.a'],
  ])('reads the last element of a short host list through %s', (_, setup, list) => {
    const source = `"use typeshade";
class Short { a: array<f32, 4>; k: f32; reset(): void { this.a = src[0].a; } }
declare const src: storage<array<Short>>;
declare const picked: storage<array<f32>, "read_write">;
function refill(q: Short): void { q.a = src[0].a; }
@compute([1, 1, 1]) export function k(): void {
  ${setup}
  for (let j = 0; j < 4; j++) { picked[j] = ${list}[j]; }
  picked[4] = ${list}[3];
}
`;
    for (const level of LEVELS)
      for (const make of [compileModule, compileModuleJs]) {
        const cpu = make(moduleOf(source, level));
        const picked = [0, 0, 0, 0, 0];
        cpu.setBinding('src', [{ a: [5, 6], k: 0 }] as never);
        cpu.setBinding('picked', picked);
        cpu.dispatch('k', 1);
        expect(picked).toEqual([5, 6, 6, 6, 6]);
      }
  });

  it('gives a vec2 of the example of #2485 its last component', () => {
    const source =
      '"use typeshade";\nexport function h(x: f32): vec2 { let v = vec2(1., 2.); let i = 3; let w = vec2(v[i], x); return w; }\n';
    const { result } = bothTake(source);
    expect(result.eval('h', [5])).toEqual([2, 5]);
    expect(result.wgsl).toContain('v[i]');
  });

  it('writes no test for an index that a mask, a remainder, a loop or the type keeps in range', () => {
    const { module } = bothTake(`"use typeshade";
const TABLE: array<f32, 4> = [7., 8., 9., 10.];
export function f(x: array<f32>, out: array<f32>, k: u32): f32 {
  for (let i = 0; i < x.length; i++) { x[i] = x[i] * 2.; }
  let v = vec4(1., 2., 3., f32(k));
  let s = 0.;
  for (let j = 0; j < 4; j++) { s += v[j]; }
  return s + TABLE[k & 3] + TABLE[k % 4] + v[2];
}
`).result;
    const { fns } = generateModuleJs(module);
    expect(fns.join('\n')).not.toMatch(/\.length| \? /);
  });
});
