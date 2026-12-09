// Verifies: Rule 3.4, Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { compile } from '../../../compiler/ts/compile.js';
import type { ModuleDecl } from '../../ir/index.js';
import { reflect, type EntryIoField } from '../../reflect.js';
import { buildManifest } from '../../manifest.js';
import { emitGlslModule } from '../glsl.js';

const moduleOf = (source: string): ModuleDecl => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return r.module;
};

const declared = (m: ModuleDecl, stage: 'vertex' | 'fragment', direction: 'in' | 'out'): string[] =>
  [
    ...emitGlslModule(m, stage).matchAll(
      /^(?:layout\(location = \d+\) )?(?:(?:flat|smooth|centroid) )*(in|out) \w+ (\w+);$/gm,
    ),
  ]
    .filter(([line, d]) => d === direction && !line!.startsWith('layout'))
    .map(([, , name]) => name!);

const entryOf = (m: ModuleDecl, name: string) => reflect(m).entries.find((e) => e.name === name)!;

const glslNames = (fields: readonly EntryIoField[]): (string | undefined)[] =>
  fields.filter((f) => f.interpolate !== undefined).map((f) => f.emittedGlsl);

const FRAGMENT = (use: string): string => `
interface Color { color: location<0, vec4>; }
@fragment export function fs(i: VsOut): Color {
  return { color: vec4(${use}, 0., 1.) };
}`;

const PILOT = `"use typeshade";
interface VsIn { position: location<0, vec2>; }
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
  flatId: location<1, u32>;
  nsp: location<2, vec2, { interpolate: ["perspective", "centroid"] }>;
}
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), uv: v.position, flatId: 1, nsp: v.position };
}${FRAGMENT('i.uv + i.nsp + vec2(f32(i.flatId))')}`;

const RESERVED = `"use typeshade";
interface VsIn { position: location<0, vec2>; }
interface VsOut {
  pos: builtin<"position">;
  class: location<0, vec2>;
  sample: location<1, vec2>;
}
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), class: v.position, sample: v.position };
}${FRAGMENT('i.class + i.sample')}`;

const GLOBAL = `"use typeshade";
const tint = vec2(1., 2.);
const uv = vec2(3., 4.);
interface VsIn { position: location<0, vec2>; }
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
  tint: location<1, vec2>;
}
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), uv: v.position + uv, tint: v.position + tint };
}${FRAGMENT('i.uv + i.tint')}`;

const LOOSE_FRAGMENT_INPUT = `"use typeshade";
interface VsIn { position: location<0, vec2>; }
interface VsOut { pos: builtin<"position">; sample: location<0, vec2>; }
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), sample: v.position };
}
@fragment export function fs(sample: location<0, vec2>, fc: builtin<"position">): location<0, vec4> {
  return vec4(sample, fc.x, 1.);
}`;

const LINEAR = `"use typeshade";
interface VsIn { position: location<0, vec2>; }
interface VsOut { pos: builtin<"position">; uv: location<0, vec2, { interpolate: "linear" }>; }
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), uv: v.position };
}${FRAGMENT('i.uv')}`;

const SAMPLE_SAMPLING = LINEAR.replace(
  'interpolate: "linear"',
  'interpolate: ["perspective", "sample"]',
);

const FRAGMENT_REFUSED = `"use typeshade";
declare const buffer: texture_2d<f32>;
declare const s1: sampler;
declare const s2: sampler;
interface VsIn { position: location<0, vec2>; }
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), uv: v.position };
}
@fragment export function fs(i: VsOut): vec4 {
  return textureSampleLevel(buffer, s1, i.uv, 0.) + textureSampleLevel(buffer, s2, i.uv, 0.);
}`;

const VERTEX_REFUSED = `"use typeshade";
declare const buffer: texture_2d<f32>;
declare const s1: sampler;
declare const s2: sampler;
interface VsIn { position: location<0, vec2>; }
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(v: VsIn): VsOut {
  const c = textureSampleLevel(buffer, s1, v.position, 0.) + textureSampleLevel(buffer, s2, v.position, 0.);
  return { pos: c, uv: v.position };
}${FRAGMENT('i.uv')}`;

