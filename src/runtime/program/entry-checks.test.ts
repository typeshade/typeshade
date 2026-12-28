// Verifies: Rule 6.6

import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { packModule } from '../../compiler/ts/pack.js';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import type { Pack, PackEntry } from '../../core/manifest-types.js';
import { checkDrawnPair } from './entry-checks.js';
import {
  ISSUE,
  LEGIT,
  POSITION,
  SECOND,
  TYPED,
  retyped,
  sampled,
} from './testing/two-vertex-modules.js';

const manifestOf = (source: string): Pack => {
  const r = compile(source, { fileName: 'pair.shade.ts' });
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return packModule(r.module, { console: false });
};

const PREFIX = 'The render pipeline of "fs"';

const twoWays = (left: string, entered: string): string =>
  `${PREFIX}: @location(0) leaves "va" with @interpolate(${left}) and enters "fs" with ` +
  `@interpolate(${entered}); an interstage slot is interpolated one way on both sides. ` +
  'Write one interpolation on both, or draw another pair.';

const TWO_VERTEX_WARNING = 'Backend emit failed: glsl-es300: the vertex stage has 2';

const TWO_FRAGMENT_WARNING = 'Backend emit failed: glsl-es300: the fragment stage has 2';

const entryOf = (m: Pack, name: string): PackEntry => m.entries.find((e) => e.name === name)!;

const refusal = (m: Pack, vs: string, fs: string): string => {
  try {
    checkDrawnPair(entryOf(m, vs), entryOf(m, fs), PREFIX);
  } catch (e) {
    return e instanceof TypeError ? e.message : `not a TypeError: ${String(e)}`;
  }
  return 'no refusal';
};

