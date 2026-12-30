// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { lowered } from '../../../testing/kernel-lower-refusal-helpers.js';
import { emitGlslModule } from '../../backends/glsl.js';
import { emitModule } from '../../backends/wgsl.js';
import { lowerKernel, lowerKernelGl, type KernelPlan } from '../kernel-lower.js';
import { proveKernels } from '../parallel-loop.js';

const MAP = `export function k(xs: array<f32>, out: array<f32>) {
  for (let i: u32 = 0; i < xs.length; i++) { out[i] = xs[i]; }
}`;
const REDUCE = `export function k(xs: array<f32>, sums: array<f32>) {
  let t = 0.;
  for (let i: u32 = 0; i < xs.length; i++) { t += xs[i]; }
  sums[0] = t;
}`;
const PUSH = `export function k(xs: array<f32>, out: array<f32>) {
  for (let i: u32 = 0; i < xs.length; i++) { out.push(xs[i]); }
  for (let j: u32 = 0; j < xs.length; j++) { out.push(xs[j]); }
}`;
const DEVICE = `export function k(c: array<u32>, o2: array<f32>) {
  for (let j: u32 = 0; j < c[0]; j++) { o2[j] = 1.; }
}`;
const STORES = `export function k(xs: array<f32>, out: array<f32>, sums: array<f32>) {
  let t = 0.;
  for (let i: u32 = 0; i < xs.length; i++) { out[i] = xs[i]; t += xs[i]; }
  sums[0] = t;
}`;
const MAPPED = `export function k(xs: array<u32>, m: Map<u32, f32>, out: array<f32>) {
  for (let i: u32 = 0; i < xs.length; i++) { out[i] = m.has(xs[i]) ? m.get(xs[i])! : 0.; }
}`;

const TAIL = `export function k(xs: array<f32>): f32 {
  let t = 0.;
  for (let i: u32 = 0; i < xs.length; i++) { t += xs[i]; }
  return t * 2.;
}`;
const TEXEL = `export function k(dst: texture_storage_2d<"r32float", "write">, w: u32, h: u32) {
  for (let i: u32 = 0; i < w * h; i++) { textureStore(dst, vec2u(i % w, i / w), vec4(1.0)); }
}`;
const STRIDE = `export function k(xs: array<f32>, o2: array<f32>, s: u32) {
  for (let j: u32 = 0; j < xs.length; j++) { o2[j * s + 1] = 1.; }
}`;
const ROW = `export function k(o2: array<f32>, w: u32) {
  for (let j: u32 = 0; j < w; j++) { for (let x: u32 = 0; x < w; x++) { o2[j * w + x] = 1.; } }
}`;
const GUARD = `export function k(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < 8; i++) { let v = 0.; if (i < 4) { v = xs[i]; } out[i] = v; }
}`;
const CLOSURE = `export function k(xs: array<u32>, m: Map<u32, f32>, out: array<f32>) {
  for (let i: u32 = 0; i < xs.length; i++) {
    const look = (key: u32): f32 => (m.has(key) ? m.get(key)! : 0.);
    out[i] = look(xs[i]);
  }
}`;

function planOf(source: string): KernelPlan {
  const { plan } = lowered(source);
  if ('noGpu' in plan) throw new Error(plan.noGpu);
  return plan;
}

function topLevel(wgsl: string): string[] {
  const declared = /^(?:@[^\n]*?\s)?(?:var(?:<[^>]*>)?|fn|struct|const|override)\s+(\w+)/gm;
  return [...wgsl.matchAll(declared)].map((m) => m[1]!);
}

function twice(module: KernelPlan['module']): string[] {
  const all = [...module.bindings, ...(module.vars ?? []), ...module.structs, ...module.funcs].map(
    (d) => d.name,
  );
  return all.filter((name, i) => all.indexOf(name) !== i);
}

function glOf(source: string) {
  const m = bothTake(`"use typeshade";\n${source}`).result.module;
  const f = m.funcs[m.funcs.length - 1]!;
  const gl = lowerKernelGl(f, m, proveKernels(m)[0]!);
  if ('noWebgl2' in gl) throw new Error(gl.noWebgl2);
  return gl;
}

function madeIn(source: string): string[] {
  const own = new Set(source.match(/\w+/g));
  const plan = planOf(source);
  const module = plan.module;
  const names = [
    ...topLevel(emitModule(module)),
    ...module.funcs.map((f) => f.name),
    ...module.structs.map((s) => s.name),
    ...plan.ranges.map((f) => f.name),
  ];
  return [...new Set(names)].filter((name) => !own.has(name));
}

