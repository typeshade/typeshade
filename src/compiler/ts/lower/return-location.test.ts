import { describe, expect, it } from 'bun:test';
import { reflect } from '../../../core/reflect.js';
import { bothHalves, bothRefuse, bothTake, type BothHalves } from '../../../testing/both-halves.js';

const USE = '"use typeshade"\n';
const BOUND = '@location takes one integer literal from 0 to 2147483647: @location(0).';
const NON_NEGATIVE = '@location takes one non-negative integer literal: @location(0).';

const bare = (result: string): string =>
  `${USE}@fragment export function fs(): ${result} { return vec4(0.) }`;

const structForm = (number: string): string =>
  `${USE}class O { c!: location<${number}, vec4> }
@fragment export function fs(): O { return { c: vec4(0.) } }`;

const reflectedLocation = (halves: BothHalves): number | undefined =>
  reflect(halves.result.module!).entries.find((e) => e.name === 'fs')!.io.outputs[0]!.location;

describe('a bare fragment result takes the location it states', () => {
  it.each([['0'], ['1'], ['3'], ['2147483647']])('takes location<%s, vec4>', (n) => {
    const halves = bothTake(bare(`location<${n}, vec4>`));
    expect(halves.result.wgsl).toContain(`fn fs() -> @location(${n}) vec4<f32>`);
    expect(halves.result.glsl?.fragment).toContain(`layout(location = ${n}) out vec4`);
    expect(reflectedLocation(halves)).toBe(Number(n));
    expect(halves.hover('fs')).toContain(`returns a render target at @location(${n})`);
  });

  it.each([['vec4'], ['location<0, vec4>']])('keeps @location(0) for %s', (written) => {
    const halves = bothTake(bare(written));
    expect(halves.result.wgsl).toContain('fn fs() -> @location(0) vec4<f32>');
    expect(reflectedLocation(halves)).toBe(0);
  });

  it('keeps @location(0) for an inferred result', () => {
    const halves = bothTake(`${USE}@fragment export function fs() { return vec4(0.) }`);
    expect(halves.result.wgsl).toContain('fn fs() -> @location(0) vec4<f32>');
  });

  it('takes a scalar result at the written location', () => {
    const halves = bothTake(`${USE}@fragment export function fs(): location<2, f32> { return 0. }`);
    expect(halves.result.wgsl).toContain('fn fs() -> @location(2) f32');
  });

  it('gives the bare form and the struct form the same location', () => {
    const bareForm = bothTake(bare('location<3, vec4>'));
    const field = bothTake(structForm('3'));
    expect(reflectedLocation(bareForm)).toBe(3);
    expect(reflectedLocation(field)).toBe(3);
    expect(field.result.wgsl).toContain('@location(3) c: vec4<f32>');
    expect(field.result.glsl?.fragment).toContain('layout(location = 3) out vec4');
  });

  it.each([['-1'], ['0.5']])('refuses location<%s, vec4>', (n) => {
    bothRefuse(bare(`location<${n}, vec4>`), 'TS8028', NON_NEGATIVE);
  });

  it.each([['2147483648'], ['4294967296'], ['1e40']])('refuses location<%s, vec4>', (n) => {
    bothRefuse(bare(`location<${n}, vec4>`), 'TS8028', BOUND);
  });

  it.each([['0'], ['1']])('refuses { blend_src: %s } on a bare result', (n) => {
    bothRefuse(
      bare(`location<0, vec4, { blend_src: ${n} }>`),
      'TS8028',
      `The result of "fs" writes { blend_src: ${n} }; a dual-source blend mixes two colours, ` +
        `so both sit at the same location<…>. Return a struct that declares { blend_src: 0 } ` +
        `and { blend_src: 1 }.`,
    );
  });

  it('takes the struct pair that declares both blend sources', () => {
    const halves = bothHalves(`${USE}interface DualOut {
  color: location<0, vec4, { blend_src: 0 }>;
  mask: location<0, vec4, { blend_src: 1 }>;
}
@fragment export function fs(): DualOut {
  return { color: vec4(1.), mask: vec4(0.) };
}`);
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
    expect(halves.result.wgsl).toContain('enable dual_source_blending;');
    expect(halves.result.wgsl).toContain('@location(0) @blend_src(0) color: vec4<f32>');
    expect(halves.result.wgsl).toContain('@location(0) @blend_src(1) mask: vec4<f32>');
  });
});

const vertexBare = (result: string): string =>
  `${USE}@vertex export function vs(): ${result} { return vec4(0.) }`;

const fragmentBare = (result: string, value: string): string =>
  `${USE}@fragment export function fs(): ${result} { return ${value} }`;

