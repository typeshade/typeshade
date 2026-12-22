// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { compileModule } from '../../core/oracle.js';
import { lowerKernel } from '../../core/passes/kernel-lower.js';
import { proveKernels } from '../../core/passes/parallel-loop.js';
import { copy, runKernelHeld, runKernelPlan } from '../../core/testing/kernel-plan.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import { bothTake } from '../../testing/both-halves.js';
import { compile } from './compile.js';
import { hostFace } from './host-face.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const HEADER = '"use typeshade";\n';
const NAMES = ['_k', '_kc', '_live', '_gid', '_nwg', '_wid', '_out', '_p', '_c'];

const SHAPES: Readonly<Record<string, (n: string) => string>> = {
  'a local before the loop': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { let ${n} = 2.; for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] + ${n}; } }`,
  'a local in the loop': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { let ${n} = a[i] * 2.; out[i] = ${n} + 1.; } }`,
  'a local that the loop assigns': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { let ${n} = 0.; ${n} += a[i]; ${n} += 1.; out[i] = ${n}; } }`,
  'the counter of the loop': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let ${n}: u32 = 0; ${n} < out.length; ${n}++) { out[${n}] = a[${n}] + 1.; } }`,
  'the counter of an inner loop': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { let s = 0.; for (let ${n}: u32 = 0; ${n} < 3; ${n}++) { s += a[(i + ${n}) % a.length]; } out[i] = s; } }`,
  'a local before two loops': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { let ${n} = 3.; for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] + ${n}; } for (let j: u32 = 0; j < out.length; j++) { out[j] = out[j] * ${n}; } }`,
  'a scalar parameter': (n) =>
    `export function k(a: array<f32>, out: array<f32>, ${n}: f32): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] + ${n}; } }`,
  'an array parameter': (n) =>
    `export function k(${n}: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = ${n}[i] + 1.; } }`,
  'a module constant': (n) =>
    `const ${n}: f32 = 2.;\nexport function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = a[i] + ${n}; } }`,
  'a helper parameter': (n) =>
    `function h(${n}: f32): f32 { let t = ${n} * 2.; return t; }\nexport function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = h(a[i]); } }`,
  'a helper local': (n) =>
    `function h(x: f32): f32 { let ${n} = x * 2.; return ${n}; }\nexport function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { out[i] = h(a[i]); } }`,
};

const PUSHING: Readonly<Record<string, (n: string) => string>> = {
  'a local of a loop that pushes': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < a.length; i++) { let ${n} = a[i] * 2.; if (${n} > 4.) { out.push(${n}); } } }`,
  'a local before a loop that pushes': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { let ${n} = 1.; for (let i: u32 = 0; i < a.length; i++) { if (a[i] > 2.) { out.push(a[i] + ${n}); } } }`,
  'the counter of a loop that pushes': (n) =>
    `export function k(a: array<f32>, out: array<f32>): void { for (let ${n}: u32 = 0; ${n} < a.length; ${n}++) { if (a[${n}] > 2.) { out.push(a[${n}]); } } }`,
  'a local of a loop that adds to a Set': (n) =>
    `export function k(a: array<u32>, seen: Set<u32>): u32 { for (let i: u32 = 0; i < a.length; i++) { let ${n} = a[i] + 1; seen.add(${n}); } return seen.size; }`,
  'the counter of a loop that adds to a Set': (n) =>
    `export function k(a: array<u32>, seen: Set<u32>): u32 { for (let ${n}: u32 = 0; ${n} < a.length; ${n}++) { seen.add(a[${n}]); } return seen.size; }`,
};

interface Tiers {
  noGpu?: string;
  noWebgl2?: string;
  gpu?: { wgsl: string };
  gl?: { loops: unknown[] };
}

function tiersOf(source: string, fuse: boolean): Tiers {
  const program = HEADER + source;
  bothTake(program);
  const face = hostFace(program, { fileName: '/app/m.shade.ts', runtime: RUNTIME, fuse });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return face.exports?.find((e) => e.kind === 'kernel')?.face as unknown as Tiers;
}

function facesOf(source: string, fuse: boolean): { wgsl: string; glLoops: number } {
  const kernel = tiersOf(source, fuse);
  expect(kernel.noGpu).toBeUndefined();
  expect(kernel.noWebgl2).toBeUndefined();
  return { wgsl: kernel.gpu!.wgsl, glLoops: kernel.gl!.loops.length };
}

