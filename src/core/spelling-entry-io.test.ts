// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 6.6 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { bothHalves, bothTake } from '../testing/both-halves.js';
import { packModule } from '../compiler/ts/pack.js';
import { checkDrawnPair } from '../runtime/program/entry-checks.js';
import { GLSL_WRITER_GLOBALS } from './reserved-words.js';
import { planSpellings } from './spelling-plan.js';
import type { ModuleDecl } from './ir/index.js';
import type { Pack, PackGlDraw, PackGlVertex } from './manifest-types.js';

const HEADER = '"use typeshade";\n';
const POSITION = 'vec4(f32(i % 2) * 4. - 1., f32(i / 2) * 4. - 1., 0, 1)';
const INDEX = 'i: builtin<"vertex_index">';
const STORAGE = 'declare const st: storage<f32[]>;\n';

const ONE_MAIN = /has \d+ entries .* one main\(\)/u;

const packOf = (source: string): { pack: Pack; wgsl: string; module: ModuleDecl } => {
  const halves = bothHalves(HEADER + source);
  expect(halves.editor).toEqual([]);
  expect(halves.compiler.filter((d) => !ONE_MAIN.test(d))).toEqual([]);
  const { module, wgsl } = halves.result;
  return { pack: packModule(module, { console: false }), wgsl: wgsl ?? '', module };
};

const sourceOf = (stage: PackGlVertex | PackGlDraw | { readonly none: string }): string => {
  if ('vertex' in stage) return stage.vertex;
  if ('fragment' in stage) return stage.fragment;
  throw new Error(stage.none);
};

const vertexOf = (pack: Pack, entry: string): string => sourceOf(pack.gl!.vertices![entry]!);
const fragmentOf = (pack: Pack, entry: string): string => sourceOf(pack.gl!.draws![entry]!);

const fragmentBare = (
  w: string,
): string => `${STORAGE}interface O { p: builtin<"position">; ${w}: location<0, f32>; }
@vertex export function vs(${INDEX}): O { return { p: ${POSITION}, ${w}: 0.25 }; }
@fragment export function fs(${w}: location<0, f32>): vec4 { return vec4(${w} + st[0], 0, 0, 1); }
`;

const fragmentField = (
  w: string,
): string => `${STORAGE}interface O { p: builtin<"position">; ${w}: location<0, f32>; }
interface S { ${w}: location<0, f32>; }
@vertex export function vs(${INDEX}): O { return { p: ${POSITION}, ${w}: st[0] }; }
@fragment export function fs(s: S): vec4 { return vec4(s.${w} + st[0], 0, 0, 1); }
`;

const vertexInput = (
  w: string,
): string => `${STORAGE}@vertex export function vs(${INDEX}, ${w}: location<0, f32>): builtin<"position"> { return ${POSITION} * ${w} + vec4(st[0]); }
@fragment export function fs(): vec4 { return vec4(1); }
`;

const twoVertices = (
  w: string,
): string => `${STORAGE}interface A { p: builtin<"position">; ${w}: location<0, f32>; }
interface B { p: builtin<"position">; ${w}: location<0, f32>; k: location<1, f32>; }
interface S { ${w}: location<0, f32>; }
@vertex export function va(${INDEX}, ${w}: location<0, f32>): A { return { p: ${POSITION}, ${w}: ${w} }; }
@vertex export function vb(${INDEX}): B { return { p: ${POSITION}, ${w}: 0.5, k: st[0] }; }
@fragment export function fs(s: S): vec4 { return vec4(s.${w} + st[0], 0, 0, 1); }
`;

const declaresAuthored = (glsl: string, w: string): boolean =>
  new RegExp(`^(flat )?(in|out) \\w+ ${w};$`, 'mu').test(glsl);

