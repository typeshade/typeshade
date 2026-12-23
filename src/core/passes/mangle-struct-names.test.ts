// Verifies: Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { obfuscate } from '../../emit-prod.js';
import { emitModule } from '../backends/wgsl.js';
import type { ModuleDecl } from '../ir/index.js';
import { emitGlslModule } from '../backends/glsl.js';
import { packModule } from '../../compiler/ts/pack.js';
import { reflect } from '../reflect.js';
import { semanticDiff } from '../semantic-diff.js';
import { mangleModule } from './mangle.js';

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
    expect(emitGlslModule(m, 'fragment')).toContain('uniform DF64Vec2 {');
    expect(emitGlslModule(m, 'fragment', { plugins: obfuscate() })).toContain('uniform DF64Vec2{');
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
