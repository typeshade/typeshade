import { describe, expect, it } from 'bun:test';
import { startDebugSession } from '../../debug/session.js';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import type { ModuleDecl } from '../ir/index.js';
import { compileModuleJs } from '../cpu-codegen.js';
import type { CpuValue } from '../cpu-runtime.js';
import { compileModule } from '../oracle.js';
import { namePlace } from './name-place.js';

const LOOP = 'for (let i: u32 = 0; i < xs.length; i++)';
const run = (body: string, elem = 'f32') =>
  `export function f(out: array<${elem}>, xs: array<f32>) { ${body} }`;

const results = (source: string): number[][] => {
  const halves = bothHalves(`"use typeshade";\n${source}\n`);
  expect(halves.compiler).toEqual([]);
  expect(halves.editor.filter((d) => !d.startsWith('typeshade TS8070'))).toEqual([]);
  const m = halves.result.module;
  const oracle = compileModule(m);
  const js = compileModuleJs(m);
  const engines: ((args: CpuValue[]) => void)[] = [
    (args) => void oracle.fns['f']!(...args),
    (args) => void js.fns['f']!(...args),
    (args) => startDebugSession(m, 'f', args, { precision: 'f64' }).continue(),
  ];
  return engines.flatMap((call) =>
    [1, 2].map(() => {
      const out = [0, 0, 0];
      call([out, [1, 2, 3]] as unknown as CpuValue[]);
      return out;
    }),
  );
};

const all = (...out: number[]): number[][] => new Array<number[]>(6).fill(out);

const CASES: readonly (readonly [string, string, readonly number[]])[] = [
  ['an f32 sum', `let g = 10.;\n${run(`${LOOP} { g += xs[i]; } out[0] = g;`)}`, [16, 0, 0]],
  [
    'an i32 sum',
    `let g: i32 = -5;\n${run(`${LOOP} { g += i32(xs[i]); } out[0] = g;`, 'i32')}`,
    [1, 0, 0],
  ],
  [
    'a u32 sum',
    `let g: u32 = 7;\n${run(`${LOOP} { g += u32(xs[i]); } out[0] = g;`, 'u32')}`,
    [13, 0, 0],
  ],
  [
    'a vector sum',
    `let g = vec3f(1., 2., 3.);\n${run(`${LOOP} { g += vec3f(xs[i]); } out[0] = g.x; out[1] = g.y; out[2] = g.z;`)}`,
    [7, 8, 9],
  ],
  [
    'an f64 sum',
    `let g: f64 = 1.0;\n${run(`${LOOP} { g += f64(xs[i]); } out[0] = f32(g);`)}`,
    [7, 0, 0],
  ],
  ['a product', `let g = 2.;\n${run(`${LOOP} { g *= xs[i]; } out[0] = g;`)}`, [12, 0, 0]],
  ['min', `let g = 2.5;\n${run(`${LOOP} { g = min(g, xs[i]); } out[0] = g;`)}`, [1, 0, 0]],
  ['max', `let g = 2.5;\n${run(`${LOOP} { g = max(g, xs[i]); } out[0] = g;`)}`, [3, 0, 0]],
  [
    'a bitwise and',
    `let g: u32 = 7;\n${run(`${LOOP} { g &= u32(xs[i]) | 2; } out[0] = g;`, 'u32')}`,
    [2, 0, 0],
  ],
  [
    'a bitwise or',
    `let g: u32 = 8;\n${run(`${LOOP} { g |= u32(xs[i]); } out[0] = g;`, 'u32')}`,
    [11, 0, 0],
  ],
  [
    'a bitwise xor',
    `let g: i32 = 8;\n${run(`${LOOP} { g ^= i32(xs[i]); } out[0] = g;`, 'i32')}`,
    [8, 0, 0],
  ],
  [
    'a read by a later loop',
    `let g = 1.;\n${run(`${LOOP} { g += xs[i]; } ${LOOP} { out[i] = g * xs[i]; }`)}`,
    [7, 14, 21],
  ],
  [
    'a read by a function called after the loop',
    `let g = 1.;\nfunction read(): f32 { return g; }\n${run(`${LOOP} { g += xs[i]; } out[0] = read();`)}`,
    [7, 0, 0],
  ],
  [
    'a read by a second module variable',
    `let g = 1.;\nlet h = 100.;\n${run(`${LOOP} { g += xs[i]; } h += g; out[0] = h;`)}`,
    [107, 0, 0],
  ],
  [
    'a module and a local reduction in one loop',
    `let g = 1.;\n${run(`let s = 0.5; ${LOOP} { g += xs[i]; s += 2. * xs[i]; } out[0] = g; out[1] = s;`)}`,
    [7, 12.5, 0],
  ],
  ['forEach', `let g = 1.;\n${run(`xs.forEach((x) => { g += x; }); out[0] = g;`)}`, [7, 0, 0]],
  [
    'a loop that runs zero times',
    `let g = 4.;\n${run(`for (let i: u32 = 0; i < 0; i++) { g += xs[i]; } out[0] = g;`)}`,
    [4, 0, 0],
  ],
  [
    'a nested loop',
    `let g = 1.;\n${run(`${LOOP} { for (let j: u32 = 0; j < 3; j++) { g += xs[i]; } } out[0] = g;`)}`,
    [19, 0, 0],
  ],
  [
    'a scatter and a module reduction in one loop',
    `let g = 1.;\n${run(`${LOOP} { g += xs[i]; out[u32(xs[i]) - 1] += 1.; } out[2] = g;`)}`,
    [1, 1, 7],
  ],
  [
    'a module variable that a block shadows',
    `let g = 1.;\n${run(`{ let g = 50.; out[1] = g; } ${LOOP} { g += xs[i]; } out[0] = g;`)}`,
    [7, 50, 0],
  ],
];

