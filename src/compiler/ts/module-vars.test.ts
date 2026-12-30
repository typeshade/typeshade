// Verifies: Rule 6.5 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { TS_CODES } from './codes.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import { startDebugSession } from '../../debug/session.js';
import { reflect } from '../../core/reflect.js';
import { fnWrites } from '../../core/passes/effects.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';
import { glslEs300Backend } from '../../core/backends/glsl.js';
import { UnsupportedFeatureError } from '../../core/backend.js';
import { u32T } from '../../core/ir/index.js';
import { zeroOf } from '../../core/cpu-runtime.js';

const KERNEL = `"use typeshade";
declare const src: storage<array<f32>>;
declare const out: storage<array<f32>, "read_write">;
const SCALE: f32 = 2.;
let tile: workgroup<array<f32, 64>>;
let seed: u32 = 7;
let acc: vec2 = vec2(SCALE, 0.);
let counters: workgroup<array<atomic<u32>, 4>>;
function bump(): u32 {
  seed = seed + 1;
  return seed;
}
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">, lid: builtin<"local_invocation_id">): void {
  tile[lid.x] = src[gid.x] * SCALE;
  bump();
  bump();
  acc.x = acc.x + tile[lid.x];
  atomicAdd(counters[0], 1);
  out[gid.x] = tile[lid.x] + f32(seed) + acc.x;
}
`;

const errorsOf = (src: string) =>
  compileTsSource(src)
    .diagnostics.filter((d) => d.category === 'error')
    .map((d) => `${d.code} ${d.message}`);

const TAIL = `
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {}
`;

describe('module variables: the WGSL', () => {
  it('uses one override for the compute extent and the outer workgroup-array size', () => {
    const source = `"use typeshade";
const WG_SIZE: override<u32> = 4;
const TILE_SIZE: u32 = 16;
let scratch: workgroup<array<f32, WG_SIZE>>;
@compute([TILE_SIZE, WG_SIZE]) export function k(): void {}
`;
    const r = compile(source);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('override WG_SIZE: u32 = 4u;');
    expect(r.wgsl).toContain('var<workgroup> scratch: array<f32, WG_SIZE>;');
    expect(r.wgsl).toContain('@compute @workgroup_size(TILE_SIZE, WG_SIZE)');
    const scratch = r.module?.vars?.find((variable) => variable.name === 'scratch');
    expect(scratch?.type).toMatchObject({
      kind: 'array',
      size: 4,
      sizeOverride: 'WG_SIZE',
    });
    const entry = r.module?.funcs?.find((func) => func.name === 'k');
    expect(entry?.workgroupShape).toEqual([16, 4, 1]);
    expect(entry?.workgroupSizeOverrides).toEqual([undefined, 'WG_SIZE', undefined]);
  });

  it('refuses nested override-sized workgroup arrays', () => {
    const r = compile(`"use typeshade";
const WG_SIZE: override<u32> = 64;
let scratch: workgroup<array<array<f32, WG_SIZE>, WG_SIZE>>;
`);
    expect(
      r.diagnostics.some((diagnostic) => /only as the outer array/.test(diagnostic.message)),
    ).toBe(true);
  });

  it('declares var<workgroup> and var<private> between the consts and the bindings', () => {
    const r = compile(KERNEL);
    expect(r.diagnostics).toEqual([]);
    const w = r.wgsl!;
    expect(w).toContain('var<workgroup> tile: array<f32, 64>;');
    expect(w).toContain('var<private> seed: u32 = 7u;');
    expect(w).toContain('var<private> acc: vec2<f32> = vec2<f32>(SCALE, 0.0);');
    expect(w).toContain('var<workgroup> counters: array<atomic<u32>, 4>;');
    expect(w.indexOf('const SCALE')).toBeLessThan(w.indexOf('var<workgroup> tile'));
    expect(w.indexOf('var<workgroup> tile')).toBeLessThan(w.indexOf('@group(0) @binding(0)'));
    expect(w).toContain('  tile[lid.x] = (src[gid.x] * SCALE);');
    expect(w).toContain('  seed = (seed + 1u);');
    expect(w).toContain('  _ = atomicAdd(&counters[0], 1u);');
  });

  it('a compute module with workgroup memory has no GLSL, and says nothing about it', () => {
    expect(compile(KERNEL).glsl).toBeUndefined();
  });
});

