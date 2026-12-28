import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { emitModule } from '../../../core/backends/wgsl.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import type { CpuValue } from '../../../core/cpu-runtime.js';
import { compileModule } from '../../../core/oracle.js';
import { lowerKernel } from '../../../core/passes/kernel-lower.js';
import { proveKernels } from '../../../core/passes/parallel-loop.js';
import { runKernelPlan } from '../../../core/testing/kernel-plan.js';
import { startDebugSession } from '../../../debug/session.js';
import { bothTake } from '../../../testing/both-halves.js';
import { withSharedApi } from '../program/session.js';

type Kernel = (...args: number[][]) => unknown;

const onCpu = { allowedWarnings: ['This loop runs on the CPU', 'This function runs on the CPU'] };

const kernel = (body: string, top = ''): string =>
  `"use typeshade";\n${top}\nexport function k(a: array<f32>, out: array<f32>): void {\n  ${body}\n}\n`;

const buffers = (): number[][] => [
  [3, 1, 2],
  [0, 0, 0, 0],
];

function written(run: (args: number[][]) => unknown): number[] {
  const args = buffers();
  run(args);
  return args[1]!;
}

function asJavaScript(source: string): number[] {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: { k?: Kernel } = {};
  new Function('exports', 'f32', js)(exports, Math.fround);
  return written((args) => exports.k!(...args));
}

function stepped(module: Parameters<typeof startDebugSession>[0]): number[] {
  return written((args) => {
    const session = startDebugSession(module, 'k', args);
    for (let step = 0; step < 500 && !session.done; step++) session.stepIn();
    expect(session.done).toBe(true);
  });
}

function onWgsl(module: Parameters<typeof proveKernels>[0]): readonly CpuValue[] | undefined {
  const proof = proveKernels(module).find((p) => p.fn === 'k')!;
  const plan = lowerKernel(
    module.funcs.find((f) => f.name === 'k')!,
    module,
    proof,
  );
  if ('noGpu' in plan) return undefined;
  expect(emitModule(plan.module)).toContain('fn k_loop0');
  return runKernelPlan(module, 'k', plan, buffers()).arrays;
}

const onGpu: readonly (readonly [string, string])[] = [
  [
    'the element of reduce',
    kernel(
      'const v = 5.; out[0] = a.reduce((p: f32, v: f32): f32 => { v = v * 2.; return p + v; }, 0.) + v;',
    ),
  ],
  [
    'the element of forEach',
    kernel('const v = 5.; a.forEach((v, i) => { v = v * 2.; out[i] = v; }); out[3] = v;'),
  ],
  [
    'the element of every',
    kernel(
      'const v = 5.; const r = a.every((v) => { v = v * 2.; return v > 5.; }); out[0] = r ? v : 1.;',
    ),
  ],
  [
    'the element of some',
    kernel(
      'const v = 1.; const r = a.some((v) => { v = v * 2.; return v > 5.; }); out[0] = r ? 7. : v;',
    ),
  ],
  [
    'the element of findIndex',
    kernel('const v = 5.; out[0] = f32(a.findIndex((v) => { v = v * 2.; return v < 4.; })) + v;'),
  ],
  [
    'the element of findLastIndex',
    kernel(
      'const v = 5.; out[0] = f32(a.findLastIndex((v) => { v = v * 2.; return v > 5.; })) + v;',
    ),
  ],
  [
    'a parameter that a function of the callback writes',
    kernel(
      'const v = 5.; a.forEach((v, i) => { const add = (): void => { v += 1.; }; add(); add(); out[i] = v; }); out[3] = v;',
    ),
  ],
  [
    'the element, beside a captured variable that it adds to',
    kernel('let q = 6.; a.forEach((v) => { v += 1.; q += v; }); out[0] = q;'),
  ],
  [
    'the elements of a method in a method',
    kernel(
      'const v = 6.; a.forEach((v, i) => { v += 1.; out[i] = a.reduce((p, v) => { v = v * 2.; return p + v; }, 0.) + v; }); out[3] = v;',
    ),
  ],
];

const indexes: readonly (readonly [string, string])[] = [
  ['reduce', 'out[0] = a.reduce((p, v, i) => { i += 1; return p + v * f32(i); }, 0.) + f32(i);'],
  ['some', 'out[0] = a.some((v, i) => { i += 1; return i > 3; }) ? 1. : 2.;'],
  ['every', 'out[0] = a.every((v, i) => { i += 1; return i < 4; }) ? 1. : 2.;'],
  ['findIndex', 'out[0] = f32(a.findIndex((v, i) => { i += 1; return i === 2; }));'],
  ['findLastIndex', 'out[0] = f32(a.findLastIndex((v, i) => { i += 1; return i < 3; }));'],
];