describe('a reduction into a module variable (Rule 7.2, #3356)', () => {
  for (const [name, source, expected] of CASES)
    it(`${name}: the oracle, the generated JavaScript and the debugger agree`, () => {
      expect(results(source)).toEqual(all(...expected));
    });
});

const CONSTANT = "typescript 2588: Cannot assign to 'g' because it is a constant.";

const storageModule = (source: string) => {
  const halves = bothHalves(`"use typeshade";\n${source}\n`);
  expect(halves.compiler).toEqual([]);
  expect(new Set(halves.editor.filter((d) => !d.startsWith('typeshade TS8070')))).toEqual(
    new Set([CONSTANT]),
  );
  return halves.result.module;
};

const SCALAR = `declare const g: storage<f32, 'read_write'>;\n${run(`${LOOP} { g += xs[i]; } out[0] = g;`)}`;
const VECTOR = `declare const g: storage<vec3f, 'read_write'>;\n${run(`${LOOP} { g += vec3f(xs[i]); } out[0] = g.x; out[1] = g.y; out[2] = g.z;`)}`;
const SCALED = `declare const s: uniform<f32>;\ndeclare const g: storage<f32, 'read_write'>;\n${run(`${LOOP} { g += s * xs[i]; } out[0] = g;`)}`;
const SCATTER_SCALED = `"use typeshade";
declare const s: uniform<f32>;
${run(`${LOOP} { out[u32(xs[i]) % 2] += 1.; if (i == 2) { out[0] += s; } }`)}
`;
const WRITTEN_FIRST = `declare const g: storage<f32, 'read_write'>;\nfunction read(): f32 { return g; }\n${run('g = 7.; out[0] = read();')}`;

const args = (out: number[]) => [out, [1, 2, 3]] as unknown as CpuValue[];

const step = (m: ModuleDecl, out: number[], bindings: Record<string, CpuValue>) =>
  startDebugSession(m, 'f', args(out), { precision: 'f64', bindings }).continue();

describe('a reduction into a storage binding (Rule 7.2, #3356)', () => {
  const rows: readonly (readonly [string, string, CpuValue, readonly number[]])[] = [
    ['a scalar', SCALAR, 5, [11, 0, 0]],
    ['a vector', VECTOR, [1, 2, 3], [7, 8, 9]],
  ];
  for (const [name, source, start, expected] of rows)
    it(`${name}: the oracle and the debugger start from the supplied value`, () => {
      const m = storageModule(source);
      const oracle = compileModule(m);
      oracle.setBinding('g', start);
      const outs = [
        [0, 0, 0],
        [0, 0, 0],
      ];
      oracle.fns['f']!(...args(outs[0]!));
      step(m, outs[1]!, { g: start });
      expect(outs).toEqual([[...expected], [...expected]]);
    });

  it('a binding the host did not supply is refused by name', () => {
    const m = storageModule(SCALAR);
    expect(() => compileModule(m).fns['f']!(...args([0]))).toThrow('typeshade/cpu: unbound g');
    expect(() => step(m, [0], {})).toThrow("no value supplied for binding 'g'");
  });

  it('an error inside the loop leaves the binding as it was before the loop', () => {
    const m = storageModule(SCALED);
    const oracle = compileModule(m);
    oracle.setBinding('g', 5);
    const out = [0];
    expect(() => oracle.fns['f']!(...args(out))).toThrow('typeshade/cpu: unbound s');
    oracle.setBinding('s', 1);
    oracle.fns['f']!(...args(out));
    expect(out).toEqual([11]);
    expect(() => step(m, [0], { g: 5 })).toThrow("no value supplied for binding 's'");
  });

  it('an error inside the loop leaves a scattered array as it was before the loop', () => {
    const m = bothTake(SCATTER_SCALED, { allowedWarnings: ['TS8070'] }).result.module;
    const oracle = compileModule(m);
    const out = [100, 200];
    expect(() => oracle.fns['f']!(...args(out))).toThrow('typeshade/cpu: unbound s');
    expect(() => step(m, out, {})).toThrow("no value supplied for binding 's'");
    expect(out).toEqual([100, 200]);
    oracle.setBinding('s', 1);
    oracle.fns['f']!(...args(out));
    expect(out).toEqual([102, 202]);
  });

  it('a binding written before the host supplies it holds the value', () => {
    const m = storageModule(WRITTEN_FIRST);
    const out = [0];
    compileModule(m).fns['f']!(...args(out));
    expect(out).toEqual([7]);
  });
});

describe('namePlace', () => {
  const missing = (name: string) => new Error(`unbound ${name}`);

  it('finds a local, then a module variable, then a binding', () => {
    const env = new Map<string, CpuValue>([['a', 1]]);
    const vars = { a: 2, b: 3 };
    const bindings = { c: 4 };
    const read = (n: string) => namePlace(n, env, vars, bindings, missing).get();
    expect([read('a'), read('b'), read('c')]).toEqual([1, 3, 4]);
  });

  it('writes a binding the host has not supplied into the bindings, never a new local', () => {
    const env = new Map<string, CpuValue>();
    const bindings: Record<string, CpuValue> = {};
    const place = namePlace('g', env, {}, bindings, missing);
    expect(() => place.get()).toThrow('unbound g');
    place.set(5);
    expect(bindings).toEqual({ g: 5 });
    expect(env.size).toBe(0);
  });
});
