// Verifies: Rule 11.8, Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { bothTake } from '../../testing/both-halves.js';
import { packModule } from '../../compiler/ts/pack.js';
import { compileModule } from '../oracle.js';
import { compileModuleJs } from '../cpu-codegen.js';
import type { CpuValue } from '../cpu-runtime.js';
import { atomicFallback } from './atomic-fallback.js';
import { RESOLVE_WORKGROUP } from './atomic-fallback/names.js';

type Pair = readonly [number, number];
const value = (x: unknown): CpuValue => x as CpuValue;
const WORD = 4294967295;

const source = (fn: 'atomicStoreMax' | 'atomicStoreMin'): string => `"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
declare const ops: storage<array<vec2u>>;
@compute([1])
export function main(g: builtin<"global_invocation_id">): void {
  ${fn}(vis[g.x % 2], ops[g.x]);
}
`;

const key = (p: Pair): bigint => (BigInt(p[1]) << 32n) | BigInt(p[0]);
const fold = (fn: 'atomicStoreMax' | 'atomicStoreMin', start: Pair, ops: readonly Pair[]): Pair => {
  let best = start;
  for (const op of ops)
    if (fn === 'atomicStoreMax' ? key(op) > key(best) : key(op) < key(best)) best = op;
  return best;
};

function fallbackModule(fn: 'atomicStoreMax' | 'atomicStoreMin') {
  const made = atomicFallback(compile(source(fn)).module);
  if ('none' in made) throw new Error(made.none);
  return made;
}

function runFallback(
  backend: typeof compileModule | typeof compileModuleJs,
  fn: 'atomicStoreMax' | 'atomicStoreMin',
  start: readonly [Pair, Pair],
  ops: readonly Pair[],
  order: readonly number[],
): Pair[] {
  const made = fallbackModule(fn);
  const vis = start.map((p) => [p[0], p[1]]);
  const log = { count: 0, data: new Array<number>(8 + ops.length * 4).fill(0) };
  const cm = backend(made.module);
  cm.setBinding('vis', value(vis));
  cm.setBinding('ops', value(ops.map((p) => [p[0], p[1]])));
  cm.setBinding('_atomicLog', value(log));
  for (const g of order) cm.fns['main']!([g, 0, 0]);
  for (let g = 0; g < RESOLVE_WORKGROUP; g++) cm.fns['main__resolve']!([g, 0, 0], [1, 1, 1]);
  return vis.map((p) => [p[0]!, p[1]!] as Pair);
}

const TABLE: readonly (readonly [string, Pair, Pair])[] = [
  ['high words differ, low words equal', [5, 1], [5, 2]],
  ['high words differ, low words equal, reversed', [5, 2], [5, 1]],
  ['high words equal, low words differ', [1, 7], [2, 7]],
  ['high words equal, low words differ, reversed', [2, 7], [1, 7]],
  ['the larger high word has the smaller low word', [WORD, 1], [0, 2]],
  ['the smaller high word has the larger low word', [0, 2], [WORD, 1]],
  ['equal words', [9, 9], [9, 9]],
  ['zero and the largest value', [0, 0], [WORD, WORD]],
  ['the largest value and zero', [WORD, WORD], [0, 0]],
  ['the sign bit of each word', [0x80000000, 0], [0, 0x80000000]],
];

describe('the fallback form gives the result of the oracle (change 0194, item 6)', () => {
  for (const [backendName, backend] of [
    ['oracle', compileModule],
    ['codegen', compileModuleJs],
  ] as const)
    for (const fn of ['atomicStoreMax', 'atomicStoreMin'] as const)
      it.each(TABLE)(`${backendName} ${fn}: %s`, (_, start, operand) => {
        const ops: Pair[] = [operand, [3, 3], operand, [1, 0]];
        const got = runFallback(backend, fn, [start, start], ops, [0, 1, 2, 3]);
        expect(got[0]).toEqual(fold(fn, start, [ops[0]!, ops[2]!]));
        expect(got[1]).toEqual(fold(fn, start, [ops[1]!, ops[3]!]));
      });

  it('gives one result for every order of the invocations', () => {
    const ops: Pair[] = [
      [WORD, 1],
      [0, 2],
      [7, 2],
      [WORD, 0],
      [1, 2],
      [0, 0],
    ];
    const orders = [
      [0, 1, 2, 3, 4, 5],
      [5, 4, 3, 2, 1, 0],
      [2, 0, 4, 1, 5, 3],
    ];
    for (const fn of ['atomicStoreMax', 'atomicStoreMin'] as const) {
      const results = orders.map((o) =>
        runFallback(
          compileModule,
          fn,
          [
            [0, 0],
            [WORD, WORD],
          ],
          ops,
          o,
        ),
      );
      expect(results[1]).toEqual(results[0]);
      expect(results[2]).toEqual(results[0]);
    }
  });

  it('keeps the element that no request names', () => {
    const got = runFallback(
      compileModule,
      'atomicStoreMax',
      [
        [4, 4],
        [8, 8],
      ],
      [[1, 1]],
      [0],
    );
    expect(got).toEqual([
      [4, 4],
      [8, 8],
    ]);
  });
});

