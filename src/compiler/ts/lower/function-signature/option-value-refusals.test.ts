// Verifies: Rule 6.6
import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import {
  USE,
  fragmentResult,
  structField,
  INTERPOLATE_PLACES,
  pair,
  BLEND_PLACES,
  typeshadeLines,
  bothSay,
  interpolateSentence,
  TI3,
  TB1,
  TB2,
  TB3,
  bareResultSentence,
  sameModule,
} from '../../../../testing/option-value-fixtures.js';

describe('a value with no single meaning is refused (Rule 6.6, OD-13)', () => {
  it.each(INTERPOLATE_PLACES)('%s: a union of strings gets the sentence it had', (_n, place) => {
    bothRefuse(
      place('type S = "flat" | "linear";', 'interpolate: S'),
      'TS8028',
      interpolateSentence,
    );
    bothRefuse(
      place('type S = "flat" | "linear";', '"interpolate": S'),
      'TS8028',
      interpolateSentence,
    );
  });

  it.each(BLEND_PLACES)('%s: a union of 0 and 1 is TB1', (_name, place) => {
    bothRefuse(place('type Z = 0 | 1;', 'Z'), 'TS8028', TB1('Z'));
    bothRefuse(place('', '0 | 1'), 'TS8028', TB1('0 | 1'));
  });

  it('a union of one value is that value', () => {
    sameModule(
      bothTake(structField('type S = "flat" | "flat";', 'interpolate: S')),
      bothTake(structField('', 'interpolate: "flat"')),
    );
  });

  it('a bare result written { blend_src: 0 | 1 } gives the one sentence of the value (TB1)', () => {
    bothRefuse(fragmentResult('type S = 0 | 1;', 'blend_src: S'), 'TS8028', TB1('S'));
  });

  it('a bare result written with a valid value keeps its own sentence', () => {
    bothRefuse(fragmentResult('', 'blend_src: 1'), 'TS8028', bareResultSentence('1'));
    bothRefuse(fragmentResult('', '"blend_src": 1'), 'TS8028', bareResultSentence('1'));
    bothRefuse(fragmentResult('type O = 1;', 'blend_src: O'), 'TS8028', bareResultSentence('O'));
  });

  it('a type that is not 0 or 1 is TB2, and TypeScript says its own line beside it', () => {
    for (const [, place] of BLEND_PLACES) {
      bothSay(bothHalves(place('', 'number')), [['TS8028', TB2('number')]], ['typescript 2344']);
      bothSay(bothHalves(place('', '-1')), [['TS8028', TB2('-1')]], ['typescript 2344']);
    }
  });

  it('a cycle is refused where TypeScript refuses it too', () => {
    bothSay(
      bothHalves(structField('type S = T;\ntype T = S;', 'interpolate: S')),
      [['TS8028', interpolateSentence]],
      ['typescript 2456', 'typescript 2456'],
    );
    bothSay(
      bothHalves(pair('type Z = Y;\ntype Y = Z;', 'blend_src: Z', 'blend_src: 1')),
      [['TS8028', TB2('Z')]],
      ['typescript 2456', 'typescript 2456'],
    );
  });

  it('a string and a number keep the sentence of interpolate, beside the TypeScript line', () => {
    for (const written of ['string', 'number']) {
      bothSay(
        bothHalves(structField(`type S = ${written};`, 'interpolate: S')),
        [['TS8028', interpolateSentence]],
        ['typescript 2344'],
      );
    }
  });
});

