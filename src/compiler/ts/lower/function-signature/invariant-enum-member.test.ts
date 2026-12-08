// Verifies: Rule 6.6
import { describe, expect, it } from 'vitest';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import {
  USE,
  bothSay,
  fragmentResult,
  oneField,
  typeshadeLines,
} from '../../../../testing/option-value-fixtures.js';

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

const FORMS = [
  ['an enum member', 'enum E { A, B }', 'E.A'],
  ['a const enum member', 'const enum E { A, B }', 'E.A'],
  ['a member with a value', 'enum E { A = 1, B }', 'E.A'],
  ['an alias of a member', 'enum E { A, B }\ntype T = E.A;', 'T'],
  ['an enum member beside a literal', 'enum E { A, B }', 'E.A | true'],
] as const;

describe('the value of invariant that is an enum member is refused (OD-13, Rule 6.6)', () => {
  describe.each(PLACES)('%s', (_place, build) => {
    it.each(FORMS)('%s is one sentence in both halves', (_form, aliases, value) => {
      bothSay(bothHalves(build(aliases, value)), [['TS8028', unreadable(value)]]);
    });

    it('a string enum member is the TS8003 of each member and the sentence', () => {
      const halves = bothHalves(build('enum E { A = "a", B = "b" }', 'E.A'));
      const lines = typeshadeLines(halves.compiler);
      expect(lines).toHaveLength(3);
      expect(lines.slice(0, 2).every((line) => line.startsWith('typeshade TS8003: '))).toBe(true);
      expect(lines[2]).toBe(`typeshade TS8028: ${unreadable('E.A')}`);
      expect(typeshadeLines(halves.editor)).toEqual(lines);
    });

    it('true, false and an alias of one stay read', () => {
      for (const [aliases, value] of [
        ['', 'true'],
        ['', 'false'],
        ['type Y = true;', 'Y'],
        ['enum E { A, B }\ntype Y = true;', 'Y'],
      ] as const) {
        bothTake(build(aliases, value));
      }
    });

    it('the promise is emitted for true and dropped for the enum member', () => {
      expect(bothTake(build('', 'true')).result.wgsl).toContain('invariant');
      expect(bothHalves(build('enum E { A, B }', 'E.A')).result.wgsl ?? '').not.toContain(
        'invariant',
      );
    });
  });
});

describe('an enum that a namespace of the same name extends (Rule 12.4)', () => {
  const MERGED = 'enum E { A, B }\nnamespace E { export type T = true; export type S = "flat"; }';

  it.each(PLACES)('%s: a type of the namespace is the TS8014 alone, as before', (_place, build) => {
    const halves = bothHalves(build(MERGED, 'E.T'));
    const lines = typeshadeLines(halves.compiler);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((line) => line.startsWith('typeshade TS8014: '))).toBe(true);
    expect(typeshadeLines(halves.editor)).toEqual(lines);
  });

  it('interpolate and blend_src keep the TS8014 and their own sentence', () => {
    for (const source of [
      fragmentResult(MERGED, 'interpolate: E.S'),
      oneField('enum E { A, B }\nnamespace E { export type Z = 0; }', 'blend_src: E.Z'),
    ]) {
      const halves = bothHalves(source);
      const lines = typeshadeLines(halves.compiler);
      expect(lines.some((line) => line.startsWith('typeshade TS8014: '))).toBe(true);
      expect(lines.some((line) => line.includes('invariant'))).toBe(false);
      expect(typeshadeLines(halves.editor)).toEqual(lines);
    }
  });
});

describe('an enum member at a location place', () => {
  it('compile() gives the sentence and the editor gives it beside typescript 2344', () => {
    const halves = bothHalves(fragmentResult('enum E { A, B }', 'invariant: E.A'));
    const lines = typeshadeLines(halves.compiler);
    expect(lines).toEqual([`typeshade TS8028: ${unreadable('E.A')}`]);
    expect(typeshadeLines(halves.editor)).toEqual(lines);
    expect(halves.editor.some((line) => line.startsWith('typescript 2344: '))).toBe(true);
  });
});