describe('the fallback module (change 0194, item 6)', () => {
  const text = (fn: 'atomicStoreMax' | 'atomicStoreMin'): string =>
    compile(source(fn), { atomicFallback: true }).wgsl!;

  it('has no enable and no atomic of two words, and the native form keeps both', () => {
    expect(text('atomicStoreMax')).not.toContain('enable');
    expect(text('atomicStoreMax')).not.toContain('atomic<vec2');
    expect(text('atomicStoreMax')).toContain('vis: array<vec2<u32>>');
    expect(compile(source('atomicStoreMax')).wgsl).toContain('enable atomic_vec2u_min_max;');
  });

  it('appends each request to a log and resolves it in one entry for each compute entry', () => {
    const wgsl = text('atomicStoreMin');
    expect(wgsl).toContain('atomicAdd(&_atomicLog.count, 1u)');
    expect(wgsl).toContain('fn main__resolve(');
    expect(wgsl.match(/@compute/g)).toHaveLength(2);
  });

  it('changes nothing in a module without the type', () => {
    const plain = `"use typeshade";\n@compute([1])\nexport function main(): void {}\n`;
    expect(compile(plain, { atomicFallback: true }).wgsl).toBe(compile(plain).wgsl);
  });

  it('is carried by the manifest beside the native form, with the schema unchanged', () => {
    const pack = packModule(compile(source('atomicStoreMax')).module);
    expect(pack.schema).toBe(5);
    expect(pack.wgsl).toContain('enable atomic_vec2u_min_max;');
    const form = pack.atomicFallback!;
    if ('none' in form) throw new Error(form.none);
    expect(form.wgsl).not.toContain('enable');
    expect(form.entries.map((e) => e.name)).toEqual(['main']);
    expect(form.log.entries['main']!.resolve.name).toBe('main__resolve');
    expect(form.log.entries['main']!.perInvocation).toBe(1);
    expect(
      packModule(compile('"use typeshade";\nexport function f(): number { return 1; }\n').module),
    ).not.toHaveProperty('atomicFallback');
  });

  it('counts the requests of one invocation: a bounded loop multiplies, a branch takes the larger arm', () => {
    const body = `"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
@compute([1])
export function main(g: builtin<"global_invocation_id">): void {
  for (let k = 0; k < 4; k++) atomicStoreMax(vis[k], vec2u(1, 2));
  if (g.x > 1) { atomicStoreMin(vis[0], vec2u(1, 2)); atomicStoreMin(vis[1], vec2u(1, 2)); }
  else atomicStoreMin(vis[2], vec2u(1, 2));
}
`;
    const made = atomicFallback(compile(body).module);
    if ('none' in made) throw new Error(made.none);
    expect(made.log.entries['main']!.perInvocation).toBe(6);
  });
});

describe('what the fallback does not support yet names its issue and no feature (change 0194, item 6)', () => {
  const refusal = (src: string): string => {
    bothTake(src, { allowedWarnings: ['Backend emit failed'] });
    const r = compile(src, { atomicFallback: true });
    return r.diagnostics.find((d) => d.category === 'error')?.message ?? '';
  };

  it('refuses a fragment entry that stores, and cites #2338', () => {
    const said = refusal(`"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
@fragment
export function shade(p: builtin<"position">): vec4f {
  atomicStoreMax(vis[0], vec2u(1, 2));
  return vec4f(1);
}
`);
    expect(said).toContain('fragment');
    expect(said).toContain('#2338');
    expect(said).not.toContain('atomic-vec2u-min-max');
  });

  it('refuses a request in a loop with no bound, and cites #2339', () => {
    const said = refusal(`"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
@compute([64])
export function main(g: builtin<"global_invocation_id">): void {
  let i = 0;
  while (i < g.x) { atomicStoreMax(vis[0], vec2u(i, 1)); i += 1; }
}
`);
    expect(said).toContain('unbounded loop');
    expect(said).toContain('#2339');
    expect(said).not.toContain('atomic-vec2u-min-max');
  });

  it('refuses a request in a helper that a loop with no bound calls', () => {
    const said = refusal(`"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
function put(i: u32): void { atomicStoreMax(vis[0], vec2u(i, 1)); }
@compute([64])
export function main(g: builtin<"global_invocation_id">): void {
  let i = 0;
  while (i < g.x) { put(i); i += 1; }
}
`);
    expect(said).toContain('#2339');
  });

  it('takes a loop with a known bound', () => {
    expect(
      refusal(
        source('atomicStoreMax').replace(
          'atomicStoreMax(',
          'for (let k = 0; k < 3; k++) atomicStoreMax(',
        ),
      ),
    ).toBe('');
  });
});