describe('a literal that WGSL does not take keeps the sentence of the literal (Rule 6.6)', () => {
  const unknownType = 'interpolate type "bogus" is not one WGSL has: perspective, linear, flat.';
  const integerText =
    '"VOut.id" is "u32" at a location, so its interpolation is "flat"; "perspective" is not one ' +
    'an integer has. Drop the interpolate option — it is derived from the type — or send an f32.';
  const samplingText =
    'interpolate type "flat" takes the sampling first or either, not "centroid".';
  const slotText = 'blend_src takes 0 or 1 — the two sources a dual-source blend mixes — not 2.';

  it('an alias of "bogus" is the sentence of "bogus"', () => {
    bothSay(
      bothHalves(structField('type S = "bogus";', 'interpolate: S')),
      [['TS8028', unknownType]],
      ['typescript 2344'],
    );
    bothSay(
      bothHalves(structField('', 'interpolate: "bogus"')),
      [['TS8028', unknownType]],
      ['typescript 2344'],
    );
  });

  it('an alias of "perspective" on a u32 field is the sentence of the integer', () => {
    const source = (value: string, aliases = ''): string =>
      `${USE}${aliases}\nclass VOut { pos: builtin<"position">; id: location<0, u32, { interpolate: ${value} }>; }\n` +
      '@vertex export function vs(): VOut { return new VOut(); }';
    bothRefuse(source('S', 'type S = "perspective";'), 'TS8003', integerText);
    bothRefuse(source('"perspective"'), 'TS8003', integerText);
  });

  it('a pair whose sampling comes from an alias gets the sentence of the sampling', () => {
    for (const [, place] of INTERPOLATE_PLACES) {
      bothRefuse(place('type C = "centroid";', 'interpolate: ["flat", C]'), 'TS8028', samplingText);
    }
  });

  it('an alias of 2 is the sentence of the literal 2', () => {
    bothSay(
      bothHalves(pair('type Z = 2;', 'blend_src: Z', 'blend_src: 1')),
      [['TS8010', slotText]],
      ['typescript 2344'],
    );
  });
});

describe('a form that is not supported yet says so (Rule 6.6, OD-9)', () => {
  const INTERPOLATE_FORMS = [
    ['a conditional type', 'type S = true extends true ? "flat" : "linear";'],
    ['an indexed access', 'type K = { v: "flat" };\ntype S = K["v"];'],
  ] as const;

  for (const [place, build] of INTERPOLATE_PLACES) {
    it.each(INTERPOLATE_FORMS)(`${place}: %s is TI3`, (_form, aliases) => {
      bothRefuse(build(aliases, 'interpolate: S'), 'TS8028', TI3('S'));
    });
  }

  const TYPEOF_FORMS = [
    ['the type place', 'const K = "flat";', 'interpolate: typeof K'],
    ['the sampling place', 'const K = "centroid";', 'interpolate: ["linear", typeof K]'],
  ] as const;

  for (const [place, build] of INTERPOLATE_PLACES) {
    it.each(TYPEOF_FORMS)(`${place}: a typeof query in %s is TI3`, (_where, aliases, options) => {
      const halves = bothHalves(build(aliases, options));
      const lines = typeshadeLines(halves.compiler);
      expect(lines.at(-1)).toBe(`typeshade TS8028: ${TI3('typeof K')}`);
      expect(typeshadeLines(halves.editor)).toEqual(lines);
    });
  }

  it('an enum member is TI3 beside the TS8003 of the string member', () => {
    const halves = bothHalves(structField('enum E { F = "flat" }', 'interpolate: E.F'));
    const lines = typeshadeLines(halves.compiler);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^typeshade TS8003: Enum member "E.F" has a string value/);
    expect(lines[1]).toBe(`typeshade TS8028: ${TI3('E.F')}`);
    expect(typeshadeLines(halves.editor)).toEqual(lines);
  });

  it.each(BLEND_PLACES)('%s: a conditional type is TB3', (_name, place) => {
    bothRefuse(place('type Z = true extends true ? 0 : 1;', 'Z'), 'TS8028', TB3('Z'));
  });

  it.each(BLEND_PLACES)('%s: a typeof query and an enum member are TB3', (_name, place) => {
    bothRefuse(place('const K = 0;\ntype Z = typeof K;', 'Z'), 'TS8028', TB3('Z'));
    bothRefuse(place('enum E { Z = 0 }', 'E.Z'), 'TS8028', TB3('E.Z'));
  });

  it('an indexed access of blend_src is TB3 and no struct is read from the alias', () => {
    bothRefuse(
      pair('type K = { v: 0 };\ntype Z = K["v"];', 'blend_src: Z', 'blend_src: 1'),
      'TS8028',
      TB3('Z'),
    );
  });

  it('a refused blend_src value hides the slot sentences of its struct', () => {
    bothRefuse(pair('type Z = 0 | 1;', 'blend_src: Z', 'blend_src: Z'), 'TS8028', [
      TB1('Z'),
      TB1('Z'),
    ]);
  });
});

