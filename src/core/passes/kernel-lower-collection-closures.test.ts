// Verifies: Rule 8.17
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../testing/both-halves.js';
import { kernelPlan, program } from '../../testing/kernel-agreement.js';
import { emitModule, emitModuleAt, lowerWgsl } from '../backends/wgsl.js';
import { compileModule, type CpuValue } from '../oracle.js';
import { lowerKernel } from './kernel-lower.js';
import { proveKernels } from './parallel-loop.js';

const kernel = (body: string, params = 'out: array<f32>, m: Map<u32, f32>', before = ''): string =>
  program(`${before}export function f(${params}) {
  for (let i: u32 = 0; i < out.length; i++) {
    ${body}
  }
}`);

const LENGTH = 5;
const mapOf = (...entries: [number, number][]): Map<number, number> => new Map(entries);
const HELD = [mapOf([1, 3], [3, 0.5]), mapOf([2, 7])];

function wordsOf(c: ReadonlyMap<number, number> | ReadonlySet<number>): {
  keys: number[];
  values: number[];
} {
  const keys = [...c.keys()].sort((a, b) => a - b);
  return {
    keys: [keys.length, ...keys],
    values: c instanceof Map ? keys.map((k) => c.get(k) as number) : [],
  };
}

function agrees(
  source: string,
  want: readonly number[],
  held: readonly (ReadonlyMap<number, number> | ReadonlySet<number>)[] = HELD.slice(0, 1),
): void {
  const m = bothTake(source).result.module;
  const cpu = new Array<number>(LENGTH).fill(0);
  compileModule(m, { precision: 'f32' }).fns['f']!(
    cpu as unknown as CpuValue,
    ...(held as unknown as CpuValue[]),
  );
  expect(cpu).toEqual([...want]);
  const { plan } = kernelPlan(m);
  for (const level of ['O0', 'O1', 'O2'] as const) {
    const module = lowerWgsl(plan.module, level);
    expect(emitModuleAt(plan.module, level), level).toContain('fn f_loop0(');
    const device = compileModule(module, { precision: 'f32' });
    const out = new Array<number>(LENGTH).fill(0);
    device.setBinding('out', out as unknown as CpuValue);
    plan.lookups?.forEach((l, i) => {
      const { keys, values } = wordsOf(held[i]!);
      device.setBinding(l.keys, keys as unknown as CpuValue);
      if (l.values !== undefined) device.setBinding(l.values, values as unknown as CpuValue);
    });
    device.setBinding(plan.argsBinding, { _start: 0, _n: LENGTH });
    device.dispatch(plan.loops[0]!.entry, [1, 1, 1]);
    expect(out, level).toEqual([...want]);
  }
}

