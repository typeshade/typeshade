// Verifies: Rule 11.10 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import type { ModuleDecl } from './ir/index.js';
import { reflect, type EntryIoField, type Interpolation } from './reflect.js';
import { buildManifest } from './manifest.js';
import { emitModule } from './emit.js';
import { wgslBackend } from './backends/wgsl.js';
import { emitGlslModule } from './backends/glsl.js';

const moduleOf = (source: string): ModuleDecl => {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return r.module;
};

const PILOT = `"use typeshade";
interface VsIn { position: location<0, vec2>; }
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
  flatId: location<1, u32>;
  nsp: location<2, vec2, { interpolate: ["perspective", "centroid"] }>;
}
@vertex export function vs(v: VsIn): VsOut {
  return { pos: vec4(v.position, 0., 1.), uv: v.position, flatId: u32(1), nsp: v.position };
}
interface Color { color: location<0, vec4>; }
@fragment export function fs(i: VsOut): Color {
  return { color: vec4(i.uv, f32(i.flatId), i.nsp.x) };
}
@compute([64]) export function main(id: builtin<"global_invocation_id">) {}
`;

const oneVarying = (type: string, options: string): string => `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  v: location<0, ${type}${options === '' ? '' : `, { interpolate: ${options} }`}>;
}
@vertex export function vs(p: location<0, vec2>): VsOut {
  return { pos: vec4(p, 0., 1.), v: ${type === 'u32' ? 'u32(1)' : 'vec2(0.)'} };
}
interface Color { color: location<0, vec4>; }
@fragment export function fs(i: VsOut): Color {
  return { color: vec4(${type === 'u32' ? 'f32(i.v)' : 'i.v.x'}, 0., 0., 1.) };
}
`;

const entryIo = (m: ModuleDecl, name: string) =>
  reflect(m).entries.find((e) => e.name === name)!.io;

const glslQualifier = (m: ModuleDecl, stage: 'vertex' | 'fragment', name: string): string => {
  const line = emitGlslModule(m, stage)
    .split('\n')
    .find((l) => new RegExp(`\\b(?:in|out) \\w+ ${name};$`).test(l));
  return line!
    .replace(/^layout\(location = \d+\) /, '')
    .replace(/(?:in|out) \w+ \w+;$/, '')
    .trim();
};

const wgslAttribute = (m: ModuleDecl, name: string): string | undefined =>
  new RegExp(`@location\\(\\d+\\)(?: @interpolate\\(([^)]*)\\))? ${name}:`).exec(
    emitModule(m, wgslBackend),
  )?.[1];

const fromGlsl = (qualifier: string): Interpolation => {
  const words = qualifier.split(' ').filter((w) => w !== '');
  if (words.includes('flat')) return ['flat', 'first'];
  return ['perspective', words.includes('centroid') ? 'centroid' : 'center'];
};

const fromWgsl = (attribute: string | undefined): Interpolation => {
  if (attribute === undefined) return ['perspective', 'center'];
  const [type, sampling] = attribute.split(',').map((w) => w.trim());
  return [
    type as Interpolation[0],
    (sampling ?? (type === 'flat' ? 'first' : 'center')) as Interpolation[1],
  ];
};