describe('a form with one meaning that is not read yet says so (Rule 6.6, OD-9, OD-13)', () => {
  const GENERIC = 'type Id<T> = T;';

  it.each(BLEND_PLACES)('%s: an intersection and a generic alias are TB3', (_name, place) => {
    bothRefuse(place('type A = 0;', 'A & 0'), 'TS8028', TB3('A & 0'));
    bothRefuse(place(GENERIC, 'Id<0>'), 'TS8028', TB3('Id<0>'));
  });

  for (const [place, build] of INTERPOLATE_PLACES) {
    it(`${place}: an intersection and a generic alias are TI3`, () => {
      bothRefuse(build('', 'interpolate: "flat" & string'), 'TS8028', TI3('"flat" & string'));
      bothRefuse(build(GENERIC, 'interpolate: Id<"flat">'), 'TS8028', TI3('Id<"flat">'));
      bothRefuse(build(GENERIC, 'interpolate: ["linear", Id<"centroid">]'), 'TS8028', [
        TI3('Id<"centroid">'),
      ]);
    });

    it(`${place}: an optional and a rest element of a pair are TI3`, () => {
      bothSay(
        bothHalves(build('', 'interpolate: ["linear", "centroid"?]')),
        [['TS8028', TI3('"centroid"?')]],
        ['typescript 2344'],
      );
      bothSay(
        bothHalves(build('', 'interpolate: ["linear", ...string[]]')),
        [['TS8028', TI3('...string[]')]],
        ['typescript 2344'],
      );
    });
  }

  it('a type that is not an alias keeps the sentence for another type', () => {
    for (const [, place] of BLEND_PLACES) {
      bothSay(
        bothHalves(place('', 'Array<0>')),
        [['TS8028', TB2('Array<0>')]],
        ['typescript 2344'],
      );
    }
  });
});

describe('a namespace member of blend_src is one diagnostic (Rule 12.4)', () => {
  const namespaceText =
    'A namespace holds functions, constants, classes and namespaces; a type inside "N" has no ' +
    'flattened form. Declare it at the top level of the file.';
  const NAMESPACE = 'namespace N { export type Z = 0; }';

  it.each(BLEND_PLACES)(
    '%s: N.Z gives the namespace sentence and no slot sentence',
    (_n, place) => {
      bothRefuse(place(NAMESPACE, 'N.Z'), 'TS8014', namespaceText);
    },
  );

  const NAMESPACE_INTERPOLATE = 'namespace N { export type Z = "flat"; }';

  for (const [place, build] of INTERPOLATE_PLACES) {
    it(`${place}: N.Z as the type and as the sampling of interpolate gives the namespace sentence alone`, () => {
      bothRefuse(build(NAMESPACE_INTERPOLATE, 'interpolate: N.Z'), 'TS8014', namespaceText);
      bothRefuse(
        build(NAMESPACE_INTERPOLATE, 'interpolate: [N.Z, "centroid"]'),
        'TS8014',
        namespaceText,
      );
      bothRefuse(
        build('namespace N { export type Z = "centroid"; }', 'interpolate: ["linear", N.Z]'),
        'TS8014',
        namespaceText,
      );
    });
  }
});