const WHOLE_MODULE_REFUSED = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
interface VsIn { position: location<0, vec2>; }
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), uv: v.position };
}
@fragment export function fs(i: VsOut): vec4 {
  out[0] = 1.;
  return vec4(i.uv, 0., 1.);
}`;

const COMPUTE = `"use typeshade";
declare const data: storage<array<f32>, "read_write">;
@compute([8]) export function cs(g: builtin<"global_invocation_id">): void {
  data[g.x] = 1.;
}`;

describe('EntryIoField.emittedGlsl (Proposal 0175, N1)', () => {
  it.each([
    ['the pilot program', PILOT, ['uv', 'flatId', 'nsp']],
    ['a reserved word that the GLSL plan respells', RESERVED, ['class_', 'sample_']],
    ['a collision with a global', GLOBAL, ['uv_', 'tint_']],
  ])('is the declared name of each varying: %s', (_label, source, expected) => {
    const m = moduleOf(source);
    const vertexOut = glslNames(entryOf(m, 'vs').io.outputs);
    const fragmentIn = glslNames(entryOf(m, 'fs').io.inputs);
    expect(vertexOut).toEqual(declared(m, 'vertex', 'out'));
    expect(fragmentIn).toEqual(declared(m, 'fragment', 'in'));
    expect(vertexOut).toEqual(fragmentIn);
    expect(vertexOut).toEqual(expected);
  });

  it('is the same string on a loose fragment parameter as on the vertex output field', () => {
    const m = moduleOf(LOOSE_FRAGMENT_INPUT);
    expect(glslNames(entryOf(m, 'vs').io.outputs)).toEqual(['sample_']);
    expect(glslNames(entryOf(m, 'fs').io.inputs)).toEqual(['sample_']);
    expect(declared(m, 'fragment', 'in')).toEqual(['sample_']);
  });

  it('is on exactly the fields that carry interpolate', () => {
    const m = moduleOf(PILOT);
    for (const e of reflect(m).entries)
      for (const f of [...e.io.inputs, ...e.io.outputs])
        expect(f.emittedGlsl !== undefined).toBe(f.interpolate !== undefined);
    const vs = entryOf(m, 'vs');
    expect(vs.io.inputs.map((f) => f.emittedGlsl)).toEqual([undefined]);
    expect(vs.io.outputs.find((f) => f.builtin === 'position')?.emittedGlsl).toBeUndefined();
    expect(entryOf(m, 'fs').io.outputs.map((f) => f.emittedGlsl)).toEqual([undefined]);
  });

  it('is absent on every field of a compute entry', () => {
    const e = reflect(moduleOf(COMPUTE)).entries[0]!;
    expect([...e.io.inputs, ...e.io.outputs].every((f) => !('emittedGlsl' in f))).toBe(true);
  });

  it.each([
    ['the pilot program', PILOT],
    ['a reserved word', RESERVED],
    ['a global', GLOBAL],
    ['a refused module', LINEAR],
  ])('is in the manifest as reflect() gives it: %s', (_label, source) => {
    const m = moduleOf(source);
    const manifest = buildManifest(m);
    for (const e of reflect(m).entries) {
      const packed = manifest.entries.find((p) => p.name === e.name)!;
      expect(packed.inputs).toEqual(e.io.inputs);
      expect(packed.outputs).toEqual(e.io.outputs);
    }
  });

  it.each([
    ['linear', LINEAR, /linear/, ['linear', 'center']],
    ['the sample sampling', SAMPLE_SAMPLING, /sample/, ['perspective', 'sample']],
  ])(
    'is absent where the GLSL tier refuses the entry, and interpolate stays: %s',
    (_label, source, refusal, interpolate) => {
      const m = moduleOf(source);
      expect(() => emitGlslModule(m, 'vertex')).toThrow(refusal);
      const vs = entryOf(m, 'vs');
      const fs = entryOf(m, 'fs');
      expect(vs.io.outputs.find((f) => f.location === 0)).toMatchObject({ interpolate });
      expect(fs.io.inputs.find((f) => f.location === 0)).toMatchObject({ interpolate });
      expect([...vs.io.outputs, ...fs.io.inputs].some((f) => 'emittedGlsl' in f)).toBe(false);
      const r = reflect(m);
      expect(r.vertex?.attributes.map((a) => 'emittedGlsl' in a)).toEqual([false]);
      const packed = buildManifest(m).entries.find((e) => e.name === 'vs')!;
      expect(packed.vertex?.attributes[0]).not.toHaveProperty('emittedGlsl');
      expect(packed.outputs).toEqual(vs.io.outputs);
      expect(buildManifest(m).entries.find((e) => e.name === 'fs')!.inputs).toEqual(fs.io.inputs);
    },
  );

  it('is absent on the refused stage only, and read from the stage that the writer emits', () => {
    const fragmentRefused = moduleOf(FRAGMENT_REFUSED);
    expect(() => emitGlslModule(fragmentRefused, 'fragment')).toThrow(/more than one sampler/);
    expect(glslNames(entryOf(fragmentRefused, 'vs').io.outputs)).toEqual(
      declared(fragmentRefused, 'vertex', 'out'),
    );
    expect(glslNames(entryOf(fragmentRefused, 'fs').io.inputs)).toEqual([undefined]);

    const vertexRefused = moduleOf(VERTEX_REFUSED);
    expect(() => emitGlslModule(vertexRefused, 'vertex')).toThrow(/more than one sampler/);
    expect(glslNames(entryOf(vertexRefused, 'vs').io.outputs)).toEqual([undefined]);
    expect(glslNames(entryOf(vertexRefused, 'fs').io.inputs)).toEqual(
      declared(vertexRefused, 'fragment', 'in'),
    );
  });

  it('is absent for every entry of a module that the lowering refuses, and reflect() does not throw', () => {
    const m = moduleOf(WHOLE_MODULE_REFUSED);
    expect(() => emitGlslModule(m, 'vertex')).toThrow(/read_write/);
    const r = reflect(m);
    expect(r.vertex?.attributes.map((a) => 'emittedGlsl' in a)).toEqual([false]);
    expect(
      r.entries.flatMap((e) => [...e.io.inputs, ...e.io.outputs]).some((f) => 'emittedGlsl' in f),
    ).toBe(false);
    const manifest = buildManifest(m);
    expect(manifest.entries.find((e) => e.name === 'vs')?.vertex?.attributes[0]).not.toHaveProperty(
      'emittedGlsl',
    );
  });
});