describe('module variables: the CPU backends', () => {
  it('dispatches with selected workgroup dimensions and allocates the override-sized array', () => {
    const source = `"use typeshade";
const WG_SIZE: override<u32> = 4;
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;
let tile: workgroup<array<f32, WG_SIZE>>;
@compute([WG_SIZE]) export function copy(
  gid: builtin<"global_invocation_id">,
  lid: builtin<"local_invocation_id">,
): void {
  tile[lid.x] = src[gid.x];
  dst[gid.x] = tile[lid.x];
}
`;
    const r = compile(source);
    expect(r.diagnostics).toEqual([]);
    const symbolicArray = r.module?.vars?.find((variable) => variable.name === 'tile')?.type;
    expect(zeroOf(symbolicArray!, new Map(), new Map([['WG_SIZE', 2]]))).toHaveLength(2);
    for (const make of [compileModule, compileModuleJs]) {
      const cpu = make(r.module!, { overrides: { WG_SIZE: 2 } });
      const dst = new Array<number>(4).fill(-1);
      cpu.setBinding('src', [10, 20, 30, 40]);
      cpu.setBinding('dst', dst);
      const report = cpu.dispatch('copy', 1);
      expect(report.invocations, make.name).toBe(2);
      expect(dst, make.name).toEqual([10, 20, -1, -1]);

      const defaults = make(r.module!);
      const defaultDst = new Array<number>(4).fill(-1);
      defaults.setBinding('src', [10, 20, 30, 40]);
      defaults.setBinding('dst', defaultDst);
      expect(defaults.dispatch('copy', 1).invocations, `${make.name} default`).toBe(4);
      expect(defaultDst, `${make.name} default`).toEqual([10, 20, 30, 40]);
    }
  });

  it('a private variable starts over at every host call, a workgroup one persists', () => {
    for (const make of [compileModule, compileModuleJs]) {
      const r = compile(KERNEL);
      const cm = make(r.module);
      const out = [0, 0, 0];
      cm.setBinding('src', [1, 2, 3]);
      cm.setBinding('out', out);
      for (let g = 0; g < 3; g++) cm.fns['k']!([g, 0, 0], [g, 0, 0]);
      expect(out, make.name).toEqual([15, 19, 23]);
    }
  });

  it('workgroup memory is one implicit workgroup for the module, zero at creation', () => {
    const src = `"use typeshade";
declare const out: storage<array<u32>, "read_write">;
let hits: workgroup<u32>;
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  hits = hits + 1;
  out[gid.x] = hits;
}
`;
    for (const make of [compileModule, compileModuleJs]) {
      const r = compile(src);
      expect(r.diagnostics).toEqual([]);
      expect(r.wgsl).toContain('var<workgroup> hits: u32;');
      const cm = make(r.module);
      const out = [0, 0, 0];
      cm.setBinding('out', out);
      for (let g = 0; g < 3; g++) cm.fns['k']!([g, 0, 0]);
      expect(out, make.name).toEqual([1, 2, 3]);
    }
  });

  it('the debugger runs one invocation with the same values', () => {
    const r = compile(KERNEL);
    const out = [0, 0, 0];
    const bindings: Record<string, CpuValue> = { src: [1, 2, 3], out };
    const s = startDebugSession(
      r.module,
      'k',
      [
        [1, 0, 0],
        [1, 0, 0],
      ],
      { bindings },
    );
    s.continue();
    expect(s.done).toBe(true);
    expect(out).toEqual([0, 19, 0]);
  });
});

