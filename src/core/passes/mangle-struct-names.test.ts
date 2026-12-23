// Verifies: Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { obfuscate } from '../../emit-prod.js';
import { emitModule } from '../backends/wgsl.js';
import { emitGlslModule } from '../backends/glsl.js';
import { compilerStruct, isCompilerStruct } from '../ir/compiler-structs.js';
import { arrayT, f32T, f64T, type ModuleDecl, type StructDecl } from '../ir/index.js';
import { fp64Lower } from './fp64-lower.js';
import { packModule } from '../../compiler/ts/pack.js';
import { reflect } from '../reflect.js';
import { semanticDiff } from '../semantic-diff.js';
import { mangleModule } from './mangle.js';
import { specializeCalls } from './specialize-calls.js';

const compiled = (source: string): ModuleDecl => {
  const { module, diagnostics } = compile(`"use typeshade";\n${source}`, {
    fileName: 'm.shade.ts',
  });
  expect(diagnostics).toEqual([]);
  return module!;
};

const shipped = (m: ModuleDecl): ModuleDecl =>
  obfuscate().reduce((at, plugin) => plugin.transformIR?.(at) ?? at, m);

const VARYINGS = `
interface VsOut { position: builtin<"position">; t: f32; }
@vertex
export function vs(vi: builtin<"vertex_index">): VsOut {
  const x = f32(i32(vi) & 1);
  return { position: vec4(x, 0., 0., 1.), t: x };
}`;

const SOURCES: Record<string, string> = {
  'an entry interface': `${VARYINGS}
@fragment
export function fs(v: VsOut): vec4 { return vec4(v.t, 0., 0., 1.); }`,
  'a struct inside a uniform': `${VARYINGS}
interface Light { color: vec4; }
interface Scene { light: Light; lights: array<Light, 2>; gain: f32; }
declare const scene: uniform<Scene>;
@fragment
export function fs(v: VsOut): vec4 { return (scene.light.color + scene.lights[1].color) * scene.gain * v.t; }`,
  'the element of a storage array': `
interface Particle { place: vec4; }
declare const particles: storage<Particle[]>;
@compute([4])
export function cs(id: builtin<"global_invocation_id">): void { particles[id.x].place = vec4(1.); }`,
  'a struct that only a helper uses': `${VARYINGS}
interface Wave { height: f32; slope: f32; }
export function wave(x: f32): Wave { return { height: sin(x), slope: cos(x) }; }
@fragment
export function fs(v: VsOut): vec4 { const w = wave(v.t); return vec4(w.height, w.slope, 0., 1.); }`,
  'a uniform array that the compiler pads': `${VARYINGS}
interface Weights { values: array<f32, 4>; }
declare const weights: uniform<Weights>;
@fragment
export function fs(v: VsOut): vec4 { return vec4(weights.values[2] * v.t); }`,
  'an emulated double in a uniform': `${VARYINGS}
interface Camera { origin: vec2f64; }
declare const camera: uniform<Camera>;
@fragment
export function fs(v: VsOut): vec4 { return vec4(f32(camera.origin.x) * v.t); }`,
};