describe('a name the kernel lowering adds never takes the name of an authored local (Rule 3.2, #2139)', () => {
  for (const [shape, program] of Object.entries(SHAPES)) {
    for (const fuse of [false, true]) {
      it(`${shape}${fuse ? ' on the fuse path' : ''}: the kernel keeps the WebGPU and WebGL2 tiers`, () => {
        for (const name of NAMES) {
          const { glLoops } = facesOf(program(name), fuse);
          expect(glLoops, name).toBeGreaterThan(0);
        }
      });
    }
  }

  for (const [shape, program] of Object.entries(PUSHING)) {
    for (const fuse of [false, true]) {
      it(`${shape}${fuse ? ' on the fuse path' : ''}: the kernel keeps the WebGPU tier`, () => {
        for (const name of NAMES) {
          const kernel = tiersOf(program(name), fuse);
          expect(kernel.noGpu, name).toBeUndefined();
          expect(kernel.gpu, name).toBeDefined();
        }
      });
    }
  }

  it('the authored local takes a fresh spelling and the entry keeps its own name', () => {
    const { wgsl } = facesOf(SHAPES['a local in the loop']!('_k'), false);
    expect(wgsl).toContain('let _k = (_gid.x');
    expect(wgsl).toContain('let _k_1 = ');
  });

  it('a fresh spelling skips an authored name that already has it', () => {
    const { wgsl } = facesOf(
      `export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { let _k = a[i]; let _k_1 = _k * 2.; out[i] = _k_1; } }`,
      false,
    );
    expect(wgsl).toContain('let _k_2 = ');
    expect(wgsl).toContain('let _k_1 = ');
  });
});

const VALUES: Readonly<Record<string, { source: (n: string) => string; want: number[] }>> = {
  'a local of the loop': {
    source: (n) => SHAPES['a local in the loop']!(n),
    want: [3, 5, 7, 9],
  },
  'a local before the loop': {
    source: (n) => SHAPES['a local before the loop']!(n),
    want: [3, 4, 5, 6],
  },
  'a local that the loop assigns': {
    source: (n) => SHAPES['a local that the loop assigns']!(n),
    want: [2, 3, 4, 5],
  },
  'the counter of the loop': {
    source: (n) => SHAPES['the counter of the loop']!(n),
    want: [2, 3, 4, 5],
  },
  'a reduced local': {
    source: (n) =>
      `export function k(a: array<f32>, out: array<f32>): void { let ${n}: f32 = 0.; for (let i: u32 = 0; i < a.length; i++) { ${n} += a[i]; } out[0] = ${n}; }`,
    want: [10, 0, 0, 0],
  },
};

function planOf(source: string) {
  const r = compile(HEADER + source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const f = r.module.funcs.find((x) => x.name === 'k')!;
  const plan = lowerKernel(f, r.module, proveKernels(r.module)[0]!);
  if ('noGpu' in plan) throw new Error(plan.noGpu);
  return { module: r.module, plan };
}

describe('a kernel with a local of an entry name computes its values on every tier (Rule 3.2, #2139)', () => {
  for (const [shape, { source, want }] of Object.entries(VALUES)) {
    it(`${shape}: the CPU tier and the lowered plan give the authored values`, () => {
      for (const name of NAMES) {
        const { module, plan } = planOf(source(name));
        const args: CpuValue[] = [
          [1, 2, 3, 4],
          [0, 0, 0, 0],
        ];
        const cpu = args.map(copy);
        compileModule(module, { precision: 'f32' }).fns.k!(...cpu);
        expect(cpu[1], name).toEqual(want);
        expect(runKernelPlan(module, 'k', plan, args).arrays[1], name).toEqual(want);
      }
    });
  }

  it('a local of a loop that pushes: the plan pushes what the function pushes', () => {
    for (const name of NAMES) {
      const { module, plan } = planOf(PUSHING['a local of a loop that pushes']!(name));
      const args: CpuValue[] = [
        [1, 2, 3, 4],
        [7, 7, 7, 7],
      ];
      const held = { out: { words: [0], offset: 0 } };
      expect(runKernelHeld(module, 'k', args, held).arrays[1], name).toEqual([6, 8, 7, 7]);
      expect(runKernelPlan(module, 'k', plan, args, undefined, held).arrays[1], name).toEqual([
        6, 8, 7, 7,
      ]);
    }
  });
});

describe('a declared @workgroup_size survives the respelling of a local (Rule 3.2, #2139)', () => {
  const declaredWorkgroup = (local: string): string =>
    `@workgroup_size([128]) export function k(a: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < out.length; i++) { let ${local} = a[i] * 2.; out[i] = ${local} + 1.; } }`;

  for (const local of ['_k', '_live', 'zz']) {
    for (const fuse of [false, true]) {
      it(`${local}${fuse ? ' on the fuse path' : ''}: the face and the WGSL keep 128`, () => {
        const program = HEADER + declaredWorkgroup(local);
        bothTake(program);
        const face = hostFace(program, { fileName: '/app/m.shade.ts', runtime: RUNTIME, fuse });
        expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
        const kernel = face.exports?.find((e) => e.kind === 'kernel')?.face as unknown as Tiers & {
          loops?: { wg: number }[];
        };
        expect(kernel.noGpu).toBeUndefined();
        expect(kernel.noWebgl2).toBeUndefined();
        expect(kernel.gpu!.wgsl).toContain('@workgroup_size(128)');
        expect(kernel.gpu!.wgsl).not.toContain('@workgroup_size(64)');
        expect(JSON.stringify(kernel)).toContain('"wg":128');
        expect(JSON.stringify(kernel)).not.toContain('"wg":64');
        expect(kernel.gl!.loops.length).toBeGreaterThan(0);
      });
    }
  }
});
