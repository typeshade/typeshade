// Verifies: Rule 6.6
import { expect, describe, it } from 'vitest';
import { bothHalves, bothRefuse } from '../../../../testing/both-halves.js';
import {
  USE,
  INTERPOLATE_PLACES,
  BLEND_PLACES,
  structField,
  pair,
  bothSay,
  interpolateSentence,
  typeshadeLines,
  typescriptCodes,
  TI3,
  TB2,
  TB3,
} from '../../../../testing/option-value-fixtures.js';

const namespaceText = (name: string): string =>
  `A namespace holds functions, constants, classes and namespaces; a type inside "${name}" has ` +
  'no flattened form. Declare it at the top level of the file.';

describe('a qualified name that is no type of a namespace of this file keeps its sentence', () => {
  const FORMS = [
    ['a namespace that is not declared', '', 'Q.Z', 'typescript 2503'],
    [
      'a namespace with no such type',
      'namespace N { export const k = 1; }',
      'N.Z',
      'typescript 2694',
    ],
    ['globalThis', '', 'globalThis.X', 'typescript 2694'],
  ] as const;

  for (const [place, build] of INTERPOLATE_PLACES) {
    it.each(FORMS)(`${place}: %s is S28 as before`, (_form, aliases, value, tsCode) => {
      bothSay(
        bothHalves(build(aliases, `interpolate: ${value}`)),
        [['TS8028', interpolateSentence]],
        [tsCode],
      );
    });

    it(`${place}: a qualified name as the sampling of a pair is S28 as before`, () => {
      bothSay(
        bothHalves(build('', 'interpolate: ["linear", Q.Z]')),
        [['TS8028', interpolateSentence]],
        ['typescript 2503'],
      );
    });
  }

  it.each([0, 1])('a pair of blend_src with Q.Z and %s is TB2 alone', (other) => {
    const source = pair('', 'blend_src: Q.Z', `blend_src: ${String(other)}`);
    bothSay(bothHalves(source), [['TS8028', TB2('Q.Z')]], ['typescript 2503']);
  });

  it('a pair of blend_src with a namespace that has no such type is TB2 alone', () => {
    const source = pair('namespace N { export const k = 1; }', 'blend_src: N.Z', 'blend_src: 1');
    bothSay(bothHalves(source), [['TS8028', TB2('N.Z')]], ['typescript 2694']);
  });
});

describe('a namespace member that the file declares is the TS8014 alone (Rule 12.4)', () => {
  const NAMESPACE = 'namespace N { export type Z = "flat"; }';

  for (const [place, build] of INTERPOLATE_PLACES) {
    it(`${place}: an interface member and an unexported member`, () => {
      bothSay(
        bothHalves(build('namespace N { export interface Z { a: 1 } }', 'interpolate: N.Z')),
        [['TS8014', namespaceText('N')]],
        ['typescript 2344'],
      );
      const halves = bothHalves(build('namespace N { type Z = "flat"; }', 'interpolate: N.Z'));
      expect(typeshadeLines(halves.compiler)).toEqual([`typeshade TS8014: ${namespaceText('N')}`]);
      expect(typeshadeLines(halves.editor)).toEqual(typeshadeLines(halves.compiler));
      expect(typescriptCodes(halves.editor)).toEqual(['typescript 2694']);
    });

    it(`${place}: a member inside a union is the TS8014 alone`, () => {
      bothSay(
        bothHalves(build(NAMESPACE, 'interpolate: N.Z | "flat"')),
        [['TS8014', namespaceText('N')]],
        [],
      );
    });

    it(`${place}: a member in a pair beside a string keeps the sentence of the string`, () => {
      bothSay(
        bothHalves(build(NAMESPACE, 'interpolate: [N.Z, string]')),
        [
          ['TS8014', namespaceText('N')],
          ['TS8028', interpolateSentence],
        ],
        ['typescript 2344'],
      );
    });
  }

  it.each(BLEND_PLACES)(
    '%s: a member inside a union of blend_src is the TS8014 alone',
    (_n, place) => {
      bothSay(
        bothHalves(place('namespace N { export type B = 0; }', 'N.B | 0')),
        [['TS8014', namespaceText('N')]],
        [],
      );
    },
  );
});

describe('a namespace of an imported file is read as it was (Rule 12.7)', () => {
  const LIBRARY =
    'export namespace N { export type Z = "flat"; }\nexport namespace M { export type B = 0; }\n' +
    'export type Id<T> = T;\n';
  const readDocument = (uri: string): string | undefined =>
    uri.endsWith('lib.shade.ts') ? `${USE}${LIBRARY}` : undefined;
  const options = { compile: { readDocument } };
  const imports = (names: string): string => `import { ${names} } from "./lib.shade.ts";`;

  it('an imported namespace member of interpolate: the editor says S28, compile() adds TS8014', () => {
    const halves = bothHalves(structField(imports('N'), 'interpolate: N.Z'), options);
    expect(typeshadeLines(halves.compiler)).toEqual([
      `typeshade TS8014: ${namespaceText('N')}`,
      `typeshade TS8028: ${interpolateSentence}`,
    ]);
    expect(typeshadeLines(halves.editor)).toEqual([`typeshade TS8028: ${interpolateSentence}`]);
  });

  it('an imported namespace member of a blend_src pair: the editor says TB2', () => {
    const halves = bothHalves(pair(imports('M'), 'blend_src: M.B', 'blend_src: 1'), options);
    expect(typeshadeLines(halves.compiler)).toEqual([
      `typeshade TS8014: ${namespaceText('M')}`,
      `typeshade TS8028: ${TB2('M.B')}`,
    ]);
    expect(typeshadeLines(halves.editor)).toEqual([`typeshade TS8028: ${TB2('M.B')}`]);
  });

  it('an imported generic alias is not supported yet in both halves', () => {
    bothRefuse(
      structField(imports('Id'), 'interpolate: Id<"flat">'),
      'TS8028',
      TI3('Id<"flat">'),
      options,
    );
    for (const [, place] of BLEND_PLACES) {
      bothRefuse(place(imports('Id'), 'Id<0>'), 'TS8028', TB3('Id<0>'), options);
    }
  });
});

describe('a pair written with named elements (Rule 12.7)', () => {
  for (const [place, build] of INTERPOLATE_PLACES) {
    it(`${place}: an optional named sampling is TI3 in both halves`, () => {
      bothSay(
        bothHalves(build('', 'interpolate: [type: "linear", sampling?: "centroid"]')),
        [['TS8028', TI3('sampling?: "centroid"')]],
        ['typescript 2344'],
      );
    });
  }
});

describe('a union in the sampling place keeps S28 (change 0167, Amendment A3, Q-A)', () => {
  for (const [place, build] of INTERPOLATE_PLACES) {
    it(`${place}: Q-A, a union of samplings in a pair is S28`, () => {
      bothRefuse(
        build('type S = "centroid" | "sample";', 'interpolate: ["linear", S]'),
        'TS8028',
        interpolateSentence,
      );
    });
  }
});