describe('a closure of a kernel function reads a Map or a Set (issue #2665)', () => {
  it('reads has, get and size of a Map', () => {
    agrees(
      kernel(`const at = (k: u32): f32 => (m.has(k) ? m.get(k)! : -1.);
    const size = (): u32 => m.size;
    out[i] = at(i) + f32(size());`),
      [1, 5, 1, 2.5, 1],
    );
  });

  it('reads a Set in a closure and in the loop', () => {
    agrees(
      kernel(
        'const has = (k: u32): bool => s.has(k); out[i] = has(i) && s.has(1) ? 1. : 0.;',
        'out: array<f32>, s: Set<u32>',
      ),
      [0, 1, 0, 0, 1],
      [new Set([4, 1])],
    );
  });

  it('hands the Map on through nested closures', () => {
    agrees(
      kernel(`const sum = (k: u32): f32 => {
      const at = (j: u32): f32 => (m.has(j) ? m.get(j)! : 0.);
      return at(k) + at(k + 1);
    };
    out[i] = sum(i);`),
      [3, 3, 0.5, 0.5, 0],
    );
  });

  it('keeps two Maps apart in closures handed to one function', () => {
    agrees(
      kernel(
        `out[i] = scan(i, (k: u32): f32 => (m.has(k) ? m.get(k)! : 0.)) - scan(i, (k: u32): f32 => (n.has(k) ? n.get(k)! : 0.));`,
        'out: array<f32>, m: Map<u32, f32>, n: Map<u32, f32>',
        `function scan(k: u32, read: (k: u32) => f32): f32 {
  let s = 0.;
  for (let d: u32 = 0; d < 2; d++) { s += read(k + d); }
  return s;
}
`,
      ),
      [3, -4, -6.5, 0.5, 0],
      HELD,
    );
  });

  it('keeps the module of an entry valid beside such a kernel function', () => {
    const source = kernel('const has = (k: u32): bool => m.has(k); out[i] = has(i) ? 1. : 0.;');
    const entry = `declare const buf: storage<array<f32>, 'read_write'>;
@compute([64])
export function main(id: builtin<'global_invocation_id'>) { buf[id.x] = 1.; }
`;
    const wgsl = emitModule(bothTake(source + entry).result.module);
    expect(wgsl).toContain('fn main(');
    expect(wgsl).not.toContain('f_has');
  });

  it.each([
    ['s.add', 's.add(j + i);', 'out: array<f32>, s: Set<u32>'],
    ['m.set', 'm.set(j + i, 1.);', 'out: array<f32>, m: Map<u32, f32>'],
  ])('refuses %s in a closure, in both halves', (name, add, params) => {
    bothRefuse(
      kernel(
        `const g = (): void => { for (let j: u32 = 0; j < 2; j++) { ${add} } }; g(); out[i] = 1.;`,
        params,
      ),
      'TS8099',
      `"${name}" in a local function is not supported yet. Write it in a loop of the kernel ` +
        `function itself, on a line of its own.`,
    );
  });

  it('runs a loop that adds to the Set a closure reads on the CPU tier, and both halves say so', () => {
    const { result, editor } = bothHalves(
      kernel(
        'const has = (k: u32): bool => s.has(k); s.add(i); out[i] = has(2) ? 1. : 0.;',
        'out: array<f32>, s: Set<u32>',
      ),
    );
    const said =
      'This loop runs on the CPU because line 4 reads "s", a Set the loop adds to, whose entries ' +
      'depend on the iterations before. Read it after the loop, or in a later loop that does not ' +
      'add to it.';
    expect(result.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([`TS8070 ${said}`]);
    expect(editor).toEqual([`typeshade TS8070: ${said}`]);
  });
});

describe('a Map or a Set read outside the body of a loop (issues #2702 and #2735)', () => {
  const planOf = (body: string) => {
    const source = program(`export function f(out: array<f32>, s: Set<u32>) {\n${body}\n}`);
    const m = bothTake(source).result.module;
    const f = m.funcs.find((x) => x.name === 'f')!;
    return lowerKernel(
      f,
      m,
      proveKernels(m).find((p) => p.fn === 'f')!,
    );
  };
  const fill = 'for (let i: u32 = 0; i < out.length; i++) { out[i] = f32(n); }';

  it.each([
    ['directly', 's.size'],
    ['through a closure', 'size()'],
  ])('computes the range of a loop on the host when it reads the size %s', (_name, bound) => {
    const plan = planOf(
      `  const size = (): u32 => s.size;
  for (let i: u32 = 0; i < ${bound}; i++) { out[i] = s.has(i) ? 1. : 0.; }`,
    );
    if ('noGpu' in plan) throw new Error(plan.noGpu);
    expect(plan.trips).toBeUndefined();
    const range = JSON.stringify(plan.ranges[0]!.body, (k, v: unknown) =>
      k === 'declRef' ? undefined : v,
    );
    expect(range).toContain(bound === 'size()' ? '"f_size"' : '"collectionSize"');
    expect(emitModule(plan.module)).not.toContain('collectionSize');
  });

  it.each([
    ['directly', 's.size'],
    ['through a closure', 'size()'],
  ])('runs a function on the CPU tier that reads the size before its loop %s', (_name, value) => {
    expect(
      planOf(`  const size = (): u32 => s.size;\n  const n = ${value} + 1;\n  ${fill}`),
    ).toEqual({
      noGpu:
        'a statement before loop 1 reads the Set "s", and the call uploads a collection for the ' +
        'loops alone',
    });
  });

  it.each([
    [
      'its bound',
      'for (let i: u32 = 0; i < s.size; i++) { out[i] = 1.; }',
      'the range of a loop after loop 1 reads the Set "s", which that loop adds to, and the ' +
        'call computes a range before it dispatches',
    ],
    [
      'a statement before it',
      `const n = s.size; ${fill}`,
      'a statement after loop 1 reads the Set "s", which that loop adds to, and the call uploads ' +
        'a collection for the loops alone',
    ],
  ])(
    'runs a loop on the CPU tier whose Set an earlier loop adds to, read in %s',
    (_name, last, noGpu) => {
      expect(planOf(`  for (let i: u32 = 0; i < 3; i++) { s.add(i); }\n  ${last}`)).toEqual({
        noGpu,
      });
    },
  );

  it.each([
    ['directly', 's.size'],
    ['through a closure', 'size()'],
  ])('runs a loop on the CPU tier that adds to the Set its condition reads %s', (_name, bound) => {
    const { result, editor } = bothHalves(
      program(`export function f(out: array<f32>, s: Set<u32>) {
  const size = (): u32 => s.size;
  for (let i: u32 = 0; i < ${bound}; i++) { s.add((i * 3 + 1) % 7); }
}`),
    );
    const said =
      'This loop runs on the CPU because it is an open loop, a while or a for that is not ' +
      'counted, whose trip count is known only when it ends. A counted for loop runs on the GPU.';
    expect(result.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([`TS8070 ${said}`]);
    expect(editor).toEqual([`typeshade TS8070: ${said}`]);
    const m = result.module;
    const plan = lowerKernel(
      m.funcs.find((x) => x.name === 'f')!,
      m,
      proveKernels(m).find((p) => p.fn === 'f')!,
    );
    expect(plan).toHaveProperty('noGpu');
  });

  it('keeps a loop on the GPU that adds to the Set its start reads once', () => {
    expect(
      planOf('  for (let i: u32 = s.size; i < 6; i++) { s.add((i * 3 + 1) % 7); }'),
    ).not.toHaveProperty('noGpu');
  });
});