describe('a bare entry result keeps the built-in it states', () => {
  it('keeps { invariant: true } on a vertex position', () => {
    const halves = bothTake(vertexBare('builtin<"position", { invariant: true }>'));
    expect(halves.result.wgsl).toContain('fn vs() -> @invariant @builtin(position) vec4<f32>');
    expect(halves.result.glsl?.vertex).toContain('invariant gl_Position;');
  });

  it('gives the bare form and the struct field the same attribute order', () => {
    const field = bothTake(`${USE}class O { p!: builtin<"position", { invariant: true }> }
@vertex export function vs(): O { return { p: vec4(0.) } }`);
    expect(field.result.wgsl).toContain('@invariant @builtin(position) p: vec4<f32>');
    expect(field.result.glsl?.vertex).toContain('invariant gl_Position;');
  });

  it.each([['vec4'], ['builtin<"position">']])('keeps a plain position for %s', (written) => {
    const halves = bothTake(vertexBare(written));
    expect(halves.result.wgsl).toContain('fn vs() -> @builtin(position) vec4<f32>');
    expect(halves.result.wgsl).not.toContain('@invariant');
    expect(halves.result.glsl?.vertex).not.toContain('invariant gl_Position;');
  });

  it('writes frag_depth as the depth and not as a colour', () => {
    const halves = bothTake(fragmentBare('builtin<"frag_depth">', '0.5'));
    expect(halves.result.wgsl).toContain('fn fs() -> @builtin(frag_depth) f32');
    expect(halves.result.wgsl).not.toContain('@location');
    expect(halves.result.glsl?.fragment).toContain('gl_FragDepth = 0.5;');
    expect(halves.hover('fs')).not.toContain('render target');
  });

  it('gives the bare frag_depth and the struct field the same GLSL', () => {
    const field = bothTake(`${USE}class O { d!: builtin<"frag_depth"> }
@fragment export function fs(): O { return { d: 0.5 } }`);
    const bareForm = bothTake(fragmentBare('builtin<"frag_depth">', '0.5'));
    expect(field.result.glsl?.fragment).toContain('gl_FragDepth = 0.5;');
    expect(bareForm.result.glsl?.fragment).toBe(field.result.glsl?.fragment);
  });

  it('refuses { invariant: true } on a bare frag_depth as the struct field does', () => {
    const halves = bothRefuse(
      fragmentBare('builtin<"frag_depth", { invariant: true }>', '0.5'),
      'TS8010',
      'The invariant option belongs on builtin<"position">: it is WGSL\'s promise that this position is computed the same way in two pipelines, and no other output has that meaning.',
    );
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('writes sample_mask as the sample mask', () => {
    const halves = bothHalves(fragmentBare('builtin<"sample_mask">', 'u32(1)'));
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
    expect(halves.result.wgsl).toContain('fn fs() -> @builtin(sample_mask) u32');
    expect(halves.result.wgsl).not.toContain('@location');
  });

  it('gives the bare sample_mask and the struct field the same GLSL result', () => {
    const field = bothHalves(`${USE}class O { m!: builtin<"sample_mask"> }
@fragment export function fs(): O { return { m: u32(1) } }`);
    const bareForm = bothHalves(fragmentBare('builtin<"sample_mask">', 'u32(1)'));
    expect(bareForm.result.glsl).toEqual(field.result.glsl);
    expect(bareForm.result.diagnostics.map((d) => [d.code, d.category, d.message])).toEqual(
      field.result.diagnostics.map((d) => [d.code, d.category, d.message]),
    );
  });

  it.each([
    ['f32', '0.5'],
    ['vec4', 'vec4(0.)'],
  ])('keeps %s as the colour at @location(0)', (t, v) => {
    const halves = bothTake(fragmentBare(t, v));
    expect(halves.result.wgsl).toContain(
      `fn fs() -> @location(0) ${t === 'f32' ? 'f32' : 'vec4<f32>'}`,
    );
  });
});

const UNKNOWN_TYPE = 'interpolate type "wavy" is not one WGSL has: perspective, linear, flat.';
const FLAT_SAMPLING = 'interpolate type "flat" takes the sampling first or either, not "centroid".';

const fieldForm = (written: string, value = 'vec4(0.)'): string =>
  `${USE}class O { a!: ${written} }
@fragment export function fs(): O { return { a: ${value} } }`;

const diagnosticsOf = (halves: BothHalves): readonly (readonly string[])[] => [
  halves.compiler,
  halves.editor,
];

describe('a bare fragment result takes the interpolate option it states', () => {
  it('emits { interpolate: "flat" } as the struct field does', () => {
    const halves = bothTake(bare('location<0, vec4, { interpolate: "flat" }>'));
    expect(halves.result.wgsl).toContain('fn fs() -> @location(0) @interpolate(flat) vec4<f32>');
    expect(reflectedLocation(halves)).toBe(0);
    const field = bothTake(fieldForm('location<0, vec4, { interpolate: "flat" }>'));
    expect(field.result.wgsl).toContain('@location(0) @interpolate(flat) a: vec4<f32>');
  });

  it('emits the two-value form as the struct field spells it', () => {
    const halves = bothTake(bare('location<0, vec4, { interpolate: ["linear", "centroid"] }>'));
    expect(halves.result.wgsl).toContain(
      'fn fs() -> @location(0) @interpolate(linear, centroid) vec4<f32>',
    );
    const field = bothTake(fieldForm('location<0, vec4, { interpolate: ["linear", "centroid"] }>'));
    expect(field.result.wgsl).toContain('@location(0) @interpolate(linear, centroid) a: vec4<f32>');
  });

  it('takes the option at a location other than 0, and a scalar result', () => {
    const at1 = bothTake(bare('location<1, vec4, { interpolate: "flat" }>'));
    expect(at1.result.wgsl).toContain('fn fs() -> @location(1) @interpolate(flat) vec4<f32>');
    expect(reflectedLocation(at1)).toBe(1);
    const scalar = bothTake(fragmentBare('location<0, f32, { interpolate: "flat" }>', '0.5'));
    expect(scalar.result.wgsl).toContain('fn fs() -> @location(0) @interpolate(flat) f32');
  });

  it('keeps a result without the option unchanged', () => {
    const halves = bothTake(bare('location<0, vec4>'));
    expect(halves.result.wgsl).toContain('fn fs() -> @location(0) vec4<f32>');
    expect(halves.result.wgsl).not.toContain('@interpolate');
  });

  it('takes an integer result with "flat" and without the option', () => {
    const flat = bothTake(fragmentBare('location<0, vec4u, { interpolate: "flat" }>', 'vec4u(0)'));
    expect(flat.result.wgsl).toContain('fn fs() -> @location(0) @interpolate(flat) vec4<u32>');
    const plain = bothTake(fragmentBare('location<0, vec4u>', 'vec4u(0)'));
    expect(plain.result.wgsl).toContain('fn fs() -> @location(0) vec4<u32>');
  });

  it('gives a bad type the sentence of the struct field', () => {
    const halves = bothHalves(bare('location<0, vec4, { interpolate: "wavy" }>'));
    const field = bothHalves(fieldForm('location<0, vec4, { interpolate: "wavy" }>'));
    expect(halves.compiler).toEqual([`typeshade TS8028: ${UNKNOWN_TYPE}`]);
    expect(halves.editor).toContain(`typeshade TS8028: ${UNKNOWN_TYPE}`);
    expect(diagnosticsOf(halves)).toEqual(diagnosticsOf(field));
  });

  it('gives a bad sampling the sentence of the struct field', () => {
    const written = 'location<0, vec4, { interpolate: ["flat", "centroid"] }>';
    const halves = bothRefuse(bare(written), 'TS8028', FLAT_SAMPLING);
    const field = bothRefuse(fieldForm(written), 'TS8028', FLAT_SAMPLING);
    expect(diagnosticsOf(halves)).toEqual(diagnosticsOf(field));
  });

  it('reports a bad type once', () => {
    const halves = bothHalves(bare('location<0, vec4, { interpolate: "wavy" }>'));
    expect(halves.result.diagnostics.filter((d) => d.code === 'TS8028')).toHaveLength(1);
  });
});

describe('GLSL gives a fragment output no interpolation qualifier', () => {
  it('declares the bare output and the struct field output without a qualifier', () => {
    const bareForm = bothTake(bare('location<0, vec4, { interpolate: "flat" }>'));
    const field = bothTake(fieldForm('location<0, vec4, { interpolate: "flat" }>'));
    expect(bareForm.result.glsl?.fragment).toContain('layout(location = 0) out vec4 _ret;');
    expect(field.result.glsl?.fragment).toContain('layout(location = 0) out vec4 a;');
    expect(bareForm.result.glsl?.fragment).not.toMatch(/\bflat\b[^\n]*\bout\b/);
    expect(field.result.glsl?.fragment).not.toMatch(/\bflat\b[^\n]*\bout\b/);
  });
});

describe('a bare fragment result of an integer type takes only a flat interpolation', () => {
  const INTEGER_SENTENCE = (name: string): string =>
    `${name} is "vec4u" at a location, so its interpolation is "flat"; "linear" is not one an ` +
    `integer has. Drop the interpolate option — it is derived from the type — or send an f32.`;
  const linear = 'location<0, vec4u, { interpolate: "linear" }>';

  it('refuses "linear" with the sentence of the struct field', () => {
    const halves = bothRefuse(fragmentBare(linear, 'vec4u(0)'), 'TS8003', INTEGER_SENTENCE('"fs"'));
    expect(halves.result.wgsl).toBeUndefined();
    bothRefuse(fieldForm(linear, 'vec4u(0)'), 'TS8003', INTEGER_SENTENCE('"O.a"'));
  });

  it('keeps its neighbours', () => {
    const flat = bothTake(fragmentBare('location<0, vec4u, { interpolate: "flat" }>', 'vec4u(0)'));
    expect(flat.result.wgsl).toContain('fn fs() -> @location(0) @interpolate(flat) vec4<u32>');
    bothTake(fragmentBare('location<0, vec4u>', 'vec4u(0)'));
    const float = bothTake(bare('location<0, vec4, { interpolate: "linear" }>'));
    expect(float.result.wgsl).toContain('fn fs() -> @location(0) @interpolate(linear) vec4<f32>');
  });
});