describe('an entry parameter named like a name the GLSL writer declares (#2121)', () => {
  it('both halves take each author program that has one entry of each stage', () => {
    for (const source of [
      fragmentBare('_sfetch'),
      fragmentField('_sfetch'),
      vertexInput('_sfetch'),
    ])
      bothTake(HEADER + source);
  });

  it('fragment bare parameter: the vertex out and the fragment in take one fresh spelling', () => {
    const { pack, wgsl } = packOf(fragmentBare('_sfetch'));
    const vertex = vertexOf(pack, 'vs');
    const fragment = fragmentOf(pack, 'fs');
    expect(vertex).toContain('out float _sfetch_;');
    expect(vertex).toContain('_sfetch_ = 0.25;');
    expect(fragment).toContain('in float _sfetch_;');
    expect(fragment).toContain('float _sfetch(sampler2D t, int i) {');
    expect(fragment).toContain('_ret = vec4((_sfetch_ + _sfetch(st, int(0))), 0.0, 0.0, 1.0);');
    expect(wgsl).toContain('_sfetch: f32');
    expect(wgsl).not.toContain('_sfetch_');
  });

  it('fragment struct field and the matching vertex out field', () => {
    const { pack } = packOf(fragmentField('_sfetch'));
    const vertex = vertexOf(pack, 'vs');
    const fragment = fragmentOf(pack, 'fs');
    expect(vertex).toContain('out float _sfetch_;');
    expect(vertex).toContain('_sfetch_ = _sfetch(st, int(0));');
    expect(fragment).toContain('in float _sfetch_;');
    expect(fragment).toContain('_ret = vec4((_sfetch_ + _sfetch(st, int(0))), 0.0, 0.0, 1.0);');
  });

  it('vertex input: the attribute keeps the spelling that its prefix gives', () => {
    const { pack } = packOf(vertexInput('_sfetch'));
    const vertex = vertexOf(pack, 'vs');
    expect(vertex).toContain('layout(location = 0) in float a0_sfetch;');
    expect(vertex).toContain('float _sfetch(sampler2D t, int i) {');
    expect(vertex).not.toContain('_sfetch_');
  });

  it('two vertex entries and one fragment entry: every stage names the varying alike', () => {
    const { pack } = packOf(twoVertices('_sfetch'));
    const first = vertexOf(pack, 'va');
    const second = vertexOf(pack, 'vb');
    const fragment = fragmentOf(pack, 'fs');
    expect(first).toContain('layout(location = 0) in float a0_sfetch_;');
    expect(first).toContain('out float _sfetch_;');
    expect(first).not.toContain('float _sfetch(');
    expect(second).toContain('out float _sfetch_;');
    expect(second).toContain('float _sfetch(sampler2D t, int i) {');
    expect(fragment).toContain('in float _sfetch_;');
    expect(fragment).toContain('float _sfetch(sampler2D t, int i) {');
  });

  it.each([...GLSL_WRITER_GLOBALS])(
    '%s: no stage declares the authored name as an in or out variable',
    (w) => {
      for (const source of [fragmentBare(w), fragmentField(w), vertexInput(w), twoVertices(w)]) {
        const { pack } = packOf(source);
        for (const stage of [
          ...Object.values(pack.gl!.vertices!),
          ...Object.values(pack.gl!.draws!),
        ])
          expect(declaresAuthored(sourceOf(stage), w)).toBe(false);
      }
    },
  );

  it('keeps the authored name in the manifest, and the pair passes checkDrawnPair', () => {
    const { pack } = packOf(twoVertices('_sfetch'));
    const entry = (name: string) => pack.entries.find((e) => e.name === name)!;
    expect(entry('fs').inputs!.map((io) => io.name)).toEqual(['_sfetch']);
    expect(entry('vb').outputs!.map((io) => io.name)).toContain('_sfetch');
    expect(() => checkDrawnPair(entry('va'), entry('fs'), 'P')).not.toThrow();
    expect(() => checkDrawnPair(entry('vb'), entry('fs'), 'P')).not.toThrow();
  });

  it('keeps the CPU oracle on the authored name', () => {
    const { result } =
      bothTake(`${HEADER}interface O { p: builtin<"position">; _sfetch: location<0, f32>; }
@vertex export function vs(${INDEX}): O { return { p: ${POSITION}, _sfetch: 0.25 }; }
@fragment export function fs(_sfetch: location<0, f32>): vec4 { return vec4(_sfetch, 0, 0, 1); }
`);
    expect(result.eval('fs', [0.5])).toEqual([0.5, 0, 0, 1]);
  });

  it('plans one members table for both stages, on GLSL only', () => {
    const plan = planSpellings(packOf(twoVertices('_sfetch')).module);
    expect(plan.glsl.members.get('_sfetch')).toBe('_sfetch_');
    expect(plan.wgsl.members.size).toBe(0);
  });

  it('leaves a parameter that no writer name touches as it was', () => {
    const { pack } = packOf(fragmentBare('y'));
    expect(vertexOf(pack, 'vs')).toContain('out float y;');
    expect(fragmentOf(pack, 'fs')).toContain('in float y;');
  });
});

describe('a name of a GLSL built-in function, authored beside a read of it (#2121)', () => {
  const { result } = bothTake(`${HEADER}let texelFetch: f32 = 2.;
interface mix { a: f32; }
declare const textureSize: override<f32>;
${STORAGE}const s: mix = { a: 1. };
@fragment export function fs(): vec4 { return vec4(texelFetch + textureSize + s.a + st[0], 0., 0., 1.); }
`);
  const fragment = result.glsl!.fragment;

  it('a module variable named texelFetch is spelled texelFetch_', () => {
    expect(fragment).toContain('float texelFetch_ = 2.0;');
    expect(fragment).toContain('return texelFetch(t, ivec2(i % w, i / w), 0).r;');
  });

  it('a struct named mix is spelled mix_', () => {
    expect(fragment).toContain('struct mix_ {');
    expect(fragment).toContain('const mix_ s = mix_(1.0);');
  });

  it('an override named textureSize is spelled textureSize_', () => {
    expect(fragment).toContain('#define textureSize_ 0.0');
    expect(fragment).toContain('int w = textureSize(t, 0).x;');
  });
});
