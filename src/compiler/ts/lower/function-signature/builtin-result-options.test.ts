// Verifies: Rule 6.6, Rule 12.4
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const USE = '"use typeshade"\n';
const POS = 'vec4(0., 0., 0., 1.)';

const INTERPOLATE_RESULT =
  'The interpolate option belongs on a location<…> value: it says how a VARYING is ' +
  'interpolated, and a builtin<…> carries its own rule.';
const INTERPOLATE_FIELD =
  'The interpolate option belongs on a location<…> field: it says how a VARYING is ' +
  'interpolated, and a builtin<…> carries its own rule.';
const BLEND_SRC =
  "The blend_src option belongs on a location<…> field of a fragment entry's output: it picks " +
  'one source of a dual-source blend, and a builtin<…> has no source to pick.';
const CLIP_RESULT =
  '"vs" is a vertex entry, so it returns the position: a vec4, which is the position on its ' +
  'own, or a struct with a field typed builtin<"position">. It returns array<f32, 2>.';

const fragmentResult = (name: string, rest: string, body: string, declarations = ''): string =>
  `${USE}${declarations}@fragment export function fs(): builtin<"${name}", ${rest}> { return ${body}; }`;

const vertexResult = (rest: string): string =>
  `${USE}@vertex export function vs(): builtin<"position", ${rest}> { return ${POS}; }`;

const vertexField = (rest: string, name = 'position', body = POS): string =>
  `${USE}interface O { ${name === 'position' ? '' : 'p: builtin<"position">; '}q: builtin<"${name}", ${rest}>; }\n` +
  `@vertex export function vs(): O { return { ${name === 'position' ? '' : `p: ${POS}, `}q: ${body} }; }`;

