// Verifies: Rule 3.2, Rule 6.5 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { optimizeAt } from '../../../core/passes/opt/optimize.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (body: string, more = ''): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
const n: override<u32> = 2;
let w: workgroup<array<f32, n>>;
${more}
@compute([1]) export function main(): void {
  ${body}
}
`;
const FILL = 'for (let k: u32 = 0; k < n; k++) { w[k] = f32(k) + 1.; } ';

type Values = readonly [atDefault: number, atFive: number, atOne: number];

const runs = (source: string): { readonly wgsl: string; readonly values: Set<string> } => {
  const { module, wgsl } = bothTake(source).result;
  const values = new Set<string>();
  for (const make of [compileModule, compileModuleJs]) {
    for (const level of ['O0', 'O2'] as const) {
      const at = [undefined, 5, 1].map((size) => {
        const cpu = make(
          optimizeAt(module, level),
          size === undefined ? {} : { overrides: { n: size } },
        );
        const out = [0, 0];
        cpu.setBinding('out', out);
        cpu.dispatch('main', 1);
        return out[0];
      });
      values.add(JSON.stringify(at));
    }
  }
  return { wgsl: wgsl!, values };
};

describe('the length of a workgroup array that an override sizes', () => {
  const forms: readonly [string, string, Values, string?][] = [
    ['as a value', 'out[0] = f32(w.length);', [2, 5, 1]],
    [
      'in a function',
      'out[0] = f32(len());',
      [2, 5, 1],
      'function len(): i32 { return w.length; }',
    ],
    ['in a condition', 'out[0] = w.length > 3 ? 1. : 2.;', [2, 1, 2]],
    ['as a declared u32', 'const m: u32 = w.length; out[0] = f32(m);', [2, 5, 1]],
    [
      'as an element of a u32 array',
      'const m: array<u32, 2> = [w.length, 1]; out[0] = f32(m[0]);',
      [2, 5, 1],
    ],
    ['added to a u32', 'let m: u32 = 1; m += w.length; out[0] = f32(m);', [3, 6, 2]],
    ['in the bits of a u32', 'let m: u32 = 8; m |= w.length; out[0] = f32(m);', [10, 13, 9]],
    ['in arithmetic with a u32', 'const k: u32 = 3; out[0] = f32(k * (w.length - 1));', [3, 12, 0]],
    ['added to an f32', 'out[0] += w.length;', [2, 5, 1]],
    ['as an index', `${FILL}out[0] = w[w.length - 1];`, [2, 5, 1]],
    ['in a for loop', `${FILL}for (let i = 0; i < w.length; i++) { out[0] += w[i]; }`, [3, 15, 1]],
    [
      'in a loop down',
      `${FILL}for (let i = w.length - 1; i >= 0; i--) { out[0] = out[0] * 10. + w[i]; }`,
      [21, 54321, 1],
    ],
    ['in for-of', `${FILL}for (const x of w) { out[0] += x; }`, [3, 15, 1]],
    [
      'through another name',
      `${FILL}const m = w; for (const x of m) { out[0] += x; } out[0] += f32(m.length);`,
      [5, 20, 2],
    ],
    [
      'in forEach',
      `${FILL}let s = 0.; w.forEach((x, i) => { s += x * f32(i); }); out[0] = s;`,
      [2, 40, 0],
    ],
    ['in reduce', `${FILL}out[0] = w.reduce((a, b) => a + b, 0.);`, [3, 15, 1]],
    ['in reduce with no start', `${FILL}out[0] = w.reduce((a, b) => a * 2. + b);`, [4, 57, 1]],
    ['in some', `${FILL}out[0] = w.some((x) => x > 3.) ? 1. : 0.;`, [0, 1, 0]],
    ['in every', `${FILL}out[0] = w.every((x) => x < 3.) ? 1. : 0.;`, [1, 0, 1]],
    ['in findIndex', `${FILL}out[0] = f32(w.findIndex((x) => x > 3.));`, [-1, 3, -1]],
    ['in findLastIndex', `${FILL}out[0] = f32(w.findLastIndex((x) => x > 0.));`, [1, 4, 0]],
    ['in fill', 'w.fill(4.); for (const x of w) { out[0] += x; }', [8, 20, 4]],
    ['in indexOf', `${FILL}out[0] = f32(w.indexOf(4.));`, [-1, 3, -1]],
    ['in includes', `${FILL}out[0] = w.includes(4.) ? 1. : 0.;`, [0, 1, 0]],
    ['in max', `${FILL}out[0] = max(w);`, [2, 5, 1]],
    ['in min', `${FILL}out[0] = min(w);`, [1, 1, 1]],
    [
      'beside a local of the name of the override',
      '{ const n = 7; out[0] = f32(w.length) + f32(n); }',
      [9, 12, 8],
    ],
  ];
  for (const [name, body, values, more] of forms)
    it(`is the value of the pipeline ${name}`, () => {
      const got = runs(program(body, more));
      expect([...got.values]).toEqual([JSON.stringify(values)]);
      expect(got.wgsl).toContain('override n: u32 = 2u;');
    });

  it('is the name of the override in the WGSL', () => {
    expect(runs(program('out[0] = f32(w.length);')).wgsl).toContain('out[0] = f32(i32(n));');
    expect(runs(program(`${FILL}for (const x of w) { out[0] += x; }`)).wgsl).toContain('< n)');
  });

  it('is the value of an i32 override', () => {
    const source = program('out[0] = f32(w.length);').replace('override<u32>', 'override<i32>');
    const got = runs(source);
    expect([...got.values]).toEqual(['[2,5,1]']);
    expect(got.wgsl).toContain('out[0] = f32(n);');
  });

  it('is no u32 where the difference may be below 0', () => {
    const mismatch = (operation: string, first: string, other: string): string =>
      `Type mismatch: cannot ${operation} — WGSL has no implicit integer conversion. Cast one ` +
      `side: ${first}(…) or ${other}(…), e.g. a + ${first}(b).`;
    bothRefuse(
      program('const k: u32 = 1; out[0] = k > w.length - 3 ? 1. : 0.;'),
      'TS8003',
      mismatch('compare u32 and i32', 'u32', 'i32'),
    );
    bothRefuse(
      program('const k: u32 = 4; out[0] = f32((w.length - 3) % k);'),
      'TS8003',
      mismatch('% i32 and u32', 'i32', 'u32'),
    );
    const loop = 'for (let i: u32 = 0; i < w.length - 1; i++) { out[0] += 1.; }';
    expect([...runs(program(loop)).values]).toEqual(['[1,4,0]']);
  });

  it('is the override in a function whose parameter has the name of the override', () => {
    const more = `function g(n: f32): f32 {
  let s = 0.;
  for (let i = 0; i < 3; i++) { s += n + f32(w.length); }
  for (const x of w) { s += x; }
  return s;
}`;
    const got = runs(program('w.fill(1.); out[0] = g(10.);', more));
    expect([...got.values]).toEqual(['[38,50,34]']);
    expect(got.wgsl).toContain('fn g(n_: f32)');
    expect(got.wgsl).toContain('(n_ + f32(i32(n)))');
  });

  it('is the override in an entry whose parameter has the name of the override', () => {
    const source = program('out[n] = f32(w.length);').replace(
      'main()',
      'main(n: builtin<"local_invocation_index">)',
    );
    const got = runs(source);
    expect([...got.values]).toEqual(['[2,5,1]']);
    expect(got.wgsl).toContain('@builtin(local_invocation_index) n_: u32');
    expect(got.wgsl).toContain('out[n_] = f32(i32(n));');
  });

  it('stays a number where the type writes one', () => {
    const source = program('out[0] = f32(fixed.length);', 'let fixed: workgroup<array<f32, 3>>;');
    expect(runs(source).wgsl).toContain('out[0] = 3.0;');
  });

  it('is no constant', () => {
    bothRefuse(
      program('switch (i32(n)) { case w.length: { out[0] = 1.; break; } default: { } }'),
      'TS8017',
      'switch case must be an integer constant: a literal or a module const.',
    );
    const made = 'Array.from({ length: w.length }, (_, i) => f32(i))';
    bothRefuse(
      program(`const a = ${made}; out[0] = a[0];`),
      'TS8099',
      `"${made}" takes its length from "w.length", which is no constant, and an array whose ` +
        `length is known only when the shader runs is not supported yet here. Write a constant ` +
        `length: an integer literal or a module constant.`,
    );
    bothRefuse(
      program('out[0] = max(n > 3 ? w : v);', 'let v: workgroup<array<f32, n>>;'),
      'TS8003',
      `max(xs) of array<f32, n>, whose length is an override, takes a workgroup variable by its ` +
        `name. Take it of each array, and choose between the results.`,
    );
  });

  it('is no length of a new array', () => {
    bothRefuse(
      program(`const z = zip(w, w, (a, b) => a + b); out[0] = z[0];`),
      'TS8003',
      'zip builds an array of the length of its two, and array<f32, n> takes its length from an ' +
        'override: write a loop that stores each value.',
    );
    bothRefuse(
      program(`${FILL}const m = w.map((x) => x * 2.); out[0] = m[0];`),
      'TS8099',
      `"w.map" would build an array as long as "w", whose length is the override "n", and only a ` +
        `workgroup variable holds an array of such a length. Run "w.forEach(…)" instead and ` +
        `store each value into one, or into a storage binding.`,
    );
  });
});
