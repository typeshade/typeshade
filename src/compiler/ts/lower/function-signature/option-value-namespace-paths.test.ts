// Verifies: Rule 6.6
import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../../../testing/both-halves.js';
import {
  USE,
  INTERPOLATE_PLACES,
  oneField,
  pair,
  fragmentResult,
  bothSay,
  bareResultSentence,
  interpolateSentence,
  typeshadeLines,
  TB2,
} from '../../../../testing/option-value-fixtures.js';

const inside = (prefix: string): string =>
  `A namespace holds functions, constants, classes and namespaces; a type inside "${prefix}" has ` +
  'no flattened form. Declare it at the top level of the file.';

const GLOBAL_TEXT =
  '"declare namespace global" has no members to emit; declare the namespace in this file.';

const invariantPlace = (aliases: string, value: string): string =>
  `${USE}${aliases}\nclass O { a: builtin<"position", { invariant: ${value} }> = vec4(0); }\n` +
  '@vertex export function vs(): O { const o = new O(); o.a = vec4(0, 0, 0, 1); return o; }';

const unreadableInvariant = (written: string): string =>
  `invariant is written "${written}", which the compiler does not read as true or false. It ` +
  'reads the literal true or false, or an alias of one: write { invariant: true }, or write no option.';

const PATHS = [
  ['a nested namespace', 'namespace N { export namespace I { export type B = 1; } }', 'N_I'],
  ['a dotted namespace', 'namespace N.I { export type B = 1; }', 'N_I'],
] as const;

describe('a type in a nested or dotted namespace is the TS8014 alone (Rule 12.4)', () => {
  describe.each(PATHS)('%s', (_name, aliases, prefix) => {
    it('blend_src, one field and a pair', () => {
      bothSay(bothHalves(oneField(aliases, 'blend_src: N.I.B')), [['TS8014', inside(prefix)]]);
      bothSay(bothHalves(pair(aliases, 'blend_src: N.I.B', 'blend_src: 1')), [
        ['TS8014', inside(prefix)],
      ]);
    });

    it('invariant', () => {
      bothSay(bothHalves(invariantPlace(aliases, 'N.I.B')), [['TS8014', inside(prefix)]]);
    });

    it.each(INTERPOLATE_PLACES)('interpolate, %s', (_place, build) => {
      const halves = bothHalves(build(aliases, 'interpolate: N.I.B'));
      expect(typeshadeLines(halves.compiler)).toEqual([`typeshade TS8014: ${inside(prefix)}`]);
      expect(typeshadeLines(halves.editor)).toEqual(typeshadeLines(halves.compiler));
    });
  });

  it('a namespace that has no such type is TB2', () => {
    const aliases = 'namespace N { export namespace I { export const k = 1; } }';
    const halves = bothHalves(oneField(aliases, 'blend_src: N.I.B'));
    expect(typeshadeLines(halves.compiler)).toEqual([`typeshade TS8028: ${TB2('N.I.B')}`]);
    expect(typeshadeLines(halves.editor)).toEqual(typeshadeLines(halves.compiler));
  });

  it('a type in a declare global block is the TS8014 of the block alone', () => {
    const aliases = 'export const k = 1;\ndeclare global { namespace G { type B = 1 } }';
    bothSay(bothHalves(oneField(aliases, 'blend_src: G.B')), [['TS8014', GLOBAL_TEXT]]);
    bothSay(bothHalves(invariantPlace(aliases, 'G.B')), [['TS8014', GLOBAL_TEXT]]);
    for (const [, build] of INTERPOLATE_PLACES) {
      const halves = bothHalves(build(aliases, 'interpolate: G.B'));
      expect(typeshadeLines(halves.compiler)).toEqual([`typeshade TS8014: ${GLOBAL_TEXT}`]);
    }
  });

  it('a comment between declare and global keeps the block an augmentation', () => {
    const aliases = 'export const k = 1;\ndeclare /* c */ global { namespace G { type B = 1 } }';
    bothSay(bothHalves(oneField(aliases, 'blend_src: G.B')), [['TS8014', GLOBAL_TEXT]]);
  });

  it('a type in a declare module global block is no augmentation, so its option is unread', () => {
    const aliases = 'export const k = 1;\ndeclare module global { namespace G { type B = 1 } }';
    bothSay(
      bothHalves(oneField(aliases, 'blend_src: G.B')),
      [
        ['TS8014', GLOBAL_TEXT],
        [
          'TS8028',
          'blend_src is written "G.B", which the compiler does not read as 0 or 1. It reads the ' +
            'literal 0 or 1, or an alias of one: write { blend_src: 0 } or { blend_src: 1 }.',
        ],
      ],
      ['typescript 1540', 'typescript 2503'],
    );
  });
});

describe('a qualified name that resolves to no readable value is refused (OD-13)', () => {
  it('a class of a namespace as blend_src and as invariant is the sentence of its option', () => {
    const halves = bothHalves(oneField('namespace N { export class B {} }', 'blend_src: N.B'));
    expect(typeshadeLines(halves.compiler)).toEqual([`typeshade TS8028: ${TB2('N.B')}`]);
    expect(typeshadeLines(halves.editor)).toEqual(typeshadeLines(halves.compiler));
    bothSay(bothHalves(invariantPlace('namespace N { export class T {} }', 'N.T')), [
      ['TS8028', unreadableInvariant('N.T')],
    ]);
  });
});

