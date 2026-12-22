// Verifies: Rule 6.8, Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import type { ModuleDecl } from './ir/index.js';
import { reflect } from './reflect.js';
import { buildManifest } from './manifest.js';
import { emitGlslModule } from './backends/glsl.js';
import { vertexLayouts } from './vertex-attributes.js';

const FRAGMENT = `
interface Color { color: location<0, vec4>; }
@fragment export function fs(i: VsOut): Color {
  return { color: vec4(i.uv, 0., 1.) };
}
`;

const moduleOf = (source: string): ModuleDecl => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return r.module;
};

const declaredInputs = (m: ModuleDecl): Map<number, string> =>
  new Map(
    [...emitGlslModule(m, 'vertex').matchAll(/^layout\(location = (\d+)\) in \w+ (\w+);$/gm)].map(
      ([, location, name]) => [Number(location), name!],
    ),
  );

const PILOT = `"use typeshade";
interface VsIn { position: location<0, vec2>; }
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), uv: v.position };
}${FRAGMENT}`;

const COLLIDING = `"use typeshade";
const a_q = vec2(1., 2.);
interface VsIn { p: location<0, vec2>; q: location<1, vec2>; r: location<2, vec2>; }
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
  a_p: location<1, vec2>;
}
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.p + v.q + a_q, 0., 1.), uv: v.r, a_p: v.p };
}${FRAGMENT}`;

const UNDERSCORE = `"use typeshade";
interface VsIn { _p: location<0, vec2>; __q: location<1, vec2>; _: location<2, vec2>; }
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v._p + v.__q, 0., 1.), uv: v._ };
}${FRAGMENT}`;

const RESERVED = `"use typeshade";
interface VsIn {
  class: location<0, vec2>;
  sample: location<1, f32>;
  texture: location<2, vec2>;
  x__y: location<3, vec2>;
  gl_z: location<4, vec2>;
}
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.class + v.texture + v.x__y + v.gl_z, v.sample, 1.), uv: v.class };
}${FRAGMENT}`;

const TWO_VERTEX_ENTRIES = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function first(v: builtin<"vertex_index">): VsOut {
  return { pos: vec4(f32(v), 0., 0., 1.), uv: vec2(0.) };
}
@vertex export function second(p: location<0, vec2>, _id: location<1, u32>): VsOut {
  return { pos: vec4(p, f32(_id), 1.), uv: p };
}${FRAGMENT}`;

const LINEAR = `"use typeshade";
interface VsIn { position: location<0, vec2>; }
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2, { interpolate: "linear" }>;
}
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), uv: v.position };
}${FRAGMENT}`;

describe('VertexAttr.emittedGlsl (Proposal 0175, P2)', () => {
  it('is the name the pilot program declares: the proposal example, before and after', () => {
    const m = moduleOf(PILOT);
    expect(reflect(m).vertex?.attributes[0]).toEqual({
      name: 'position',
      emitted: 'position',
      emittedGlsl: 'a_position',
      location: 0,
      type: 'vec2<f32>',
      offset: 0,
    });
    expect(emitGlslModule(m, 'vertex')).toContain('layout(location = 0) in vec2 a_position;');
  });

  it.each([
    ['a colliding name', COLLIDING],
    ['a name that starts with an underscore', UNDERSCORE],
    ['a reserved word', RESERVED],
  ])('is the `in` declaration of the emitted GLSL, for %s', (_what, source) => {
    const m = moduleOf(source);
    const attributes = reflect(m).vertex!.attributes;
    expect(attributes.length).toBeGreaterThanOrEqual(3);
    const declared = declaredInputs(m);
    expect(attributes.map((a) => [a.location, a.emittedGlsl])).toEqual(
      attributes.map((a) => [a.location, declared.get(a.location)]),
    );
  });

  it('is not always a_ and the authored name', () => {
    const names = (source: string): (string | undefined)[] =>
      reflect(moduleOf(source)).vertex!.attributes.map((a) => a.emittedGlsl);
    expect(names(UNDERSCORE)[0]).toBe('a0_p');
    expect(names(RESERVED)).not.toEqual(
      ['class', 'sample', 'texture', 'x__y', 'gl_z'].map((n) => `a_${n}`),
    );
    expect(names(COLLIDING)).toEqual(['a_p0', 'a_q_', 'a_r']);
  });

  it.each([PILOT, COLLIDING, UNDERSCORE, RESERVED])(
    'is the one the manifest carries, with emitted, for each attribute',
    (source) => {
      const m = moduleOf(source);
      const r = reflect(m);
      const p = buildManifest(m);
      const vs = p.entries.find((e) => e.stage === 'vertex')!;
      const asRecord = (a: { name: string; emitted: string; emittedGlsl?: string }): unknown => [
        a.name,
        a.emitted,
        a.emittedGlsl,
      ];
      expect(vs.vertex!.attributes.map(asRecord)).toEqual(r.vertex!.attributes.map(asRecord));
      expect(p.vertexLayout).toEqual(vs.vertex);
      expect(vs.vertex!.arrayStride).toBe(r.vertex!.arrayStride);
    },
  );

  it('is given for each vertex entry, and reflect() reports the first with attributes', () => {
    const m = moduleOf(TWO_VERTEX_ENTRIES);
    const layouts = vertexLayouts(m);
    expect([...layouts.keys()]).toEqual(['second']);
    const p = buildManifest(m);
    expect(p.entries.find((e) => e.name === 'first')?.vertex).toBeUndefined();
    expect(
      p.entries.find((e) => e.name === 'second')?.vertex?.attributes.map((a) => a.emittedGlsl),
    ).toEqual(reflect(m).vertex!.attributes.map((a) => a.emittedGlsl));
    expect(reflect(m).vertex!.attributes.map((a) => a.emittedGlsl)).toEqual(['a_p', 'a0_id']);
  });

  it('is absent for a module the GLSL tier refuses, and reflect() does not throw', () => {
    const m = moduleOf(LINEAR);
    expect(() => emitGlslModule(m, 'vertex')).toThrow(/linear/);
    const attribute = reflect(m).vertex?.attributes[0];
    expect(attribute).toEqual({
      name: 'position',
      emitted: 'position',
      location: 0,
      type: 'vec2<f32>',
      offset: 0,
    });
    expect(attribute).not.toHaveProperty('emittedGlsl');
    const packed = buildManifest(m).entries.find((e) => e.stage === 'vertex')?.vertex
      ?.attributes[0];
    expect(packed).toMatchObject({ emitted: 'position' });
    expect(packed).not.toHaveProperty('emittedGlsl');
    expect(vertexLayouts(m).get('vs')?.attributes[0]).not.toHaveProperty('emittedGlsl');
  });

  it('is present when only the fragment stage is refused: the vertex shader exists', () => {
    const m = moduleOf(`"use typeshade";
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
}`);
    expect(() => emitGlslModule(m, 'fragment')).toThrow(/more than one sampler/);
    expect(reflect(m).vertex?.attributes[0]?.emittedGlsl).toBe('a_position');
    expect(buildManifest(m).entries.find((e) => e.stage === 'vertex')?.vertex).toEqual(
      expect.objectContaining({
        attributes: [expect.objectContaining({ emittedGlsl: 'a_position' })],
      }),
    );
  });
});
