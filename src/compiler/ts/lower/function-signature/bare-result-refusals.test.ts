// Verifies: Rule 8.2, Rule 6.6
import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const USE = '"use typeshade"\n';

const vertex = (result: string, body = 'vec4(0.)'): string =>
  `${USE}@vertex export function vs(): ${result} { return ${body} }`;

const fragment = (result: string, body = 'vec4(0.)'): string =>
  `${USE}@fragment export function fs(): ${result} { return ${body} }`;

const INVARIANT =
  'The invariant option belongs on builtin<"position">: it is WGSL\'s promise that this ' +
  'position is computed the same way in two pipelines, and no other output has that meaning.';

const locationOnVertex = (number: string, value: string): string =>
  `"vs" is a vertex entry, so it returns the position, and a value is the position or a ` +
  `location, never both. The result is written location<${number}, …>. Return a vec4 for ` +
  `the position, or a struct with a field typed builtin<"position"> and a field typed ` +
  `location<${number}, ${value}>.`;

const notFragmentOutput = (name: string, place: string): string =>
  `Builtin "${name}" is not a valid fragment output; it is a ${place}.`;

const entryLine = (wgsl: string | undefined, name: string): string | undefined =>
  wgsl?.split('\n').find((line) => line.includes(`fn ${name}(`));

const typeshadeOnly = (lines: readonly string[]): string[] =>
  lines.filter((line) => line.startsWith('typeshade '));

