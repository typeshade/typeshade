import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../testing/both-halves.js';

const PRELUDE = `"use typeshade";\ninterface Foo { invariant: true }\n`;

type Place = readonly [name: string, source: (options: string) => string];

const PLACES: readonly Place[] = [
  [
    'a field of a vertex result',
    (o) =>
      `@vertex export function vs(): { p: builtin<"position", ${o}> } { return { p: vec4(0., 0., 0., 1.) }; }`,
  ],
  [
    'a bare vertex result',
    (o) =>
      `@vertex export function vs(): builtin<"position", ${o}> { return vec4(0., 0., 0., 1.); }`,
  ],
  [
    'a struct field of a vertex result',
    (o) =>
      `interface O { p: builtin<"position", ${o}> }\n@vertex export function vs(): O { return { p: vec4(0., 0., 0., 1.) }; }`,
  ],
  [
    'a location parameter',
    (o) => `@fragment export function fs(c: location<0, vec4, ${o}>): vec4 { return c; }`,
  ],
  [
    'a bare location result',
    (o) => `@fragment export function fs(): location<0, vec4, ${o}> { return vec4(1.); }`,
  ],
  [
    'a location struct field',
    (o) =>
      `interface O { c: location<0, vec4, ${o}> }\n@fragment export function fs(): O { return { c: vec4(1.) }; }`,
  ],
  [
    'a location field beside the position',
    (o) =>
      `interface O { p: builtin<"position">; c: location<0, vec4, ${o}> }\n@vertex export function vs(): O { return { p: vec4(0., 0., 0., 1.), c: vec4(1.) }; }`,
  ],
  [
    'a frag_depth field',
    (o) =>
      `@fragment export function fs(): { d: builtin<"frag_depth", ${o}> } { return { d: 1. }; }`,
  ],
];

const OPTION_FORMS = [
  '{ foo: true }',
  '{ invariant: 1 }',
  '{ invariant: "yes" }',
  '{ invariant: true; foo: 1 }',
  '{ interpolate: "bad" }',
  '{ interpolate: 1 }',
  '{ blend_src: 2 }',
  '{ blend_src: "a" }',
  '{ invariant: true } | { invariant: false }',
  'Foo',
  '{ invariant: true }',
  '{}',
] as const;

const LOCATION_PLACES = new Set([
  'a location parameter',
  'a bare location result',
  'a location struct field',
  'a location field beside the position',
]);

const WRONG_VALUE_ON_LOCATION = new Set([
  '{ invariant: 1 }',
  '{ invariant: "yes" }',
  '{ interpolate: "bad" }',
  '{ interpolate: 1 }',
  '{ blend_src: 2 }',
  '{ blend_src: "a" }',
]);

const withoutTypescript = (lines: readonly string[], code: string): string[] =>
  lines.filter((line) => !line.startsWith(`typescript ${code}:`));

const typescriptLinesOf = (lines: readonly string[]): string[] =>
  lines.filter((line) => line.startsWith('typescript '));

