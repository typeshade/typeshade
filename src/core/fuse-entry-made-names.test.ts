// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { hostFace } from '../compiler/ts/host-face.js';
import { bothTake } from '../testing/both-halves.js';
import { emitModule } from './backends/wgsl.js';
import { fusedFor } from './fuse-entry.js';
import type { KernelFace } from './host-kernel.js';

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');

function kernel(source: string, fileName: string, name: string): KernelFace {
  const program = `"use typeshade";\n${source}`;
  bothTake(program);
  const face = hostFace(program, { fileName, runtime: RUNTIME, fuse: true });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const found = face.exports!.find((e) => e.kind === 'kernel' && e.name === name);
  return (found as { face: KernelFace }).face;
}

const total = kernel(
  `export function total(xs: array<f32>): f32 {
  let t = 0.;
  for (let i: u32 = 0; i < xs.length; i++) { t += xs[i]; }
  return t;
}`,
  '/app/total.shade.ts',
  'total',
);

const group = (declaration: string, use: string) =>
  fusedFor([
    {
      k: kernel(
        `${declaration}
export function twice(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = ${use}; }
}`,
        '/app/twice.shade.ts',
        'twice',
      ),
      slots: [0, 1],
    },
    { k: total, slots: [0] },
  ]);

describe('a fused group with a name of one file that a made name of another has (#3538)', () => {
  it('renames a helper named like the partials of the reduction', () => {
    const name = total.gpu!.loops[0]!.reduce!.vars[0]!.binding.name;
    expect(name).toBe('total_loop0_t');
    const fused = group(`function ${name}(a: f32): f32 { return a * 2.; }`, `${name}(x[i])`);
    if ('none' in fused) throw new Error(fused.none);
    const module = fused.module;
    const declared = [...module.funcs, ...module.bindings].map((d) => d.name);
    expect(declared.filter((n) => n === name)).toEqual([name]);
    expect(() => emitModule(module)).not.toThrow();
  });

  it('keeps a module constant of that name beside the partials', () => {
    const fused = group('const total_loop0_t: f32 = 2.;', 'x[i] * total_loop0_t');
    if ('none' in fused) throw new Error(fused.none);
    const text = emitModule(fused.module);
    expect(text).toContain('const total_loop0_t: f32 = 2.0;');
    expect(text).toContain('var<storage, read_write> total_loop0_t_: array<f32>;');
  });
});

describe('a fused group whose files declare one name in two ways (#3538)', () => {
  const scaled = (declaration: string, use: string) =>
    kernel(
      `${declaration}
export function scaled(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = x[i] * ${use}; }
}`,
      '/app/scaled.shade.ts',
      'scaled',
    );
  const offset = (declaration: string, use: string) =>
    kernel(
      `${declaration}
export function offset(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = x[i] - ${use}; }
}`,
      '/app/offset.shade.ts',
      'offset',
    );
  const gain = scaled('const Gain: f32 = 1.5;', 'Gain');

  it('fuses a constant and a class of one name', () => {
    const fused = fusedFor([
      { k: gain, slots: [0, 1] },
      {
        k: offset('class Gain { w: f32; constructor() { this.w = 3.; } }', 'new Gain().w'),
        slots: [2, 0],
      },
    ]);
    if ('none' in fused) throw new Error(fused.none);
    const text = emitModule(fused.module);
    expect(text).toContain('const Gain: f32 = 1.5;');
    expect(text).not.toContain('struct Gain {');
  });

  it.each([
    ['a module variable', 'let Gain: f32 = 2.;', '3.'],
    ['an override', 'declare const Gain: override<f32>;', 'Gain'],
  ])('does not fuse a constant and %s of one name', (_what, declaration, use) => {
    const fused = fusedFor([
      { k: gain, slots: [0, 1] },
      { k: offset(declaration, use), slots: [2, 0] },
    ]);
    expect(fused).toEqual({ none: 'two calls of the group declare "Gain"' });
  });
});

describe('a fused group with an array named like a local of the reduction (#3538)', () => {
  it.each(['_sums', '_v_t'])('reads the array %s, and not the local', (name) => {
    const reducing = kernel(
      `export function total(${name}: array<f32>): f32 {
  let t = 0.;
  for (let i: u32 = 0; i < ${name}.length; i++) { t += ${name}[i]; }
  return t;
}`,
      '/app/total.shade.ts',
      'total',
    );
    const copy = kernel(
      `export function twice(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { out[i] = x[i] * 2.; }
}`,
      '/app/twice.shade.ts',
      'twice',
    );
    const fused = fusedFor([
      { k: copy, slots: [0, 1] },
      { k: reducing, slots: [0] },
    ]);
    if ('none' in fused) throw new Error(fused.none);
    const local = name === '_sums' ? '_sums_' : '_v_t_';
    expect(emitModule(fused.module)).toContain(`var ${local}:`);
  });
});
