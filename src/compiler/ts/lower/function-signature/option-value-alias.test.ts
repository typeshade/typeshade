// Verifies: Rule 6.6
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import {
  USE,
  structField,
  INTERPOLATE_PLACES,
  pair,
  interpolateSentence,
  TB1,
  takeBlend,
  sameModule,
} from '../../../../testing/option-value-fixtures.js';

describe('the literal forms are read as they were (Rule 6.6)', () => {
  it.each(INTERPOLATE_PLACES)('%s: "flat" and a pair emit @interpolate', (_name, place) => {
    expect(bothTake(place('', 'interpolate: "flat"')).result.wgsl).toContain('@interpolate(flat)');
    const pairText = bothTake(place('', 'interpolate: ["perspective", "centroid"]')).result.wgsl;
    expect(pairText).toContain('@interpolate(perspective, centroid)');
  });

  it('a pair of blend_src emits the dual-source pair', () => {
    const wgsl = takeBlend(pair('', 'blend_src: 0', 'blend_src: 1'));
    expect(wgsl).toContain('enable dual_source_blending;');
    expect(wgsl).toContain('@blend_src(0)');
    expect(wgsl).toContain('@blend_src(1)');
  });
});

describe('the value of interpolate is read through aliases (Rule 6.6)', () => {
  const FORMS = [
    ['an alias', 'type S = "flat";', 'interpolate: S', 'interpolate: "flat"'],
    ['a chain', 'type S0 = "flat";\ntype S = S0;', 'interpolate: S', 'interpolate: "flat"'],
    ['parentheses', 'type S = ("flat");', 'interpolate: S', 'interpolate: "flat"'],
    [
      'an alias in the type place',
      'type S = "perspective";',
      'interpolate: [S, "centroid"]',
      'interpolate: ["perspective", "centroid"]',
    ],
    [
      'an alias in the sampling place',
      'type C = "centroid";',
      'interpolate: ["perspective", C]',
      'interpolate: ["perspective", "centroid"]',
    ],
    [
      'two aliases',
      'type S = "perspective";\ntype C = "centroid";',
      'interpolate: [S, C]',
      'interpolate: ["perspective", "centroid"]',
    ],
    [
      'an alias of the whole pair',
      'type P = ["perspective", "centroid"];',
      'interpolate: P',
      'interpolate: ["perspective", "centroid"]',
    ],
    [
      'a readonly alias of the whole pair',
      'type P = readonly ["perspective", "centroid"];',
      'interpolate: P',
      'interpolate: ["perspective", "centroid"]',
    ],
    ['a quoted member name', 'type S = "flat";', '"interpolate": S', 'interpolate: "flat"'],
  ] as const;

  for (const [place, build] of INTERPOLATE_PLACES) {
    it.each(FORMS)(
      `${place}: %s emits the module of the literal`,
      (_form, aliases, alias, literal) => {
        const read = bothTake(build(aliases, alias));
        sameModule(read, bothTake(build('', literal)));
        expect(read.result.wgsl).toContain('@interpolate(');
      },
    );
  }

  it.each(INTERPOLATE_PLACES)('%s: linear reads through aliases in WGSL', (_name, place) => {
    const literal = bothHalves(place('', 'interpolate: ["linear", "centroid"]'));
    const read = bothHalves(place('type P = ["linear", "centroid"];', 'interpolate: P'));
    expect(read.compiler).toEqual([]);
    expect(read.editor).toEqual([]);
    expect(read.result.wgsl).toBe(literal.result.wgsl);
    expect(read.result.wgsl).toContain('@interpolate(linear, centroid)');
  });

  it('a quoted member name is the same member for a literal value', () => {
    for (const [, place] of INTERPOLATE_PLACES) {
      sameModule(
        bothTake(place('', '"interpolate": "flat"')),
        bothTake(place('', 'interpolate: "flat"')),
      );
    }
  });

  it('an alias of "flat" on a u32 field is the flat integer, as "flat" is', () => {
    const source = (written: string, aliases = ''): string =>
      `${USE}${aliases}\nclass VOut { pos: builtin<"position">; id: location<0, u32, { interpolate: ${written} }>; }\n` +
      '@vertex export function vs(): VOut { return new VOut(); }';
    const read = bothTake(source('S', 'type S = "flat";'));
    expect(read.result.wgsl).toContain('@location(0) @interpolate(flat) id: u32');
    sameModule(read, bothTake(source('"flat"')));
  });
});

describe('the value of blend_src is read through aliases (Rule 6.6)', () => {
  const literal = takeBlend(pair('', 'blend_src: 0', 'blend_src: 1'));

  it.each([
    ['aliases', 'type Z = 0;\ntype O = 1;', 'blend_src: Z', 'blend_src: O'],
    ['a chain', 'type Z0 = 0;\ntype Z = Z0;\ntype O = 1;', 'blend_src: Z', 'blend_src: O'],
    ['a mixed pair, the alias first', 'type Z = 0;', 'blend_src: Z', 'blend_src: 1'],
    ['a mixed pair, the alias second', 'type O = 1;', 'blend_src: 0', 'blend_src: O'],
    ['quoted member names', '', '"blend_src": 0', '"blend_src": 1'],
    ['quoted names and aliases', 'type Z = 0;', '"blend_src": Z', 'blend_src: 1'],
  ])('%s emit the module of the literal pair', (_name, aliases, first, second) => {
    expect(takeBlend(pair(aliases, first, second))).toBe(literal);
  });
});

describe('an alias that another shader file declares is read too (Rule 6.6)', () => {
  const LIBRARY =
    'export type Flat = "flat";\nexport type Both = "flat" | "linear";\nexport type Zero = 0;\n' +
    'export type Either = 0 | 1;\ntype Hidden = 1;\nexport type ThroughHidden = Hidden;\n';
  const readDocument = (uri: string): string | undefined =>
    uri.endsWith('lib.shade.ts') ? `${USE}${LIBRARY}` : undefined;
  const options = { compile: { readDocument } };
  const imports = (names: string): string => `import type { ${names} } from "./lib.shade.ts";`;

  it('an imported alias of "flat", beside a local alias of the same name, is "flat"', () => {
    const aliases = `${imports('Flat as LF')}\ntype Flat = "linear";`;
    const read = bothTake(structField(aliases, 'interpolate: LF'), options);
    sameModule(read, bothTake(structField('', 'interpolate: "flat"')));
  });

  it('an imported pair of blend_src is the pair, through an unexported alias too', () => {
    const aliases = imports('Zero as LZ, ThroughHidden');
    const read = takeBlend(pair(aliases, 'blend_src: LZ', 'blend_src: ThroughHidden'), options);
    expect(read).toBe(takeBlend(pair('', 'blend_src: 0', 'blend_src: 1')));
  });

  it('a refusal names the alias as the author wrote it', () => {
    bothRefuse(
      structField(imports('Both as LB'), 'interpolate: LB'),
      'TS8028',
      interpolateSentence,
      options,
    );
    bothRefuse(
      pair(imports('Either as LE'), 'blend_src: LE', 'blend_src: 1'),
      'TS8028',
      TB1('LE'),
      options,
    );
  });
});
