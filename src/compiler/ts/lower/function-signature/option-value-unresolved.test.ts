// Verifies: Rule 6.6
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../../testing/both-halves.js';
import {
  USE,
  BLEND_PLACES,
  INTERPOLATE_PLACES,
  fragmentResult,
  pair,
  bothSay,
  interpolateSentence,
  TB2,
  TB3,
} from '../../../../testing/option-value-fixtures.js';

const NO_TYPE = 'namespace N { export const k = 1; }';

const FORMS = [
  ['a namespace that is not declared', '', 'Q.Z', 'typescript 2503'],
  ['a namespace with no such type', NO_TYPE, 'N.Z', 'typescript 2694'],
  ['globalThis', '', 'globalThis.X', 'typescript 2694'],
] as const;

describe('a blend_src value that is a qualified name nothing resolves is TB2 (OD-13, Rule 12.4)', () => {
  describe.each(FORMS)('%s', (_form, aliases, value, tsCode) => {
    it('one field is refused, and no @blend_src is emitted', () => {
      const source = `${USE}${aliases}\nclass P { a: location<0, vec4, { blend_src: ${value} }>; }\n@fragment export function fs(): P { return new P(); }`;
      const halves = bothHalves(source);
      bothSay(halves, [['TS8028', TB2(value)]], [tsCode]);
      expect(halves.result.wgsl ?? '').not.toContain('blend_src');
    });

    it.each([0, 1])('a pair with %s is TB2 alone: the slot sentence is hidden', (other) => {
      const source = pair(aliases, `blend_src: ${value}`, `blend_src: ${String(other)}`);
      bothSay(bothHalves(source), [['TS8028', TB2(value)]], [tsCode]);
    });

    it('a pair that writes it twice is one TB2 for each field', () => {
      const source = pair(aliases, `blend_src: ${value}`, `blend_src: ${value}`);
      bothSay(
        bothHalves(source),
        [
          ['TS8028', TB2(value)],
          ['TS8028', TB2(value)],
        ],
        [tsCode, tsCode],
      );
    });

    it('a bare fragment result is TB2 alone: the sentence of a bare result is hidden', () => {
      bothSay(
        bothHalves(fragmentResult(aliases, `blend_src: ${value}`)),
        [['TS8028', TB2(value)]],
        [tsCode],
      );
    });
  });

  it.each(BLEND_PLACES)(
    '%s: a qualified name beside a literal is TB2 as before',
    (_name, place) => {
      bothSay(bothHalves(place('', 'Q.Z | 0')), [['TS8028', TB2('Q.Z | 0')]], ['typescript 2503']);
    },
  );
});

describe('an interpolate value that is a qualified name nothing resolves keeps one S28 (OD-13, Rule 12.4)', () => {
  const VALUES = ['Q.Z', 'Q.Z | "flat"', '[Q.Z, string]', '["linear", Q.Z]'];

  for (const [place, build] of INTERPOLATE_PLACES) {
    it.each(VALUES)(`${place}: %s is one S28`, (value) => {
      const halves = bothHalves(build('', `interpolate: ${value}`));
      const lines = halves.compiler.filter((line) => line.startsWith('typeshade '));
      expect(lines).toEqual([`typeshade TS8028: ${interpolateSentence}`]);
      expect(halves.editor).toContain("typescript 2503: Cannot find namespace 'Q'.");
    });
  }
});

describe('the value of invariant that no reading resolves is refused (OD-13)', () => {
  const unreadable = (written: string): string =>
    `invariant is written "${written}", which the compiler does not read as true or false. It ` +
    'reads the literal true or false, or an alias of one: write { invariant: true }, or write ' +
    'no option.';

  const PLACES = [
    [
      'a vertex position result',
      (aliases: string, value: string) =>
        `${USE}${aliases}\n@vertex export function vs(): builtin<"position", { invariant: ${value} }> { return vec4(0, 0, 0, 1); }`,
    ],
    [
      'a struct field position',
      (aliases: string, value: string) =>
        `${USE}${aliases}\nclass O { a: builtin<"position", { invariant: ${value} }> = vec4(0); }\n@vertex export function vs(): O { const o = new O(); o.a = vec4(0, 0, 0, 1); return o; }`,
    ],
    [
      'a fragment position parameter',
      (aliases: string, value: string) =>
        `${USE}${aliases}\n@fragment export function fs(p: builtin<"position", { invariant: ${value} }>): location<0, vec4> { return p; }`,
    ],
  ] as const;

  describe.each(PLACES)('%s', (_place, build) => {
    it.each(FORMS)('%s is refused with one sentence', (_form, aliases, value, tsCode) => {
      bothSay(bothHalves(build(aliases, value)), [['TS8028', unreadable(value)]], [tsCode]);
    });

    it('a namespace member the file declares is the TS8014 alone', () => {
      const halves = bothHalves(build('namespace N { export type Z = true; }', 'N.Z'));
      const lines = halves.compiler.filter((line) => line.startsWith('typeshade '));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/^typeshade TS8014: /);
      expect(halves.editor.filter((line) => line.startsWith('typeshade '))).toEqual(lines);
    });

    it('a namespace member inside a union is the TS8014 alone', () => {
      const halves = bothHalves(build('namespace N { export type Z = true; }', 'N.Z | true'));
      const lines = halves.compiler.filter((line) => line.startsWith('typeshade '));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(/^typeshade TS8014: /);
      expect(halves.editor.filter((line) => line.startsWith('typeshade '))).toEqual(lines);
    });
  });
});

describe('a form that has no unresolved name keeps its sentence', () => {
  it.each(BLEND_PLACES)('%s: an enum member is still TB3', (_name, place) => {
    bothSay(bothHalves(place('enum E { Z = 0 }', 'E.Z')), [['TS8028', TB3('E.Z')]], []);
  });
});