describe('the pair of entries that a host draws (Rule 6.6)', () => {
  it('refuses a fragment input that reads a location the vertex entry names otherwise', () => {
    expect(refusal(manifestOf(ISSUE), 'va', 'fs')).toBe(
      'The render pipeline of "fs": @location(0) leaves "va" as "z" and enters "fs" as "y"; ' +
        'GLSL ES 3.00 links a varying by name, so the two sides of a slot carry one name. ' +
        'Rename one of them, or draw another pair.',
    );
  });

  it('refuses a fragment location that only a builtin of the same name shares with the vertex entry', () => {
    expect(refusal(manifestOf(SECOND), 'va', 'fs')).toContain(
      '@location(1) leaves "va" as "x0" and enters "fs" as "x"; GLSL ES 3.00 links a varying by name',
    );
  });

  it('refuses a fragment input at a location that the vertex entry does not produce', () => {
    expect(refusal(manifestOf(ISSUE), 'vb', 'fs')).toBe(
      'The render pipeline of "fs": "fs" reads @location(0), which "vb" does not produce. ' +
        'Give it an output there, or draw another pair.',
    );
  });

  it('leaves a slot of one name and two types to the backends', () => {
    expect(refusal(manifestOf(TYPED), 'vb', 'fa')).toBe('no refusal');
  });

  it.each([
    ['u32', 'f32'],
    ['f32', 'i32'],
  ])('leaves a %s output read as %s, with no written interpolation, to the backends', (a, b) => {
    bothTake(retyped(a, b), { allowedWarnings: [TWO_VERTEX_WARNING] });
    expect(refusal(manifestOf(retyped(a, b)), 'va', 'fs')).toBe('no refusal');
  });

  it('takes the two matching pairs of a module and refuses its two cross pairs', () => {
    const m = manifestOf(LEGIT);
    expect(refusal(m, 'va', 'fa')).toBe('no refusal');
    expect(refusal(m, 'vb', 'fb')).toBe('no refusal');
    expect(refusal(m, 'va', 'fb')).toContain('leaves "va" as "a" and enters "fb" as "b"');
    expect(refusal(m, 'vb', 'fa')).toContain('leaves "vb" as "b" and enters "fa" as "a"');
  });

  it('takes a vertex entry with no fragment entry', () => {
    expect(() => checkDrawnPair(entryOf(manifestOf(LEGIT), 'va'), undefined, PREFIX)).not.toThrow();
  });

  it('does not read a builtin as a varying', () => {
    const m = manifestOf(ISSUE);
    const fragment = entryOf(m, 'fs');
    const builtinOnly = {
      ...fragment,
      inputs: [{ name: 'q', emitted: 'q', type: 'vec4<f32>', builtin: 'position' }],
    };
    expect(() => checkDrawnPair(entryOf(m, 'vb'), builtinOnly, PREFIX)).not.toThrow();
  });

  it.each([
    ['a struct field', 'interface S { NAME: location<0, f32>; }', 's: S', 's.NAME'],
    ['a bare parameter', '', 'NAME: location<0, f32>', 'NAME'],
  ])(
    'takes a matching pair whose name is %s, in a reserved word too',
    (_form, decl, params, use) => {
      for (const name of ['y', 'input', 'texture', 'varying', 'type', 'sample', 'gl_x']) {
        const source = `"use typeshade";
interface O { p: builtin<"position">; ${name}: location<0, f32>; }
@vertex export function va(i: builtin<"vertex_index">): O { return { p: ${POSITION}, ${name}: 0.5 }; }
${decl.replaceAll('NAME', name)}
@fragment export function fs(${params.replaceAll('NAME', name)}): vec4 { return vec4(${use.replaceAll('NAME', name)}, 0., 0., 1.); }
`;
        expect(refusal(manifestOf(source), 'va', 'fs')).toBe('no refusal');
      }
    },
  );

  it('refuses a slot sampled two ways, and names both sides', () => {
    const source = sampled('["perspective", "centroid"]', '');
    bothTake(source, { allowedWarnings: [TWO_VERTEX_WARNING] });
    expect(refusal(manifestOf(source), 'va', 'fs')).toBe(
      twoWays('perspective, centroid', 'perspective, center'),
    );
  });

  it('refuses a slot sampled two ways by one of two fragment entries of one vertex entry', () => {
    const source = `${sampled('["perspective", "centroid"]', '', 'f32', 1)}@fragment export function other(): vec4 { return vec4(1.); }
`;
    bothTake(source, { allowedWarnings: [TWO_FRAGMENT_WARNING] });
    const m = manifestOf(source);
    expect(refusal(m, 'va', 'fs')).toBe(twoWays('perspective, centroid', 'perspective, center'));
    expect(refusal(m, 'va', 'other')).toBe('no refusal');
  });

  const CENTER = 'perspective, center';
  const CENTROID = 'perspective, centroid';

  it.each([
    ['nothing and nothing', '', '', 'f32', null],
    ['nothing and perspective', '', '"perspective"', 'f32', null],
    ['perspective, center and nothing', '["perspective", "center"]', '', 'f32', null],
    [
      'centroid and centroid',
      '["perspective", "centroid"]',
      '["perspective", "centroid"]',
      'f32',
      null,
    ],
    ['flat and flat, first', '"flat"', '["flat", "first"]', 'f32', null],
    ['an integer with nothing and flat', '', '"flat"', 'u32', null],
    ['centroid and nothing', '["perspective", "centroid"]', '', 'f32', [CENTROID, CENTER]],
    ['nothing and centroid', '', '["perspective", "centroid"]', 'f32', [CENTER, CENTROID]],
    ['sample and nothing', '["perspective", "sample"]', '', 'f32', ['perspective, sample', CENTER]],
    ['flat and nothing', '"flat"', '', 'f32', ['flat, first', CENTER]],
    ['linear and nothing', '"linear"', '', 'f32', ['linear, center', CENTER]],
    [
      'flat, first and flat, either',
      '["flat", "first"]',
      '["flat", "either"]',
      'f32',
      ['flat, first', 'flat, either'],
    ],
    [
      'an integer with nothing and flat, either',
      '',
      '["flat", "either"]',
      'u32',
      ['flat, first', 'flat, either'],
    ],
  ] as const)(
    'reads %s as compile() reads the one pair of a module',
    (_pair, vs, fs, type, sides) => {
      const onePair = bothHalves(sampled(vs, fs, type, 1));
      for (const half of [onePair.compiler, onePair.editor]) {
        expect(half.some((d) => d.includes('TS8010: @location(0) leaves "va" with'))).toBe(
          sides !== null,
        );
      }
      expect(refusal(manifestOf(sampled(vs, fs, type)), 'va', 'fs')).toBe(
        sides === null ? 'no refusal' : twoWays(sides[0], sides[1]),
      );
    },
  );
});