describe('the struct names of a module that obfuscate() renames', () => {
  for (const [name, source] of Object.entries(SOURCES)) {
    it(`gives the reflection of the compiled module with ${name}`, () => {
      const m = compiled(source);
      expect(reflect(shipped(m))).toEqual(reflect(m));
      const { explained: _, ...unexplained } = semanticDiff(m, shipped(m), {
        transforms: obfuscate(),
      });
      expect(Object.values(unexplained).flat()).toEqual([]);
    });

    it(`declares each struct of the manifest under its emitted name with ${name}`, () => {
      const { structs, wgsl } = packModule(compiled(source), { emit: { plugins: obfuscate() } });
      expect(structs!.length).toBeGreaterThan(0);
      for (const s of structs!) expect(wgsl).toContain(`struct ${s.emitted}{`);
    });
  }

  for (const name of ['DF64Material', 'DF64Vec2', '_Pad16_mine']) {
    it(`keeps ${name}, which the author declared with a prefix that the compiler uses`, () => {
      const m = compiled(`
interface ${name} { base: f32; }
export function made(x: f32): ${name} { return { base: x * 2. }; }`);
      expect(reflect(shipped(m))).toEqual(reflect(m));
      expect(emitModule(m, { plugins: obfuscate() })).toContain(`struct ${name}{`);
    });
  }

  it('renames the structs that pad a uniform array', () => {
    const m = compiled(SOURCES['a uniform array that the compiler pads']!);
    expect(emitModule(m)).toContain('struct _Pad16_f32');
    expect(emitModule(m, { plugins: obfuscate() })).not.toContain('_Pad16_');
  });

  it('renames the matrix of an emulated double inside a uniform with the vector it holds', () => {
    const m = compiled(`${VARYINGS}
interface Camera { view: mat4x4<f64>; eye: vec4f64; }
declare const camera: uniform<Camera>;
@fragment
export function fs(v: VsOut): vec4 { return vec4(f32((camera.view * camera.eye).x) * v.t); }`);
    expect(emitModule(m)).toContain('struct DF64Mat4');
    expect(emitModule(m, { plugins: obfuscate() })).not.toContain('DF64');
  });

  it('renames the box of a captured list of emulated doubles', () => {
    const list: StructDecl = { name: 'box_list', fields: [{ name: 'v', type: arrayT(f64T, 3) }] };
    const m = compiled(SOURCES['a struct that only a helper uses']!);
    const lowered = fp64Lower({ ...m, structs: [...m.structs, compilerStruct(list)] });
    expect(mangleModule(lowered).renames.has('box_list')).toBe(true);
  });

  it('renames the box of a captured list whose struct has a name that GLSL reserves', () => {
    const m = compiled(`${VARYINGS}
interface smooth { h: f32; }
function counter(s: f32): () => f32 {
  let n: array<smooth, 2> = [{ h: s }, { h: 1. }];
  return () => { n[1].h += sin(s); return n[1].h; };
}
@fragment
export function fs(v: VsOut): vec4 { const next = counter(v.t); next(); return vec4(next()); }`);
    const box = m.structs.find((s) => isCompilerStruct(s))!.name;
    const renames = new Map<string, string>();
    emitGlslModule(m, 'fragment', { plugins: obfuscate({ renames }) });
    expect(renames.has(box)).toBe(true);
  });

  it('renames the smaller result that the optimizer gives a specialized helper', () => {
    const m = compiled(`
interface Projected { pixel: f32; derivative: f32; ok: i32; }
declare const output: storage<array<f32>, "read_write">;
export function project(x: f32): Projected {
  const bad: Projected = { pixel: 0., derivative: 0., ok: 0 };
  if (x < 0.) return bad;
  const derivative = x * 8.;
  if (derivative > 100.) return bad;
  return { pixel: x + 1., derivative, ok: 1 };
}
export function near(x: f32): f32 { const p = project(x); return p.ok === 0 ? -1. : p.pixel; }
export function again(x: f32): f32 { const p = project(x); return p.pixel + f32(p.ok); }
@compute([1])
export function main(): void { output[0] = near(2.); }`);
    const specialized = specializeCalls(m);
    const narrowed = specialized.structs.find((s) => /^_spec\d+_result$/.test(s.name));
    expect(mangleModule(specialized).renames.has(narrowed!.name)).toBe(true);
    expect(mangleModule(specialized).renames.has('Projected')).toBe(false);
  });

  it('renames the box of a captured variable and keeps it out of the reflection', () => {
    const box = compilerStruct({ name: '_box_total', fields: [{ name: 'v', type: f32T }] });
    const m = compiled(SOURCES['a struct that only a helper uses']!);
    const boxed: ModuleDecl = { ...m, structs: [...m.structs, box] };
    expect(mangleModule(boxed).renames.has('_box_total')).toBe(true);
    expect(reflect(shipped(boxed))).toEqual(reflect(boxed));
    expect(reflect(boxed).structs.map((s) => s.name)).toEqual(['Wave']);
  });

  it('still renames the helpers, the locals and the structs that the compiler makes', () => {
    const doubles = compiled(SOURCES['an emulated double in a uniform']!);
    expect(emitModule(doubles)).toContain('struct DF64Vec2');
    expect(emitModule(doubles, { plugins: obfuscate() })).not.toContain('DF64Vec2');
    const m = compiled(SOURCES['a struct that only a helper uses']!);
    expect(mangleModule(m).renames.has('wave')).toBe(true);
    expect(mangleModule(m).renames.has('Wave')).toBe(false);
  });

  it('keeps the name of a struct that the compiler makes where a binding has it as its type', () => {
    const m = compiled(`
declare const origin: uniform<vec2f64>;
@fragment
export function fs(): vec4 { return vec4(f32(origin.x)); }`);
    expect(emitModule(m)).toContain('origin: DF64Vec2');
    expect(emitModule(m, { plugins: obfuscate() })).toContain('origin:DF64Vec2');
  });

  it('gives no short name that a struct of the author already has', () => {
    const m = compiled(`
interface a { place: builtin<"position">; x: location<0, f32>; }
export function b(v: f32): f32 { return sin(v) * 2.; }
@fragment
export function fs(v: a): vec4 { return vec4(b(v.x)); }`);
    expect([...mangleModule(m).renames.values()]).not.toContain('a');
    const wgsl = emitModule(m, { plugins: obfuscate() });
    expect(wgsl).toContain('struct a{');
    expect(wgsl).not.toContain('alias a=');
  });
});
