// Verifies: Rule 6.6
import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const USE = '"use typeshade";\n';
const POSITION = 'builtin<"position">';
const FLAT = 'location<3, vec4, { interpolate: "flat" }>';

const text = (name: string, written: string): string =>
  `"${name}" names ${written}, and an attribute type behind a name is not supported yet at an ` +
  `entry's input, output or struct field. Write the attribute type in place: ${written}.`;

const VERTEX = `@vertex export function vs(): ${POSITION} { return vec4(0.); }`;
const places = {
  result: (name: string) =>
    `${VERTEX}\n@fragment export function fs(): ${name} { return vec4(1.); }`,
  parameter: (name: string) => `@vertex export function vs(a: ${name}): ${POSITION} { return a; }`,
  field: (name: string) =>
    `interface O { p: ${POSITION}; u: ${name} }\n` +
    '@vertex export function vs(): O { return { p: vec4(0.), u: vec4(1.) }; }',
};

describe('an attribute type behind a name is refused at an entry input, output or field (Rule 6.6, OD-5, issue 2023)', () => {
  const attributes = [
    ['a location', 'location<3, vec4>', 'L'],
    ['a location with options', FLAT, 'L'],
  ] as const;

  for (const [kind, written, name] of attributes) {
    it.each(Object.entries(places))(`${kind}: %s`, (_place, source) => {
      bothRefuse(
        USE + `type ${name} = ${written};\n` + source(name),
        'TS8028',
        text(name, written),
      );
    });
  }

  it('a position result behind a name, with and without options', () => {
    for (const written of [
      POSITION,
      'builtin<"position", { invariant: true }>',
      'builtin<"position", { invariant: boolean }>',
    ]) {
      const source = `type P = ${written};\n@vertex export function vs(): P { return vec4(0.); }`;
      bothRefuse(USE + source, 'TS8028', text('P', written));
    }
  });

  it('a built-in behind a name loses its attribute, which no bare name may do', () => {
    const source =
      'type I = builtin<"vertex_index">;\n' +
      `@vertex export function vs(i: I): ${POSITION} { return vec4(f32(i)); }`;
    bothRefuse(USE + source, 'TS8028', text('I', 'builtin<"vertex_index">'));
  });

  it('a chain of names is refused once, with the name that was used', () => {
    const source =
      'type L0 = location<3, vec4>;\ntype L1 = L0;\ntype L = L1;\n' + places.parameter('L');
    bothRefuse(USE + source, 'TS8028', text('L', 'location<3, vec4>'));
  });

  it('two uses of one name are one refusal on the declaration', () => {
    const source =
      'type L = location<3, vec4>;\n' +
      `@vertex export function vs(a: L, b: L): ${POSITION} { return a + b; }`;
    bothRefuse(USE + source, 'TS8028', text('L', 'location<3, vec4>'));
  });

  it('an imported name is refused', () => {
    const lib = '/p/b.shade.ts';
    const main = '/p/a.shade.ts';
    const files: Record<string, string> = {
      [lib]: `${USE}export type L = location<3, vec4>;\n`,
      [main]:
        `${USE}import type { L } from './b.shade.ts';\n` +
        `@vertex export function vs(a: L): ${POSITION} { return a; }`,
    };
    bothRefuse(files[main]!, 'TS8028', text('L', 'location<3, vec4>'), {
      fileName: main,
      compile: { readDocument: (name) => files[name] },
    });
  });

  it.each([
    ['{ interpolate: "bogus" }', 'location<0, vec4, { interpolate: "bogus" }>'],
    ['{ blend_src: 5 }', 'location<0, vec4, { blend_src: 5 }>'],
  ])('bad options %s in the name give one word and no TypeScript line', (_options, written) => {
    const halves = bothHalves(USE + `type L = ${written};\n` + places.parameter('L'));
    expect(halves.compiler).toEqual([`typeshade TS8028: ${text('L', written)}`]);
    expect(halves.editor).toEqual(halves.compiler);
  });

  it.each([
    ['{ interpolate: "flat" }', 'builtin<"position", vec4, { interpolate: "flat" }>'],
    ['{ interpolate: "bogus" }', 'builtin<"position", vec4, { interpolate: "bogus" }>'],
    ['{ blend_src: 5 }', 'builtin<"position", vec4, { blend_src: 5 }>'],
  ])('the three-argument position %s gives one word in both halves', (_options, written) => {
    const source = `type P = ${written};\n@vertex export function vs(): P { return vec4(0.); }`;
    bothRefuse(USE + source, 'TS8028', text('P', written));
  });

  it('a position behind a name at a parameter or a field says it first', () => {
    for (const source of [places.parameter('P'), places.field('P')]) {
      const halves = bothHalves(USE + `type P = ${POSITION};\n` + source);
      const first = `typeshade TS8028: ${text('P', POSITION)}`;
      expect(halves.compiler[0]).toBe(first);
      expect(halves.editor[0]).toBe(first);
    }
  });
});

describe('the forms that stay as they were (Rule 6.6)', () => {
  it.each(Object.entries(places))('a name of vec4 at a %s', (_place, source) => {
    bothTake(USE + 'type V = vec4;\n' + source('V'));
  });

  it('an interface that extends another, with attribute fields', () => {
    const source =
      `interface A { p: ${POSITION} }\ninterface O extends A { u: location<0, vec2> }\n` +
      '@vertex export function vs(): O { return { p: vec4(0.), u: vec2(0.) }; }';
    expect(bothTake(USE + source).result.wgsl).toContain('@location(0) u: vec2<f32>');
  });

  it('a name of a struct that has attribute fields, at a result and a parameter', () => {
    const source =
      `type S = { p: ${POSITION}; u: location<0, vec2> };\n` +
      '@vertex export function vs(): S { return { p: vec4(0.), u: vec2(0.) }; }\n' +
      '@fragment export function fs(i: S): location<0, vec4> { return vec4(i.u, 0., 1.); }';
    expect(bothTake(USE + source).result.wgsl).toContain('struct S');
  });

  it('a name used only as options or as an option value', () => {
    const options =
      'type O = { invariant: true };\n' +
      '@vertex export function vs(): builtin<"position", O> { return vec4(0.); }';
    expect(bothTake(USE + options).result.wgsl).toContain('@invariant @builtin(position)');
    const value =
      'type T = true;\n' +
      '@vertex export function vs(): builtin<"position", { invariant: T }> { return vec4(0.); }';
    expect(bothTake(USE + value).result.wgsl).toContain('@invariant @builtin(position)');
  });

  it('a name of an attribute type where no entry input or output stands is its value type', () => {
    const source =
      'type L = location<3, vec4>;\nfunction h(a: L): L { const x: L = a; return x; }\n' +
      `@vertex export function vs(): ${POSITION} { return h(vec4(0.)); }`;
    bothTake(USE + source);
  });

  it('a generic name keeps the one sentence it had', () => {
    const source =
      'type B<N extends "position"> = builtin<N>;\n' +
      '@vertex export function vs(): B<"position"> { return vec4(0.); }';
    const halves = bothHalves(USE + source);
    expect(halves.compiler).toEqual([
      'typeshade TS8002: Type arguments are not supported yet (got "B<...>").',
    ]);
    expect(halves.editor).toEqual(halves.compiler);
  });

  it('the attribute type written in place', () => {
    for (const source of Object.values(places)) {
      bothTake(USE + source('location<3, vec4>'));
    }
  });
});