describe('a vertex result written at a location is refused (Rule 8.2)', () => {
  it.each([
    ['location<0, vec4>', 'vec4(0.)', '0', 'vec4'],
    ['location<3, vec4>', 'vec4(0.)', '3', 'vec4'],
    ['location<0, vec4, { interpolate: "flat" }>', 'vec4(0.)', '0', 'vec4'],
    ['location<0, vec4, { blend_src: 1 }>', 'vec4(0.)', '0', 'vec4'],
    ['location<0, vec4u>', 'vec4u(0)', '0', 'vec4u'],
    ['location<0, vec4i>', 'vec4i(0)', '0', 'vec4i'],
    ['location<0, vec2>', 'vec2(0.)', '0', 'vec2'],
  ])('refuses %s with one TS8020', (written, body, number, value) => {
    const halves = bothRefuse(vertex(written, body), 'TS8020', locationOnVertex(number, value));
    expect(halves.result.wgsl).toBeUndefined();
    expect(halves.compiler).toHaveLength(1);
  });

  it('gives a location and an invariant option on a vertex result the location refusal alone', () => {
    const halves = bothRefuse(
      vertex('location<0, vec4, { invariant: true }>'),
      'TS8020',
      locationOnVertex('0', 'vec4'),
    );
    expect(halves.editor).toHaveLength(1);
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('prints the number as it is written', () => {
    bothRefuse(
      vertex('location<2147483647, vec4>'),
      'TS8020',
      locationOnVertex('2147483647', 'vec4'),
    );
  });
});

describe('a vertex result that stays valid (Rule 8.2)', () => {
  it.each([['vec4'], ['builtin<"position">']])('takes %s', (written) => {
    const halves = bothTake(vertex(written));
    expect(entryLine(halves.result.wgsl, 'vs')).toContain('-> @builtin(position) vec4<f32> {');
  });

  it('takes builtin<"position", { invariant: true }> and emits the invariant position', () => {
    const halves = bothTake(vertex('builtin<"position", { invariant: true }>'));
    expect(entryLine(halves.result.wgsl, 'vs')).toContain(
      '-> @invariant @builtin(position) vec4<f32> {',
    );
  });

  it('takes a location field with an option beside the position in a struct', () => {
    const halves = bothTake(
      `${USE}interface O {
  pos: builtin<"position">;
  a: location<0, vec4, { interpolate: "flat" }>;
}
@vertex export function vs(): O { return { pos: vec4(0.), a: vec4(1.) } }`,
    );
    expect(halves.result.wgsl).toContain('@location(0) @interpolate(flat) a: vec4<f32>');
  });
});

describe('invariant on a bare result that is not a vertex position is refused (Rule 6.6)', () => {
  it.each([
    ['location<0, vec4, { invariant: true }>', 'vec4(0.)'],
    ['builtin<"frag_depth", { invariant: true }>', '0.'],
    ['builtin<"sample_mask", { invariant: true }>', 'u32(0)'],
  ])('refuses %s on a fragment entry with one TS8010', (written, body) => {
    const halves = bothHalves(fragment(written, body));
    const line = `typeshade TS8010: ${INVARIANT}`;
    expect(halves.compiler).toEqual([line]);
    expect(typeshadeOnly(halves.editor)).toEqual([line]);
    expect(halves.editor).toContain(line);
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('refuses builtin<"frag_depth", { invariant: true }> in both halves with the same line', () => {
    bothRefuse(fragment('builtin<"frag_depth", { invariant: true }>', '0.'), 'TS8010', INVARIANT);
  });

  it('keeps the one TS8020 of a vertex result that is another built-in with the option', () => {
    const halves = bothRefuse(
      vertex('builtin<"frag_depth", { invariant: true }>', '0.'),
      'TS8020',
      '"vs" is a vertex entry, so it returns the position: a vec4, which is the position on ' +
        'its own, or a struct with a field typed builtin<"position">. It returns f32.',
    );
    expect(halves.compiler).toHaveLength(1);
  });
});

describe('an invariant option on a location is one refusal in both halves (Rule 12.4)', () => {
  const struct = (field: string, stage = 'fragment'): string =>
    `${USE}interface O { ${field} }\n@${stage} export function f(): O { return { ${
      stage === 'vertex' ? 'p: vec4(1.), ' : ''
    }a: vec4(1.) }; }`;

  it.each([
    ['a fragment struct field', struct('a: location<0, vec4, { invariant: true }>')],
    [
      'a vertex struct field',
      struct('p: builtin<"position">; a: location<0, vec4, { invariant: true }>', 'vertex'),
    ],
    ['an invariant: false field', struct('a: location<0, vec4, { invariant: false }>')],
    ['a bare fragment result', fragment('location<0, vec4, { invariant: true }>', 'vec4(1.)')],
  ])('shows the one TS8010 for %s', (_name, source) => {
    const halves = bothRefuse(source, 'TS8010', INVARIANT);
    expect(halves.editor).toHaveLength(1);
  });

  it('keeps the TypeScript 2559 of a second, different option mistake beside the TS8010', () => {
    const halves = bothHalves(
      struct(
        'a: location<0, vec4, { invariant: true }>; b: location<1, vec4, { interpolat: "flat" }>',
      ).replace('a: vec4(1.) }', 'a: vec4(1.), b: vec4(1.) }'),
    );
    expect(halves.compiler).toEqual([`typeshade TS8010: ${INVARIANT}`]);
    expect(halves.editor.map((line) => line.slice(0, 15))).toEqual([
      'typeshade TS801',
      'typescript 2559',
    ]);
    expect(halves.editor[1]).toContain('Type \'{ interpolat: "flat"; }\'');
  });
});

describe('a TypeScript 2559 that the compiler does not repeat stays in the editor', () => {
  const option = (written: string): string =>
    `Type '{ ${written}; }' has no properties in common with type`;
  const editorLines = (source: string): string[] => {
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([]);
    return halves.editor.map((line) => line.slice(0, line.indexOf(' with type ') + 10));
  };

  it('keeps it on a fragment result with invariant: false, which the compiler takes', () => {
    const halves = bothHalves(fragment('location<0, vec4, { invariant: false }>', 'vec4(1.)'));
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toHaveLength(1);
    expect(halves.editor[0]).toContain(`typescript 2559: ${option('invariant: false')}`);
    expect(entryLine(halves.result.wgsl, 'fs')).toContain('-> @location(0) vec4<f32> {');
  });

  it('keeps it on a fragment parameter with invariant: true, which the compiler takes', () => {
    const lines = editorLines(
      `${USE}@fragment export function fs(a: location<0, vec4, { invariant: true }>): location<0, vec4> { return a; }`,
    );
    expect(lines).toEqual([`typescript 2559: ${option('invariant: true')}`]);
  });

  it.each([
    [
      'a fragment parameter',
      `${USE}@fragment export function fs(a: location<0, vec4, { interpolat: "flat" }>): location<0, vec4> { return a; }`,
    ],
    [
      'a struct field read as a fragment input',
      `${USE}interface I { a: location<0, vec4, { interpolat: "flat" }> }\n@fragment export function fs(i: I): location<0, vec4> { return i.a; }`,
    ],
    [
      'a struct field of a fragment result',
      `${USE}interface O { a: location<0, vec4, { interpolat: "flat" }> }\n@fragment export function fs(): O { return { a: vec4(1.) }; }`,
    ],
  ])('keeps it for a misspelled option on %s', (_name, source) => {
    expect(editorLines(source)).toEqual([`typescript 2559: ${option('interpolat: "flat"')}`]);
  });

  it('keeps the TypeScript 2741 of builtin<"position", { invariant: false }> on a vertex result', () => {
    const halves = bothHalves(vertex('builtin<"position", { invariant: false }>', 'vec4(1.)'));
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([
      "typescript 2741: Property 'invariant' is missing in type 'vec4' but required in type '{ invariant: false; }'.",
    ]);
    expect(entryLine(halves.result.wgsl, 'vs')).toContain('-> @builtin(position) vec4<f32> {');
  });

  it('keeps the TypeScript 2741 and the invariant position of a struct field with invariant: false', () => {
    const halves = bothHalves(
      `${USE}interface O { p: builtin<"position", { invariant: false }> }\n@vertex export function vs(): O { return { p: vec4(1.) }; }`,
    );
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toHaveLength(1);
    expect(halves.editor[0]).toContain("typescript 2741: Property 'invariant' is missing");
    expect(halves.result.wgsl).toContain('@invariant @builtin(position) p: vec4<f32>,');
  });
});

describe('a built-in result that is not a fragment output is refused (Rule 6.6)', () => {
  it.each([
    ['position', 'vec4(0.)', 'vertex output or fragment input'],
    ['vertex_index', 'u32(0)', 'vertex input'],
    ['instance_index', 'u32(0)', 'vertex input'],
    ['front_facing', 'true', 'fragment input'],
    ['sample_index', 'u32(0)', 'fragment input'],
    ['global_invocation_id', 'vec3u(0)', 'compute input'],
    ['local_invocation_id', 'vec3u(0)', 'compute input'],
    ['local_invocation_index', 'u32(0)', 'compute input'],
    ['workgroup_id', 'vec3u(0)', 'compute input'],
    ['num_workgroups', 'vec3u(0)', 'compute input'],
  ])('refuses builtin<"%s"> with one TS8025', (name, body, place) => {
    const halves = bothRefuse(
      fragment(`builtin<"${name}">`, body),
      'TS8025',
      notFragmentOutput(name, place),
    );
    expect(halves.result.wgsl).toBeUndefined();
    expect(halves.compiler).toHaveLength(1);
  });

  it('refuses builtin<"clip_distances", array<f32, 4>> with one TS8025', () => {
    bothRefuse(
      fragment('builtin<"clip_distances", array<f32, 4>>', '[0., 0., 0., 0.]'),
      'TS8025',
      notFragmentOutput('clip_distances', 'vertex output'),
    );
  });

  it('gives builtin<"position", { invariant: true }> on a fragment entry the built-in refusal alone', () => {
    bothRefuse(
      fragment('builtin<"position", { invariant: true }>'),
      'TS8025',
      notFragmentOutput('position', 'vertex output or fragment input'),
    );
  });

  it('shows no render target on the hover of a refused entry', () => {
    const halves = bothHalves(fragment('builtin<"position">'));
    expect(halves.hover('fs')).not.toContain('returns a render target');
  });
});

describe('a fragment result that stays valid (Rule 6.6)', () => {
  it('takes location<0, vec4>', () => {
    const halves = bothTake(fragment('location<0, vec4>'));
    expect(entryLine(halves.result.wgsl, 'fs')).toContain('-> @location(0) vec4<f32> {');
  });

  it('takes f32', () => {
    const halves = bothTake(fragment('f32', '0.'));
    expect(entryLine(halves.result.wgsl, 'fs')).toContain('-> @location(0) f32 {');
  });

  it('takes builtin<"frag_depth">', () => {
    const halves = bothTake(fragment('builtin<"frag_depth">', '0.'));
    expect(entryLine(halves.result.wgsl, 'fs')).toContain('-> @builtin(frag_depth) f32 {');
  });

  it('takes builtin<"sample_mask"> in WGSL, which GLSL ES 3.00 cannot write', () => {
    const halves = bothHalves(fragment('builtin<"sample_mask">', 'u32(0)'));
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
    expect(entryLine(halves.result.wgsl, 'fs')).toContain('-> @builtin(sample_mask) u32 {');
  });

  it('takes the position as a parameter and returns it at a location', () => {
    const halves = bothTake(
      `${USE}@fragment export function fs(p: builtin<"position">): location<0, vec4> { return p }`,
    );
    expect(halves.result.wgsl).toContain('@builtin(position) p: vec4<f32>');
    expect(entryLine(halves.result.wgsl, 'fs')).toContain('-> @location(0) vec4<f32> {');
  });
});

const wrongBuiltinType = (name: string, fixed: string, declared: string): string =>
  `Builtin "${name}" is "${fixed}"; this declares it "${declared}".`;

describe('a built-in result with a type that is not the one WGSL gives it is refused (Rule 6.6)', () => {
  it.each([
    ['frag_depth', 'u32', '1', 'f32', 'u32'],
    ['frag_depth', 'vec4', 'vec4(0.)', 'f32', 'vec4'],
    ['sample_mask', 'f32', '1.', 'u32', 'f32'],
  ])('refuses builtin<"%s", %s> with one TS8003', (name, written, body, fixed, declared) => {
    const halves = bothRefuse(
      fragment(`builtin<"${name}", ${written}>`, body),
      'TS8003',
      wrongBuiltinType(name, fixed, declared),
    );
    expect(halves.result.wgsl).toBeUndefined();
    expect(halves.compiler).toHaveLength(1);
  });

  it('keeps the migration warning of the type WGSL gives frag_depth', () => {
    const halves = bothHalves(fragment('builtin<"frag_depth", f32>', '0.'));
    expect(halves.compiler).toEqual([]);
    expect(halves.editor.map((line) => line.slice(0, 'typeshade TS8028'.length))).toEqual([
      'typeshade TS8028',
    ]);
    expect(entryLine(halves.result.wgsl, 'fs')).toContain('-> @builtin(frag_depth) f32 {');
  });

  it('takes builtin<"sample_mask", u32>', () => {
    const halves = bothHalves(fragment('builtin<"sample_mask", u32>', 'u32(0)'));
    expect(halves.compiler).toEqual([]);
    expect(halves.editor.some((line) => line.includes('TS8003'))).toBe(false);
    expect(entryLine(halves.result.wgsl, 'fs')).toContain('-> @builtin(sample_mask) u32 {');
  });
});
