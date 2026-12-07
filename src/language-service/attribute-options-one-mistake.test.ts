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

describe('a wrong options type on builtin<...> or location<...>', () => {
  for (const [place, source] of PLACES) {
    it(`reads as the sentences of the compiler alone in ${place}`, () => {
      for (const form of OPTION_FORMS) {
        const halves = bothHalves(`${PRELUDE}${source(form)}\n`);
        expect(halves.editor, `${place}: ${form}`).toEqual(halves.compiler);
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

  it('shows one sentence for an option of the wrong type on a location', () => {
    const halves = bothHalves(`${PRELUDE}${PLACES[3]![1]('{ invariant: 1 }')}\n`);
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toMatch(/^typeshade TS8028: invariant is written "1"/);
    expect(halves.editor).toEqual(halves.compiler);
  });

  it('takes the valid options in the places the compiler takes them', () => {
    bothTake(`${PRELUDE}${PLACES[0]![1]('Foo')}\n`);
    bothTake(`${PRELUDE}${PLACES[0]![1]('{ invariant: true }')}\n`);
    bothTake(`${PRELUDE}${PLACES[3]![1]('{ interpolate: "flat" }')}\n`);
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
});