describe('EntryIoField.interpolate (Proposal 0175, P1)', () => {
  it('is the pilot repro after the change: the outputs of the vertex entry', () => {
    expect(entryIo(moduleOf(PILOT), 'vs').outputs).toEqual<EntryIoField[]>([
      { name: 'pos', emitted: 'pos', type: 'vec4<f32>', builtin: 'position' },
      {
        name: 'uv',
        emitted: 'uv',
        emittedGlsl: 'uv',
        type: 'vec2<f32>',
        location: 0,
        interpolate: ['perspective', 'center'],
      },
      {
        name: 'flatId',
        emitted: 'flatId',
        emittedGlsl: 'flatId',
        type: 'u32',
        location: 1,
        interpolate: ['flat', 'first'],
      },
      {
        name: 'nsp',
        emitted: 'nsp',
        emittedGlsl: 'nsp',
        type: 'vec2<f32>',
        location: 2,
        interpolate: ['perspective', 'centroid'],
      },
    ]);
  });

  it('is on the inputs of the fragment entry, equal to the outputs of the vertex entry', () => {
    const m = moduleOf(PILOT);
    const varyings = (fields: readonly EntryIoField[]) =>
      fields.filter((f) => f.builtin === undefined);
    expect(varyings(entryIo(m, 'fs').inputs)).toEqual(varyings(entryIo(m, 'vs').outputs));
  });

  it('is absent on a builtin, a vertex input, a fragment output and every field of a compute entry', () => {
    const m = moduleOf(PILOT);
    const fields = [
      ...entryIo(m, 'vs').inputs,
      ...entryIo(m, 'fs').outputs,
      ...entryIo(m, 'main').inputs,
      ...entryIo(m, 'main').outputs,
      ...[...entryIo(m, 'vs').outputs, ...entryIo(m, 'fs').inputs].filter(
        (f) => f.builtin !== undefined,
      ),
    ];
    expect(fields.length).toBe(5);
    expect(fields.filter((f) => 'interpolate' in f)).toEqual([]);
  });

  it.each([
    ['no option', 'vec2', '', ['perspective', 'center']],
    ['"perspective"', 'vec2', '"perspective"', ['perspective', 'center']],
    ['"flat"', 'vec2', '"flat"', ['flat', 'first']],
    ['a centroid sampling', 'vec2', '["perspective", "centroid"]', ['perspective', 'centroid']],
    ['"flat" with "either"', 'vec2', '["flat", "either"]', ['flat', 'either']],
    ['an integer varying', 'u32', '', ['flat', 'first']],
    ['an integer varying written "flat"', 'u32', '"flat"', ['flat', 'first']],
  ] as const)(
    'for %s is the qualifier of the GLSL and the attribute of the WGSL',
    (_what, type, options, want) => {
      const m = moduleOf(oneVarying(type, options));
      expect(entryIo(m, 'vs').outputs.find((f) => f.name === 'v')?.interpolate).toEqual(want);
      expect(entryIo(m, 'fs').inputs.find((f) => f.name === 'v')?.interpolate).toEqual(want);
      const qualifier = glslQualifier(m, 'vertex', 'v');
      expect(qualifier === 'flat' || qualifier.startsWith('smooth') || qualifier === '').toBe(true);
      expect(glslQualifier(m, 'fragment', 'v')).toBe(qualifier);
      if (options !== '["flat", "either"]') expect(fromGlsl(qualifier)).toEqual(want);
      expect(fromWgsl(wgslAttribute(m, 'v'))).toEqual(want);
    },
  );

  it('spells `smooth centroid` for a centroid varying and `flat` for an integer one', () => {
    const m = moduleOf(PILOT.replace(/@compute.*\n/, ''));
    expect(glslQualifier(m, 'vertex', 'nsp')).toBe('smooth centroid');
    expect(glslQualifier(m, 'vertex', 'flatId')).toBe('flat');
    expect(wgslAttribute(m, 'nsp')).toBe('perspective, centroid');
    expect(wgslAttribute(m, 'flatId')).toBe('flat');
  });

  it.each([
    ['linear', '"linear"', ['linear', 'center']],
    ['a sample sampling', '["perspective", "sample"]', ['perspective', 'sample']],
  ] as const)(
    'reports %s, which the WGSL spells and the GLSL tier refuses at emit',
    (_what, options, want) => {
      const m = moduleOf(oneVarying('vec2', options));
      expect(entryIo(m, 'vs').outputs.find((f) => f.name === 'v')?.interpolate).toEqual(want);
      expect(fromWgsl(wgslAttribute(m, 'v'))).toEqual(want);
      expect(() => emitGlslModule(m, 'vertex')).toThrow(/not supported yet by the GLSL backend/);
    },
  );
});

describe('the manifest follows reflect() (Proposal 0175, Rule 11.10, Rule 12.7)', () => {
  it('carries schema 5 and each field of each entry as reflect() reports it', () => {
    const m = moduleOf(PILOT);
    const p = buildManifest(m);
    expect(p.schema).toBe(5);
    const r = reflect(m);
    expect(p.entries.map((e) => [e.name, e.inputs, e.outputs])).toEqual(
      r.entries.map((e) => [e.name, e.io.inputs, e.io.outputs]),
    );
    const nsp = p.entries.find((e) => e.name === 'vs')?.outputs?.find((f) => f.name === 'nsp');
    expect(nsp).toEqual({
      name: 'nsp',
      emitted: 'nsp',
      emittedGlsl: 'nsp',
      type: 'vec2<f32>',
      location: 2,
      interpolate: ['perspective', 'centroid'],
    });
  });

  it('carries the tuple on a varying with no authored option', () => {
    const p = buildManifest(moduleOf(oneVarying('u32', '')));
    expect(
      p.entries.find((e) => e.name === 'fs')?.inputs?.find((f) => f.name === 'v'),
    ).toMatchObject({ interpolate: ['flat', 'first'] });
  });
});