const beside: readonly (readonly [string, string])[] = [
  [
    'an element with the name of a module variable that a function in the callback reads',
    kernel(
      'a.forEach((G, i) => { out[i] = a.reduce(m, G); });',
      'let G = 7.;\nfunction m(p: f32, v: f32): f32 { return p + v + G; }',
    ),
  ],
  [
    'an element that is assigned, with the name of such a variable',
    kernel(
      'a.forEach((G, i) => { G += 1.; out[i] = a.reduce(m, 0.) + G; });',
      'let G = 7.;\nfunction m(p: f32, v: f32): f32 { p += v + G; return p; }',
    ),
  ],
];

const inOrder: readonly (readonly [string, string])[] = [
  [
    'the accumulator of reduce',
    kernel(
      'const y = 6.; out[0] = a.reduce((y: f32, t: f32): f32 => { y = y + t; return y; }, 0.) + y;',
    ),
  ],
  [
    'an accumulator that no outer name has',
    kernel('out[0] = a.reduce((y: f32, t: f32): f32 => { y = y + t; return y; }, 0.);'),
  ],
  [
    'an accumulator with the name of a module variable',
    kernel(
      'out[0] = a.reduce((y: f32, t: f32): f32 => { y = y + t; return y; }, 0.) + y;',
      'let y = 6.;',
    ),
  ],
  [
    'both parameters of reduce',
    kernel(
      'const v = 5.; const p = 1.; out[0] = a.reduce((p: f32, v: f32): f32 => { v *= 2.; p += v; return p; }, 0.) + v + p;',
    ),
  ],
  [
    'an accumulator that is read before the write',
    kernel(
      'const red = (s: f32, v: f32): f32 => { let t = s; s += v; return s + t; }; out[0] = a.reduce(red, 0.);',
    ),
  ],
  [
    'the index of forEach',
    kernel('const i = 9.; a.forEach((v, i) => { i += 1; out[i] = v; }); out[0] = i;'),
  ],
  [
    'a parameter of a function of the file, called beside the method',
    kernel(
      'const y = 6.; out[0] = a.reduce(add, 0.) + y; out[1] = add(1., 2.);',
      'function add(y: f32, t: f32): f32 { y = y + t; return y; }',
    ),
  ],
  [
    'a parameter in a branch and in a loop',
    kernel(
      'const y = 5.; out[0] = a.reduce((y: f32, t: f32): f32 => { if (t > 1.) { for (let j: i32 = 0; j < 2; j++) { y += t; } } return y; }, 0.) + y;',
    ),
  ],
  [
    'a parameter that a block of the callback declares again',
    kernel(
      'const y = 6.; out[0] = a.reduce((y: f32, t: f32): f32 => { y = y + t; { let y = 3.; y += 1.; t += y; } return y + t; }, 0.) + y;',
    ),
  ],
];

describe('a function that a kernel writes into its loop and that assigns its own parameter (issue #3303)', () => {
  for (const [gpu, cases] of [
    [true, onGpu],
    [false, inOrder],
  ] as const)
    for (const [form, source] of cases) {
      it(`gives ${form} the value TypeScript gives, on every tier`, () => {
        const { module } = bothTake(source, onCpu).result;
        const want = asJavaScript(source);
        for (const make of [compileModule, compileModuleJs])
          expect(written((args) => (make(module!).fns.k as Kernel)(...args))).toEqual(want);
        expect(stepped(module!)).toEqual(want);
        expect(onWgsl(module!)?.[1]).toEqual(gpu ? want : undefined);
      });
    }

  for (const [form, source] of [
    ...beside,
    ...indexes.map(
      ([method, body]) => [`the index of ${method}`, kernel(`const i: i32 = 7; ${body}`)] as const,
    ),
  ]) {
    it(`gives ${form} the value TypeScript gives`, () => {
      const { module } = bothTake(source, onCpu).result;
      const want = asJavaScript(source);
      for (const make of [compileModule, compileModuleJs])
        expect(written((args) => (make(module!).fns.k as Kernel)(...args))).toEqual(want);
      expect(stepped(module!)).toEqual(want);
    });
  }

  it('keeps the element of the array when the function assigns the parameter', () => {
    const source = kernel('a.forEach((v, i) => { v = 0.; out[i] = a[i] + v; });');
    expect(asJavaScript(source)).toEqual([3, 1, 2, 0]);
    const { module } = bothTake(source, onCpu).result;
    expect(written((args) => (compileModule(module!).fns.k as Kernel)(...args))).toEqual([
      3, 1, 2, 0,
    ]);
  });
});