describe('an option on a bare built-in result other than the position is refused (Rule 6.6)', () => {
  it.each([
    ['frag_depth', '0.5'],
    ['sample_mask', '1'],
  ])('refuses interpolate and blend_src on builtin<"%s"> in both halves', (name, body) => {
    const cases: [string, string, string][] = [
      ['{ interpolate: "flat" }', '', INTERPOLATE_RESULT],
      ['{ "interpolate": "flat" }', '', INTERPOLATE_RESULT],
      ['{ blend_src: 0 }', '', BLEND_SRC],
      ['Flat', 'type Flat = { interpolate: "flat" };\n', INTERPOLATE_RESULT],
      ['Opt', 'type Opt = { blend_src: 0 };\n', BLEND_SRC],
    ];
    for (const [options, declarations, sentence] of cases) {
      const halves = bothRefuse(
        fragmentResult(name, options, body, declarations),
        'TS8010',
        sentence,
      );
      expect(halves.result.wgsl).toBeUndefined();
      expect(halves.result.glsl).toBeUndefined();
      expect(halves.result.diagnostics).toHaveLength(1);
    }
  });

  it('refuses each option written beside another on a bare frag_depth result', () => {
    const halves = bothRefuse(
      fragmentResult('frag_depth', '{ interpolate: "flat", blend_src: 1 }', '0.5'),
      'TS8010',
      [INTERPOLATE_RESULT, BLEND_SRC],
    );
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('keeps the TS8020 of a vertex entry that returns a built-in that is not the position', () => {
    const halves = bothRefuse(
      `${USE}@vertex export function vs(): builtin<"clip_distances", array<f32, 2>, { interpolate: "flat" }> { return [0, 0]; }`,
      'TS8020',
      CLIP_RESULT,
    );
    expect(halves.result.diagnostics).toHaveLength(1);
  });
});

describe('the three-argument form of a refused option reads as one diagnostic (Rule 12.4)', () => {
  it.each([
    ['position, blend_src, vertex result', vertexResult('vec4, { blend_src: 0 }'), BLEND_SRC],
    [
      'position, interpolate, vertex result',
      vertexResult('vec4, { interpolate: "flat" }'),
      INTERPOLATE_RESULT,
    ],
    ['position, blend_src, struct field', vertexField('vec4, { blend_src: 0 }'), BLEND_SRC],
    [
      'position, interpolate, struct field',
      vertexField('vec4, { interpolate: "flat" }'),
      INTERPOLATE_FIELD,
    ],
    [
      'clip_distances, blend_src, struct field',
      vertexField('array<f32, 2>, { blend_src: 0 }', 'clip_distances', '[0, 0]'),
      BLEND_SRC,
    ],
    [
      'clip_distances, interpolate, struct field',
      vertexField('array<f32, 2>, { interpolate: "flat" }', 'clip_distances', '[0, 0]'),
      INTERPOLATE_FIELD,
    ],
    [
      'frag_depth, interpolate, fragment result',
      fragmentResult('frag_depth', 'f32, { interpolate: "flat" }', '0.5'),
      INTERPOLATE_RESULT,
    ],
    [
      'frag_depth, invariant, struct field',
      `${USE}interface O { d: builtin<"frag_depth", f32, { invariant: true }>; }\n` +
        '@fragment export function fs(): O { return { d: 0.5 }; }',
      'The invariant option belongs on builtin<"position">: it is WGSL\'s promise that this ' +
        'position is computed the same way in two pipelines, and no other output has that meaning.',
    ],
  ])('%s: one diagnostic in compile() and in the editor', (_name, source, sentence) => {
    const halves = bothRefuse(source, 'TS8010', sentence);
    expect(halves.result.wgsl).toBeUndefined();
    expect(halves.result.diagnostics).toHaveLength(1);
  });

  it('gives a fragment result that WGSL refuses its own TS8025 alone', () => {
    const halves = bothHalves(fragmentResult('vertex_index', 'u32, { interpolate: "flat" }', '1'));
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toMatch(/^typeshade TS8025: /);
    expect(halves.editor).toEqual(halves.compiler);
  });
});

describe('a built-in type behind a type alias gets the word of the form written in place (Rule 6.6)', () => {
  const aliasResult = (rest: string): string =>
    `${USE}type P = builtin<"frag_depth", ${rest}>;\n` +
    '@fragment export function fs(): P { return 0.5; }';
  const aliasField = (rest: string): string =>
    `${USE}type P = builtin<"frag_depth", ${rest}>;\ninterface O { d: P; }\n` +
    '@fragment export function fs(): O { return { d: 0.5 }; }';
  const inPlaceField = (rest: string): string =>
    `${USE}interface O { d: builtin<"frag_depth", ${rest}>; }\n` +
    '@fragment export function fs(): O { return { d: 0.5 }; }';

  it.each([
    ['interpolate', '{ interpolate: "flat" }', INTERPOLATE_RESULT, INTERPOLATE_FIELD],
    ['blend_src', '{ blend_src: 0 }', BLEND_SRC, BLEND_SRC],
    [
      'interpolate, three arguments',
      'f32, { interpolate: "flat" }',
      INTERPOLATE_RESULT,
      INTERPOLATE_FIELD,
    ],
    ['blend_src, three arguments', 'f32, { blend_src: 0 }', BLEND_SRC, BLEND_SRC],
  ])('%s: a result and a struct field by alias, as in place', (_name, rest, result, field) => {
    const inPlace = bothRefuse(
      `${USE}@fragment export function fs(): builtin<"frag_depth", ${rest}> { return 0.5; }`,
      'TS8010',
      result,
    );
    const viaAlias = bothRefuse(aliasResult(rest), 'TS8010', result);
    expect(viaAlias.compiler).toEqual(inPlace.compiler);
    expect(viaAlias.result.diagnostics).toHaveLength(1);
    const fieldInPlace = bothRefuse(inPlaceField(rest), 'TS8010', field);
    const fieldViaAlias = bothRefuse(aliasField(rest), 'TS8010', field);
    expect(fieldViaAlias.compiler).toEqual(fieldInPlace.compiler);
    expect(fieldViaAlias.result.diagnostics).toHaveLength(1);
  });
});

describe('an outer attribute type that wraps a written built-in is one refusal (Rule 12.4)', () => {
  const outside = (options: string): string =>
    `"${options}" is written where no entry input or output stands, and options mark an ` +
    "entry's input or output. Write them on an entry's parameter, result or struct field, or " +
    'remove them.';

  it.each([
    [
      'a result',
      `${USE}function h(): location<0, builtin<"position", vec4>, { interpolate: "flat" }> { return ${POS}; }`,
      '{ interpolate: "flat" }',
    ],
    [
      'a result of builtin around builtin',
      `${USE}function h(): builtin<"position", builtin<"position", vec4>, { invariant: true }> { return ${POS}; }`,
      '{ invariant: true }',
    ],
    [
      'a local',
      `${USE}function h(): f32 { const p: location<0, builtin<"position", vec4>, { interpolate: "flat" }> = ${POS}; return 1; }`,
      '{ interpolate: "flat" }',
    ],
  ])('%s: one TS8028 in both halves, with no migration warning', (_name, source, options) => {
    const halves = bothRefuse(source, 'TS8028', outside(options));
    expect(halves.result.diagnostics).toHaveLength(1);
  });
});

describe('two refused options of one bare result are two diagnostics (Rule 12.4)', () => {
  it('reports invariant and interpolate on a fragment frag_depth result, in both halves', () => {
    const halves = bothRefuse(
      fragmentResult('frag_depth', '{ interpolate: "flat", invariant: true }', '0.5'),
      'TS8010',
      [
        'The invariant option belongs on builtin<"position">: it is WGSL\'s promise that this ' +
          'position is computed the same way in two pipelines, and no other output has that meaning.',
        INTERPOLATE_RESULT,
      ],
    );
    expect(halves.result.diagnostics).toHaveLength(2);
  });
});

describe('the forms that stay accepted (Rule 6.6)', () => {
  it('takes builtin<"frag_depth"> with no option', () => {
    const halves = bothTake(
      `${USE}@fragment export function fs(): builtin<"frag_depth"> { return 0.5; }`,
    );
    expect(halves.result.wgsl).toContain('-> @builtin(frag_depth) f32');
  });

  it('takes builtin<"frag_depth", f32> with the migration warning alone', () => {
    const halves = bothHalves(fragmentResult('frag_depth', 'f32', '0.5'));
    expect(halves.compiler).toEqual([]);
    expect(halves.result.diagnostics.map((d) => d.code)).toEqual(['TS8028']);
    expect(halves.editor).toHaveLength(1);
    expect(halves.editor[0]).toMatch(/^typeshade TS8028: "frag_depth" has the type WGSL gives it/);
  });

  it('takes builtin<"position", { invariant: true }>', () => {
    const halves = bothTake(vertexResult('{ invariant: true }'));
    expect(halves.result.wgsl).toContain('-> @invariant @builtin(position) vec4<f32>');
  });

  it('takes builtin<"position", vec4, { invariant: true }> with the migration warning alone', () => {
    const halves = bothHalves(vertexResult('vec4, { invariant: true }'));
    expect(halves.compiler).toEqual([]);
    expect(halves.result.diagnostics.map((d) => d.code)).toEqual(['TS8028']);
    expect(halves.editor).toHaveLength(1);
    expect(halves.result.wgsl).toContain('-> @invariant @builtin(position) vec4<f32>');
  });

  it('takes interpolate and blend_src on location<…>', () => {
    const flat = bothTake(
      `${USE}@fragment export function fs(): location<0, vec4, { interpolate: "flat" }> { return ${POS}; }`,
    );
    expect(flat.result.wgsl).toContain('@interpolate(flat)');
    const blend = bothHalves(
      `${USE}interface F { a: location<0, vec4, { blend_src: 0 }>; b: location<0, vec4, { blend_src: 1 }>; }\n` +
        `@fragment export function fs(): F { return { a: ${POS}, b: ${POS} }; }`,
    );
    expect(blend.editor).toEqual([]);
    expect(blend.result.wgsl).toContain('@blend_src(1)');
  });
});
