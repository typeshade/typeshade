// Verifies: Rule 3.4, Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import { packModule } from '../../../compiler/ts/pack.js';
import type { ModuleDecl } from '../../ir/index.js';
import { reflect } from '../../reflect.js';
import { buildManifest } from '../../manifest.js';
import { glslSourcesOf } from '../../manifest/glsl-entries.js';
import { minify } from '../../../emit-prod.js';

const moduleOf = (source: string): ModuleDecl => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return r.module;
};

const declarations = (glsl: string, direction: 'in' | 'out'): string[] =>
  [
    ...glsl.matchAll(
      /^(?:layout\(location = \d+\) )?(?:(?:flat|smooth|centroid) )*(in|out) \w+ (\w+);$/gm,
    ),
  ]
    .filter(([, d]) => d === direction)
    .map(([, , name]) => name!);

const STAGES = `
interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(p: location<0, vec2>): VsOut { return { pos: vec4(p, 0., 1.), uv: p }; }
@fragment export function fs(i: VsOut): location<0, vec4> { return vec4(i.uv, 0., 1.); }`;

const NON_PORTABLE_COMPUTE = `"use typeshade";
@compute([8]) export function cs(g: builtin<"global_invocation_id">): void { let x = g.x; }${STAGES}`;

const STORAGE_COMPUTE = `"use typeshade";
declare const data: storage<array<f32>, "read_write">;
@compute([8]) export function cs(g: builtin<"global_invocation_id">): void { data[g.x] = 1.; }${STAGES}`;

const COLLIDING_GLOBAL = `"use typeshade";
const a_p = 3.;
declare const data: storage<array<f32>, "read_write">;
@compute([8]) export function cs(g: builtin<"global_invocation_id">): void { data[g.x] = a_p; }${STAGES}`;

const WITH_KERNEL = `"use typeshade";
export function k(out: array<f32>, x: array<f32>): void {
  for (let i: u32 = 0; i < out.length; i++) out[i] = f32(x.length);
}
@compute([8]) export function cs(g: builtin<"global_invocation_id">): void { let x = g.x; }${STAGES}`;

const shippedNames = (m: ModuleDecl, options = {}) => {
  const pack = packModule(m, options);
  const vsSource = pack.gl!.vertices!['vs'] as { vertex: string };
  const fsSource = pack.gl!.draws!['fs'] as { fragment: string };
  return { pack, vsSource: vsSource.vertex, fsSource: fsSource.fragment };
};

describe('the names and the GLSL of an entry come from one lowering (Proposal 0175, B2)', () => {
  it.each([
    ['a non-portable compute entry', NON_PORTABLE_COMPUTE],
    ['a compute entry that writes read_write storage', STORAGE_COMPUTE],
    ['a compute entry that reads a global named like an attribute', COLLIDING_GLOBAL],
  ])('is present, and equals what the shipped GLSL declares: %s', (_label, source) => {
    const m = moduleOf(source);
    const { pack, vsSource, fsSource } = shippedNames(m);
    const vs = pack.entries.find((e) => e.name === 'vs')!;
    const fs = pack.entries.find((e) => e.name === 'fs')!;
    const attributes = vs.vertex!.attributes.map((a) => a.emittedGlsl);
    expect(attributes).not.toContain(undefined);
    const declaredAttributes = [...vsSource.matchAll(/^layout\(location = \d+\) in \w+ (\w+);$/gm)];
    expect(attributes).toEqual(declaredAttributes.map(([, name]) => name));
    expect(
      vs.outputs!.filter((f) => f.interpolate !== undefined).map((f) => f.emittedGlsl),
    ).toEqual(declarations(vsSource, 'out'));
    expect(fs.inputs!.filter((f) => f.interpolate !== undefined).map((f) => f.emittedGlsl)).toEqual(
      declarations(fsSource, 'in'),
    );
    const r = reflect(m);
    for (const e of r.entries) {
      const packed = pack.entries.find((p) => p.name === e.name)!;
      expect(packed.inputs).toEqual(e.io.inputs);
      expect(packed.outputs).toEqual(e.io.outputs);
    }
    expect(r.vertex!.attributes.map((a) => [a.name, a.emitted, a.emittedGlsl])).toEqual(
      vs.vertex!.attributes.map((a) => [a.name, a.emitted, a.emittedGlsl]),
    );
  });

  it('lowers once for the manifest: its sources are those of glslSourcesOf', () => {
    const m = moduleOf(NON_PORTABLE_COMPUTE);
    const sources = glslSourcesOf(m, undefined, true);
    const pack = buildManifest(m);
    expect(pack.glsl).toEqual(sources.glsl);
    expect([...sources.entries.keys()]).toEqual(['vs', 'fs']);
    expect(sources.entries.get('vs')?.names?.attributes.get('p')).toBe('a_p');
  });

  it('holds one option set on a module with kernels, an fp64 flavor and a plugin', () => {
    const m = moduleOf(WITH_KERNEL);
    for (const fp64Flavor of ['float', 'integer'] as const) {
      const options = { emit: { fp64Flavor, plugins: [minify()] } };
      const { pack, vsSource } = shippedNames(m, options);
      const plain = packModule(m, { emit: { fp64Flavor } });
      const r = reflect(m, { fp64Flavor });
      const vs = pack.entries.find((e) => e.name === 'vs')!;
      expect(vs.vertex!.attributes.map((a) => a.emittedGlsl)).toEqual(
        r.vertex!.attributes.map((a) => a.emittedGlsl),
      );
      expect(vs.outputs).toEqual(r.entries.find((e) => e.name === 'vs')!.io.outputs);
      expect(plain.entries.find((e) => e.name === 'vs')!.vertex).toEqual(vs.vertex);
      expect(vsSource.length).toBeGreaterThan(0);
    }
  });
});