describe('module variables: the effect table and reflection', () => {
  it('a write to a module variable is a write, through a helper too', () => {
    const r = compile(KERNEL);
    const w = fnWrites(r.module);
    expect([...w.get('bump')!.outside]).toEqual(['seed']);
    expect([...w.get('k')!.outside].sort()).toEqual(['acc', 'counters', 'out', 'seed', 'tile']);
  });

  it('reflection reports nothing for a module variable: no group, no binding, no layout', () => {
    const r = compile(KERNEL);
    const text = JSON.stringify(reflect(r.module));
    expect(text).not.toContain('"tile"');
    expect(text).not.toContain('"seed"');
    expect(text).toContain('"src"');
  });
});

describe('module variables: what is refused, and what the fix is', () => {
  const only = (src: string) => {
    const errors = errorsOf(src);
    expect(errors).toHaveLength(1);
    return errors[0]!;
  };

  it('a const with an address-space wrapper', () => {
    expect(
      only(`"use typeshade"\nconst t: workgroup<array<f32, 4>> = [1., 2., 3., 4.]${TAIL}`),
    ).toBe(
      `${TS_CODES.MODULE_VAR} "t" is a module variable and is declared with let, not const: let t: workgroup<T>. A const is a module constant (§12).`,
    );
  });

  it('a workgroup variable with an initializer', () => {
    const noInit = (name: string) =>
      `${TS_CODES.MODULE_VAR} "${name}" is workgroup memory and takes no initializer: it is zero at the start of each workgroup. Assign it inside the entry`;
    expect(only(`"use typeshade"\nlet t: workgroup<f32> = 1.${TAIL}`)).toBe(
      `${noInit('t')}, or make it per-invocation: let t: f32.`,
    );
    expect(only(`"use typeshade"\nlet t: workgroup<array<f32, 64>> = [1.]${TAIL}`)).toBe(
      `${noInit('t')}, or make it per-invocation: let t: array<f32, 64>.`,
    );
    expect(
      only(`"use typeshade"\nclass P { a: f32 }\nlet t: workgroup<P> = { a: 1. }${TAIL}`),
    ).toBe(`${noInit('t')}, or make it per-invocation: let t: P.`);
    expect(only(`"use typeshade"\nlet t: workgroup<vec2> = vec2(1., 2.)${TAIL}`)).toBe(
      `${noInit('t')}, or make it per-invocation: let t: vec2.`,
    );
    expect(only(`"use typeshade"\nlet t: workgroup<array<atomic<u32>, 2>> = [1]${TAIL}`)).toBe(
      `${noInit('t')}.`,
    );
    expect(only(`"use typeshade"\nlet t: workgroup<atomic<u32>> = 1${TAIL}`)).toBe(
      `${noInit('t')}.`,
    );
    for (const decl of [
      'let t: f32 = 1.',
      'let t: array<f32, 64>',
      'class P { a: f32 }\nlet t: P',
      'let t: vec2',
    ]) {
      const src = `"use typeshade"\n${decl}${TAIL}`;
      expect(errorsOf(src), decl).toEqual([]);
      expect(compile(src).wgsl, decl).toContain('var<private> t:');
    }
  });

  it('a type the space cannot hold', () => {
    expect(only(`"use typeshade"\nlet t: workgroup<array<f32>>${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} "t" cannot be a workgroup<array<f32>>: a runtime-sized array lives in a storage binding only; give this one a size, array<f32, 64>.`,
    );
    // The private space's own rows are plain `let`s, in the describe below.
  });

  it('workgroup memory reached from a fragment entry', () => {
    expect(
      only(`"use typeshade";
let t: workgroup<f32>;
@fragment export function fs(): vec4 { return vec4(t, 0., 0., 1.); }
`),
    ).toBe(
      `${TS_CODES.MODULE_VAR} "t" is workgroup memory, which only a compute entry has; a fragment entry cannot read or write it.`,
    );
  });

  it('a repeated name, alone or against a const', () => {
    expect(only(`"use typeshade"\nlet t: workgroup<f32>\nlet t: f32${TAIL}`)).toBe(
      `${TS_CODES.DUPLICATE_SYMBOL} Duplicate module variable "t".`,
    );
    expect(only(`"use typeshade"\nconst t: f32 = 1.\nlet t: f32${TAIL}`)).toContain(
      'declared as a module const and as a module variable',
    );
  });

  it('the wrapper anywhere but on a top-level let', () => {
    const errors = errorsOf(
      `"use typeshade"\nfunction f(a: workgroup<f32>): f32 { return 1. }${TAIL}`,
    );
    expect(errors[0]).toBe(
      'TS8002 workgroup<T> declares a module variable and belongs at the top of the file: let name: workgroup<T>.',
    );
  });

  it('a struct type and a negative integer initializer are fine', () => {
    expect(
      errorsOf(`"use typeshade"\nclass P { a: f32; b: vec2 }\nlet t: workgroup<P>${TAIL}`),
    ).toEqual([]);
    const r = compile(`"use typeshade"\nlet t: i32 = -3${TAIL}`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('var<private> t: i32 = -3;');
  });
});

describe('a plain top-level let is the per-invocation variable', () => {
  it('spells var<private>, and the CPU backends agree', () => {
    const r = compile(KERNEL);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('var<private> seed: u32 = 7u;');
    expect(r.wgsl).toContain('var<private> acc: vec2<f32> = vec2<f32>(SCALE, 0.0);');
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(r.module);
      const out = [0, 0, 0];
      cm.setBinding('src', [1, 2, 3]);
      cm.setBinding('out', out);
      for (let g = 0; g < 3; g++) cm.fns['k']!([g, 0, 0], [g, 0, 0]);
      expect(out, make.name).toEqual([15, 19, 23]);
    }
  });

  it("without an annotation the type is the initializer's, by the rule a const follows", () => {
    const r = compile(`"use typeshade"
let v = 1.5
let n = 7
let on = true
let c = vec2(1., 2.)
${TAIL}`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('var<private> v: f32 = 1.5;');
    expect(r.wgsl).toContain('var<private> n: f32 = 7.0;');
    expect(r.wgsl).toContain('var<private> on: bool = true;');
    expect(r.wgsl).toContain('var<private> c: vec2<f32> = vec2<f32>(1.0, 2.0);');
  });

  it('no initializer is zero; an array and a struct take a constant one', () => {
    const src = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
class P { a: f32; b: vec2; }
let hits: u32;
let a: array<f32, 2> = [1., 2.];
let z: array<f32, 2> = [0., 0.];
let p: P = { a: 1., b: vec2(2., 3.) };
@compute([64, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  z[0] = a[0] + a[1] + p.b.y;
  out[gid.x] = z[0] + a[1] + f32(hits);
}
`;
    const r = compile(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('var<private> hits: u32;');
    expect(r.wgsl).toContain('var<private> a: array<f32, 2> = array<f32, 2>(1.0, 2.0);');
    expect(r.wgsl).toContain('var<private> p: P = P(1.0, vec2<f32>(2.0, 3.0));');
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(r.module);
      const out = [0, 0];
      cm.setBinding('out', out);
      cm.fns['k']!([1, 0, 0]);
      expect(out, make.name).toEqual([0, 8]);
    }
  });

  it('a math builtin over constants is a constant initializer, as it is for a const (#73)', () => {
    const r = compile(`"use typeshade"\nlet t: f32 = sin(f32(1.))${TAIL}`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('var<private> t: f32 = sin(1.0);');
    const written = compile(`"use typeshade"\nlet t: f32 = sin(1.)${TAIL}`);
    expect(written.diagnostics).toEqual([]);
    expect(written.wgsl).toContain('var<private> t: f32 = 0.8414709848078965;');
  });

  it('on GLSL ES 3.00 it is a plain global, and the oracle agrees', () => {
    const r = compile(`"use typeshade";
let seed: u32 = 7;
function next(): u32 {
  seed = seed * 3 + 1;
  return seed;
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  seed = u32(uv.x);
  const a = next();
  const b = next();
  return vec4(f32(a), f32(b), f32(seed), 1.);
}
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('var<private> seed: u32 = 7u;');
    expect(r.glsl?.fragment).toContain('uint seed = 7u;');
    expect(r.eval('fs', [[2, 0]])).toEqual([7, 22, 22, 1]);
    expect(compileModuleJs(r.module).fns['fs']!([2, 0])).toEqual([7, 22, 22, 1]);
  });

  it('on GLSL ES 3.00 one with no initializer is written with its zero, and the editor agrees', () => {
    const src = `"use typeshade";
class Acc {
  total: f32;
  count: u32;
  ring: array<vec2, 2>;
}
class Counter {
  static count: u32;
  static bump(): u32 {
    Counter.count += 1;
    return Counter.count;
  }
}
let hits: u32;
let tint: vec3;
let flags: vec2b;
let ring: array<f32, 3>;
let acc: Acc;
let m: mat3x2;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  hits += 1;
  acc.count += hits;
  ring[1] = ring[0] + uv.x;
  const n = Counter.bump();
  const s = f32(acc.count + n) + ring[1] + m[0].x + acc.ring[1].y;
  return vec4(s, tint.y, select(0., 1., flags.x), 1.);
}
`;
    const r = compile(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain('var<private> hits: u32;');
    expect(r.wgsl).toContain('var<private> Counter_count: u32;');
    const glsl = r.glsl!.fragment;
    for (const line of [
      'uint Counter_count = 0u;',
      'uint hits = 0u;',
      'vec3 tint = vec3(0.0);',
      'bvec2 flags = bvec2(false);',
      'float[3] ring = float[3](0.0, 0.0, 0.0);',
      'Acc acc = Acc(0.0, 0u, vec2[2](vec2(0.0), vec2(0.0)));',
      'mat3x2 m = mat3x2(0.0);',
    ])
      expect(glsl).toContain(line);
    expect(r.eval('fs', [[0.25, 0]])).toEqual([2.25, 0, 0, 1]);
    expect(compileModuleJs(r.module).fns['fs']!([0.25, 0])).toEqual([2.25, 0, 0, 1]);
    const service = createTypeshadeLanguageService();
    service.openDocument('zero.shade.ts', src);
    expect(service.getDiagnostics('zero.shade.ts').map((d) => `${d.code} ${d.message}`)).toEqual(
      [],
    );
  });

  it('the bare GLSL method spells a zero, and fails closed on a struct it has no fields for', () => {
    expect(glslEs300Backend.emitModuleVar!({ name: 'n', space: 'private', type: u32T })).toBe(
      'uint n = 0u;',
    );
    expect(() =>
      glslEs300Backend.emitModuleVar!({
        name: 'p',
        space: 'private',
        type: { kind: 'struct', name: 'P' },
      }),
    ).toThrow(UnsupportedFeatureError);
  });

  it('an f64 variable is a pair on both targets, as every f64 is, and the editor agrees', () => {
    const src = `"use typeshade";
let big: f64 = 0.1;
let sum: f64;
let w: vec3f64 = vec3f64(f64(1.), f64(2.), f64(0.1));
let a: array<f64, 2>;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  sum = sum + big + f64(uv.x);
  w = w + vec3f64(sum, f64(0.), f64(1.));
  a[1] = a[0] + sum;
  return vec4(f32(sum), f32(w.x), f32(a[1]), f32(w.z));
}
`;
    const r = compile(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.wgsl).toContain(
      'var<private> big: vec2<f32> = vec2<f32>(0.10000000149011612, -1.4901161415892261e-9);',
    );
    expect(r.wgsl).toContain('var<private> sum: vec2<f32>;');
    expect(r.wgsl).toContain('var<private> w: DF64Vec3 = DF64Vec3(');
    expect(r.wgsl).toContain('var<private> a: array<vec2<f32>, 2>;');
    const glsl = r.glsl!.fragment;
    for (const line of [
      'vec2 big = vec2(0.10000000149011612, -1.4901161415892261e-9);',
      'vec2 sum = vec2(0.0);',
      'vec2[2] a = vec2[2](vec2(0.0), vec2(0.0));',
    ])
      expect(glsl).toContain(line);
    expect(glsl).toContain('DF64Vec3 w = DF64Vec3(');
    expect(r.eval('fs', [[0.25, 0]])).toEqual([0.35, 1.35, 0.35, 1.1]);
    expect(compileModuleJs(r.module).fns['fs']!([0.25, 0])).toEqual([0.35, 1.35, 0.35, 1.1]);
    const service = createTypeshadeLanguageService();
    service.openDocument('f64.shade.ts', src);
    expect(service.getDiagnostics('f64.shade.ts').map((d) => `${d.code} ${d.message}`)).toEqual([]);
  });

  it('what is refused, and what the fix is', () => {
    const only = (src: string) => {
      const errors = errorsOf(src);
      expect(errors, src).toHaveLength(1);
      return errors[0]!;
    };
    expect(only(`"use typeshade"\nlet t${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} "t" needs a type or an initializer: let t: f32, or let t = 0.`,
    );
    expect(only(`"use typeshade"\nlet x: storage<array<f32>>${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} "x" is a storage binding the host provides, and needs declare: write "declare const x: storage<array<f32>, \"read_write\">".`,
    );
    expect(only(`"use typeshade"\nlet x: storage<array<f32>, "read">${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} "x" is a storage binding the host provides, and needs declare: write "declare const x: storage<array<f32>, \"read\">".`,
    );
    expect(only(`"use typeshade"\nlet u: uniform<vec4>${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} "u" is a uniform binding the host provides, and needs declare: write "declare const u: uniform<vec4>".`,
    );
    expect(only(`"use typeshade"\nlet t: texture_2d<f32>${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} "t" cannot be texture_2d<f32>: a texture is a resource, declared bare with "declare const".`,
    );
    expect(only(`"use typeshade"\nlet t: atomic<u32>${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} "t" cannot be atomic<u32>: an atomic lives in storage or workgroup memory, not in a per-invocation variable.`,
    );
    expect(only(`"use typeshade"\nlet t: u32 = 1.5${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} "t" is declared u32 but its initializer is f32.`,
    );
    expect(only(`"use typeshade"\nlet t: f32 = select(1., 2., true)${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} "t" needs a constant initializer (a literal, a module const, arithmetic or a math builtin over those); "select(1., 2., true)" is not one. Assign it inside the entry.`,
    );
    expect(only(`"use typeshade"\nlet [a, b] = [1., 2.]${TAIL}`)).toBe(
      `${TS_CODES.MODULE_VAR} A module variable is one name with one type, let name: T = init; "[a, b]" has no shader form.`,
    );
    expect(only(`"use typeshade"\nlet q: override<f32> = 1.${TAIL}`)).toBe(
      `${TS_CODES.TOP_LEVEL} override "q" must be const, not let.`,
    );
    expect(errorsOf(`"use typeshade"\nvar t: f32 = 1.${TAIL}`)[0]).toBe(
      `${TS_CODES.TOP_LEVEL} Top-level var is not allowed. Use \`let\` for a per-invocation variable or \`const\` for a module constant.`,
    );
  });

  it('the retired perInvocation<T> wrapper is refused with the plain let to write', () => {
    const only = (src: string) => {
      const errors = errorsOf(src);
      expect(errors, src).toHaveLength(1);
      return errors[0]!;
    };
    const removed = `${TS_CODES.MODULE_VAR} perInvocation<T> was removed: a top-level let is already the per-invocation variable.`;
    expect(only(`"use typeshade"\nlet seed: perInvocation<u32> = 7${TAIL}`)).toBe(
      `${removed} Drop the wrapper and write let seed: u32.`,
    );
    expect(only(`"use typeshade"\nlet acc: perInvocation<vec2>${TAIL}`)).toBe(
      `${removed} Drop the wrapper and write let acc: vec2.`,
    );
    expect(only(`"use typeshade"\nlet hits: perInvocation${TAIL}`)).toBe(
      `${removed} Drop the wrapper and write let hits: T.`,
    );
    expect(
      only(`"use typeshade"\nfunction f(a: perInvocation<f32>): f32 { return a }${TAIL}`),
    ).toBe(`${removed} Drop the wrapper and write let name: T.`);
    for (const decl of ['let hits: perInvocation<u32>', 'let hits: perInvocation<u32> = 7']) {
      expect(compileTsSource(`"use typeshade"\n${decl}${TAIL}`).vars, decl).toEqual([]);
    }
  });
});