describe('a wrong options type on builtin<...> or location<...>', () => {
  for (const [place, source] of PLACES) {
    it(`reads as the sentences of the compiler in ${place}`, () => {
      for (const form of OPTION_FORMS) {
        const halves = bothHalves(`${PRELUDE}${source(form)}\n`);
        const label = `${place}: ${form}`;
        if (LOCATION_PLACES.has(place)) {
          expect(withoutTypescript(halves.editor, '2344'), label).toEqual(halves.compiler);
          expect(typescriptLinesOf(halves.editor).length, label).toBe(
            WRONG_VALUE_ON_LOCATION.has(form) ? 1 : 0,
          );
        } else {
          expect(halves.editor, label).toEqual(halves.compiler);
        }
      }
    });
  }

  it('shows one sentence for an unknown option of a vertex result', () => {
    bothRefuse(
      `${PRELUDE}${PLACES[0]![1]('{ foo: true }')}\n`,
      'TS8028',
      '"{ foo: true }" stands where options stand, and "foo" is not an option. The options are interpolate, invariant and blend_src. Remove "foo".',
    );
  });

  it("shows the sentence of the compiler and TypeScript's own line for a wrong option value on a location", () => {
    const halves = bothHalves(`${PRELUDE}${PLACES[3]![1]('{ invariant: 1 }')}\n`);
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toMatch(/^typeshade TS8028: invariant is written "1"/);
    expect(halves.editor).toHaveLength(2);
    expect(halves.editor).toContain(halves.compiler[0]);
    expect(typescriptLinesOf(halves.editor)).toHaveLength(1);
    expect(typescriptLinesOf(halves.editor)[0]).toMatch(/^typescript 2344:/);
  });

  it('takes the valid options in the places the compiler takes them', () => {
    bothTake(`${PRELUDE}${PLACES[0]![1]('Foo')}\n`);
    bothTake(`${PRELUDE}${PLACES[0]![1]('{ invariant: true }')}\n`);
    bothTake(`${PRELUDE}${PLACES[3]![1]('{ interpolate: "flat" }')}\n`);
  });

  const SECOND_ARGUMENTS = ['5', '"flat"', 'number', 'string', 'mat4x4'] as const;

  it('shows no TypeScript line beside the sentence for a second argument that is no options', () => {
    for (const argument of SECOND_ARGUMENTS) {
      for (const source of [
        `@vertex export function vs(): builtin<"position", ${argument}> { return vec4(0., 0., 0., 1.); }`,
        `@vertex export function vs(): { p: builtin<"position", ${argument}> } { return { p: vec4(0., 0., 0., 1.) }; }`,
        `@fragment export function fs(p: builtin<"position", ${argument}>): vec4 { return vec4(1.); }`,
      ]) {
        const halves = bothHalves(`${PRELUDE}${source}\n`);
        expect(typescriptLinesOf(halves.editor), `${argument}: ${source}`).toEqual([]);
      }
    }
  });

  it('shows no TypeScript line for a second and a third argument that name no options', () => {
    const source = `@vertex export function vs(): { p: builtin<"position", string, () => void> } { return { p: vec4(0., 0., 0., 1.) }; }`;
    const halves = bothHalves(`${PRELUDE}${source}\n`);
    expect(halves.compiler.length).toBeGreaterThan(0);
    expect(typescriptLinesOf(halves.editor)).toEqual([]);
  });

  it('reports a boolean value type as TypeScript does, beside the sentence', () => {
    const source = `@vertex export function vs(): { p: builtin<"position", bool> } { return { p: vec4(0., 0., 0., 1.) }; }`;
    const halves = bothHalves(`${PRELUDE}${source}\n`);
    expect(halves.compiler.length).toBeGreaterThan(0);
    for (const sentence of halves.compiler) expect(halves.editor).toContain(sentence);
    expect(halves.editor.filter((line) => line.startsWith('typescript 2322:'))).toHaveLength(1);
  });

  it('still reports a wrong value type, where the options stand or not', () => {
    for (const source of [
      `@fragment export function fs(): { d: builtin<"frag_depth", bool> } { return { d: 1. }; }`,
      `@vertex export function vs(): builtin<"position", bool> { return vec4(0., 0., 0., 1.); }`,
      `@fragment export function fs(c: location<0, string>): vec4 { return vec4(1.); }`,
    ]) {
      const halves = bothHalves(`${PRELUDE}${source}\n`);
      expect(halves.compiler.length, source).toBeGreaterThan(0);
      for (const sentence of halves.compiler) expect(halves.editor, source).toContain(sentence);
    }
  });

  it('pins the editor-only sentence that b65e6a2 already showed for a type written beside the builtin', () => {
    const field = `@fragment export function fs(): { d: builtin<"frag_depth", number> } { return { d: 1. }; }`;
    const halves = bothHalves(`${PRELUDE}${field}\n`);
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([
      'typeshade TS8028: "frag_depth" has the type WGSL gives it, f32: write builtin<"frag_depth">, or run "tshc migrate".',
    ]);
    const parameter = `@fragment export function fs(p: builtin<"position", vec4, { invariant: true }>): vec4 { return vec4(1.); }`;
    const second = bothHalves(`${PRELUDE}${parameter}\n`);
    expect(second.compiler).toEqual([]);
    expect(second.editor).toEqual([
      'typeshade TS8028: "position" has the type WGSL gives it, vec4: write builtin<"position", { invariant: true }>, or run "tshc migrate".',
    ]);
  });
});