describe('a name the kernel lowering makes gives way to a name of the author (#3538)', () => {
  it.each([
    ['a map loop', MAP],
    ['a reduction with a store after it', REDUCE],
    ['two loops that push onto one list', PUSH],
    ['a loop whose trip count an array holds', DEVICE],
    ['a loop that reads a Map', MAPPED],
    ['a reduction whose result the call computes', TAIL],
    ['a loop that stores a texture', TEXEL],
    ['a write at a stride', STRIDE],
    ['a write at a row and a column', ROW],
    ['a read under a guard on the counter', GUARD],
    ['a closure that reads a Map', CLOSURE],
  ])('%s', (_label, source) => {
    const names = madeIn(source);
    expect(names.length).toBeGreaterThanOrEqual(3);
    for (const name of names) {
      const plan = planOf(`function ${name}(a: u32): u32 { return a; }\n${source}`);
      expect([name, twice(plan.module)]).toEqual([name, []]);
      expect([name, plan.ranges.some((f) => f.name === name)]).toEqual([name, false]);
    }
  });

  it('gives a copy of a closure a name no function of the author has', () => {
    const copy = planOf(CLOSURE).module.funcs.find(
      (f) => !CLOSURE.includes(f.name) && /_m$/.test(f.name),
    )!.name;
    const plan = planOf(`function ${copy}(a: u32): u32 { return a; }\n${CLOSURE}`);
    expect(twice(plan.module)).toEqual([]);
  });

  it.each([
    ['scale$', 'k'],
    ['$scale', 'k'],
    ['_', 'k'],
    ['__scale', 'k'],
  ])('spells the names of the kernel %s as the WGSL declares them', (name) => {
    for (const source of [MAP, REDUCE, PUSH, DEVICE]) {
      const halves = bothTake(
        `"use typeshade";\n${source.replace('function k(', () => `function ${name}(`)}`,
      );
      const m = halves.result.module;
      const plan = lowerKernel(
        m.funcs.find((f) => f.name === name)!,
        m,
        proveKernels(m)[0]!,
      );
      if ('noGpu' in plan) throw new Error(plan.noGpu);
      const wgsl = emitModule(plan.module);
      const named = [
        ...plan.module.bindings,
        ...(plan.module.vars ?? []),
        ...plan.module.structs,
        ...plan.module.funcs.filter((f) =>
          plan.loops.some((l) => f.name === l.entry || f.name === l.reduce?.entry),
        ),
      ].map((d) => d.name);
      expect(named.length).toBeGreaterThanOrEqual(3);
      const respelled = named.filter(
        (n) =>
          !new RegExp(`(?:fn|struct|var(?:<[^>]*>)?) ${n.replace(/\$/g, '\\$')}\\b`).test(wgsl),
      );
      expect([source, respelled]).toEqual([source, []]);
    }
  });

  it('keeps the name of an array parameter, and renames the uniform beside it', () => {
    const plan = planOf(
      `export function scale(scale_args: array<f32>, out: array<f32>, s: f32) {
  for (let i: u32 = 0; i < scale_args.length; i++) { out[i] = scale_args[i] * s; }
}`.replace(/scale\(/, 'k('),
    );
    expect(plan.module.bindings.map((b) => b.name)).toEqual(['k_args', 'scale_args', 'out']);
    const same = planOf(MAP.replace(/xs/g, 'k_args'));
    expect([same.argsBinding, same.argsStruct]).toEqual(['k_args_', 'k_Args']);
    expect(same.module.bindings.map((b) => b.name)).toEqual(['k_args_', 'k_args', 'out']);
  });

  it('keeps the module name of the author for the uniform, the word and the trip buffers', () => {
    expect(planOf(`const k_args: f32 = 2.;\n${MAP}`).argsBinding).toBe('k_args_');
    expect(planOf(`function k_Args(): u32 { return 0; }\n${MAP}`).argsStruct).toBe('k_Args_');
    expect(planOf(`const k_len0: u32 = 1;\n${PUSH}`).words?.[0]?.binding).toBe('k_len0_');
    expect(planOf(`const k_trips: u32 = 1;\nconst k_tripsIn: u32 = 2;\n${DEVICE}`).trips).toEqual({
      write: 'k_trips_',
      read: 'k_tripsIn_',
    });
  });

  it('gives a reduction named like an entry its own binding', () => {
    for (const name of ['fold', 'iteration', 'Sums']) {
      expect([name, twice(planOf(REDUCE.replace(/\bt\b/g, name)).module)]).toEqual([name, []]);
    }
  });

  it.each([
    [
      'an array named like the local that holds a run of the sums',
      STORES.replace(/xs/g, '_ran'),
      'k_loop0_iteration_into(&_ran_,',
    ],
    [
      'a local named like a local of the entry that stores after the loops',
      REDUCE.replace('let t = 0.;', 'let t = 0.; let _f0_t = 0.;').replace(
        'sums[0] = t;',
        'sums[0] = t + _f0_t;',
      ),
      'var _f0_t_:f32',
    ],
    [
      'a local named like a local of the range entry',
      DEVICE.replace('o2[j] = 1.;', 'const _rn = 1.; o2[j] = _rn;'),
      'var _rn_:u32',
    ],
  ])('keeps %s', (_label, source, text) => {
    const wgsl = emitModule(planOf(source).module);
    expect(wgsl.replace(/\s*([=:(])\s*/g, '$1')).toContain(text.replace(/\s*([=:(])\s*/g, '$1'));
  });

  it.each(['_sg', '_acc'])(
    'keeps the binding of a kernel named %s off the locals of its subgroup fold',
    (name) => {
      const halves = bothTake(`"use typeshade";
export function ${name}(xs: array<u32>, sums: array<u32>) {
  let t: u32 = 0;
  let loop0_t: u32 = 0;
  for (let i: u32 = 0; i < xs.length; i++) { t += xs[i]; loop0_t += xs[i] * 2; }
  sums[0] = t;
  sums[1] = loop0_t;
}`);
      const m = halves.result.module;
      const plan = lowerKernel(m.funcs[0]!, m, proveKernels(m)[0]!);
      if ('noGpu' in plan) throw new Error(plan.noGpu);
      const wgsl = emitModule(plan.subgroupModule!);
      expect(wgsl).toContain(`var<storage, read_write> ${name}_loop0_t:`);
      expect(wgsl).not.toMatch(new RegExp(`(?:let|var) ${name}_loop0_t\\b`));
    },
  );

  it('keeps a local named like a local of the subgroup scatter', () => {
    const plan = planOf(`export function k(xs: array<u32>, h: array<u32>) {
  for (let i: u32 = 0; i < xs.length; i++) { const _sgv0 = xs[i] % 4; h[_sgv0] += u32(1); }
}`);
    expect(emitModule(plan.subgroupModule!)).toContain('_sgv0_');
  });

  it('names no array binding like the f64 guard of a kernel that uses f64', () => {
    const plan = planOf(`export function k(_fp64: array<f32>, out: array<f32>) {
  for (let i: u32 = 0; i < _fp64.length; i++) { out[i] = f32(f64(_fp64[i]) * f64(2.)); }
}`);
    expect(plan.bindingNames.get('_fp64')).toBe('_fp64_');
  });

  it('keeps an array named _fp64 where no f64 is used', () => {
    expect(planOf(MAP.replace(/xs/g, '_fp64')).bindingNames.get('_fp64')).toBeUndefined();
  });

  it.each(['k_glargs', 'k_GlArgs', 'k_gl0'])(
    'gives a function of the author named %s its name in the WebGL2 program',
    (name) => {
      const gl = glOf(`function ${name}(a: f32): f32 { return a; }
export function k(xs: array<f32>, out: array<f32>, s: f32) {
  for (let i: u32 = 0; i < xs.length; i++) { out[i] = ${name}(xs[i]) * s; }
}`);
      expect(twice(gl.loops[0]!.module)).toEqual([]);
    },
  );

  it.each(['_fp64', '_fp64_g'])(
    'gives the scalar %s another name in the WebGL2 program of a kernel that uses f64',
    (name) => {
      const gl = glOf(`export function k(out: array<f32>, ${name}: f32) {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = f32(f64(${name}) * f64(2.)); }
}`);
      expect(gl.loops[0]!.uniforms.find((u) => u.name === name)?.glsl).not.toBeUndefined();
      expect(gl.loops[0]!.uniforms.map((u) => u.glsl)).not.toContain(name);
    },
  );

  it.each(['_fp64', '_fp64_g'])(
    'gives the sampler of an array %s another name than the guard in the WebGL2 program',
    (name) => {
      const gl = glOf(`export function k(${name}: array<f32>, out: array<f32>, s: f64) {
  for (let i: u32 = 0; i < ${name}.length; i++) { out[i] = f32(f64(${name}[i]) * s); }
}`);
      expect(gl.loops[0]!.reads.map((r) => r.param)).toEqual([name]);
      expect(gl.loops[0]!.reads.map((r) => r.name)).not.toContain(name);
      expect(emitGlslModule(gl.loops[0]!.module, 'fragment')).toMatch(
        /uniform [a-z ]*sampler2D _fp64;/,
      );
    },
  );

  it('keeps every name it made when nothing meets it', () => {
    const plan = planOf(REDUCE);
    const m = plan.module;
    expect([...m.bindings, ...(m.vars ?? []), ...m.structs].map((d) => d.name)).toEqual([
      'k_args',
      'xs',
      'sums',
      'k_loop0_t',
      'k_loop0_tree_t',
      'k_Args',
      'k_loop0_Sums',
    ]);
  });
});