describe('a namespace of an imported library (open: compile() adds the TS8014 of the library)', () => {
  const library = (member: string): string =>
    `${USE}export namespace M { export type ${member}; }\n`;
  const options = (member: string) => ({
    compile: {
      readDocument: (uri: string): string | undefined =>
        uri.endsWith('lib.shade.ts') ? library(member) : undefined,
    },
  });
  const imports = 'import { M } from "./lib.shade.ts";';

  it('blend_src in one field: the editor says TB2 alone, compile() adds the TS8014', () => {
    const halves = bothHalves(oneField(imports, 'blend_src: M.B'), options('B = 0'));
    expect(typeshadeLines(halves.compiler)).toEqual([
      `typeshade TS8014: ${inside('M')}`,
      `typeshade TS8028: ${TB2('M.B')}`,
    ]);
    expect(typeshadeLines(halves.editor)).toEqual([`typeshade TS8028: ${TB2('M.B')}`]);
  });

  it('invariant: the editor says the sentence alone, compile() adds the TS8014', () => {
    const halves = bothHalves(invariantPlace(imports, 'M.T'), options('T = true'));
    expect(typeshadeLines(halves.compiler)).toEqual([
      `typeshade TS8014: ${inside('M')}`,
      `typeshade TS8028: ${unreadableInvariant('M.T')}`,
    ]);
    expect(typeshadeLines(halves.editor)).toEqual([
      `typeshade TS8028: ${unreadableInvariant('M.T')}`,
    ]);
  });
});

describe('a namespace member in a union hides a second mistake of the union (open)', () => {
  const ONE = 'namespace N { export type Z = "flat"; }';
  const BLEND = 'namespace N { export type B = 0; }';
  const TRUE = 'namespace N { export type T = true; }';

  it.each(['N.Z | Q.Z', 'N.Z | string', 'N.Z | 7'])('interpolate: %s is the TS8014 alone', (v) => {
    const halves = bothHalves(INTERPOLATE_PLACES[1][1](ONE, `interpolate: ${v}`));
    expect(typeshadeLines(halves.compiler)).toEqual([`typeshade TS8014: ${inside('N')}`]);
    expect(typeshadeLines(halves.editor)).toEqual(typeshadeLines(halves.compiler));
  });

  it.each(['N.B | Q.Z', 'N.B | 2'])('blend_src: %s is the TS8014 alone', (v) => {
    const halves = bothHalves(oneField(BLEND, `blend_src: ${v}`));
    expect(typeshadeLines(halves.compiler)).toEqual([`typeshade TS8014: ${inside('N')}`]);
    expect(typeshadeLines(halves.editor)).toEqual(typeshadeLines(halves.compiler));
  });

  it.each(['N.T | Q.Z', 'N.T | 5'])('invariant: %s is the TS8014 alone', (v) => {
    const halves = bothHalves(invariantPlace(TRUE, v));
    expect(typeshadeLines(halves.compiler)).toEqual([`typeshade TS8014: ${inside('N')}`]);
    expect(typeshadeLines(halves.editor)).toEqual(typeshadeLines(halves.compiler));
  });

  it('a pair of interpolate keeps both sentences', () => {
    const halves = bothHalves(INTERPOLATE_PLACES[1][1](ONE, 'interpolate: [N.Z, Q.Z]'));
    expect(typeshadeLines(halves.compiler)).toEqual([
      `typeshade TS8014: ${inside('N')}`,
      `typeshade TS8028: ${interpolateSentence}`,
    ]);
  });

  it.each(['N.B | 0', 'N.B | 2', 'N.B | Q.Z'])(
    'a bare fragment result with %s is the TS8014 and the bare-result sentence',
    (v) => {
      const halves = bothHalves(fragmentResult(BLEND, `blend_src: ${v}`));
      expect(typeshadeLines(halves.compiler)).toEqual([
        `typeshade TS8014: ${inside('N')}`,
        `typeshade TS8028: ${bareResultSentence(v)}`,
      ]);
      expect(typeshadeLines(halves.editor)).toEqual(typeshadeLines(halves.compiler));
    },
  );
});

describe('invariant that names no type is refused at a location (OD-13)', () => {
  const PLACES = [
    `${USE}@fragment export function fs(): location<0, vec4, { invariant: Q.Z }> { return vec4(1); }`,
    `${USE}@fragment export function fs(a: location<0, vec4, { invariant: Q.Z }>): location<0, vec4> { return a; }`,
    `${USE}class O { a: location<0, vec4, { invariant: Q.Z }> = vec4(0); }\n@fragment export function fs(): O { return new O(); }`,
  ];

  it.each(PLACES)('one TS8028 in both halves: %#', (source) => {
    bothSay(bothHalves(source), [['TS8028', unreadableInvariant('Q.Z')]], ['typescript 2503']);
  });
});
