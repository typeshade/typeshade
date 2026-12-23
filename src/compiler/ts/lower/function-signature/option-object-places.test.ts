// Verifies: Rule 6.6, Rule 6.9
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import {
  ALL_PLACES,
  LOCATION_PLACES,
  POSITION_PLACES,
} from '../../../../testing/options-object-fixtures.js';
import { USE, pair, sameModule, takeBlend } from '../../../../testing/option-value-fixtures.js';

const fragmentOf = (result: string, aliases = ''): string =>
  `${USE}${aliases}\n@fragment export function fs(): ${result} { return vec4(1); }`;

describe('rows that stay as they were (N1, L1, P1)', () => {
  it.each(ALL_PLACES.map((p) => [p.name, p] as const))('%s: options in place', (_name, place) => {
    const halves = bothTake(place.source('', `{ ${place.key}: ${place.value} }`));
    expect(halves.result.wgsl).toContain(place.attribute);
  });

  it('P1: a pair of blend_src in place', () => {
    const wgsl = takeBlend(pair('', 'blend_src: 0', 'blend_src: 1'));
    expect(wgsl).toContain('enable dual_source_blending;');
    expect(wgsl).toContain('@blend_src(0)');
    expect(wgsl).toContain('@blend_src(1)');
  });
});

describe('an imported options type is read (N4, L5)', () => {
  const lib = '/p/b.shade.ts';
  const main = '/p/a.shade.ts';
  const imported = (declares: string, names: string, place: (options: string) => string) => {
    const files: Record<string, string> = {
      [lib]: `"use typeshade";\n${declares}\n`,
      [main]: `${place('LO')}`.replace(
        '"use typeshade"',
        `"use typeshade";\nimport type { ${names} } from './b.shade.ts'`,
      ),
    };
    return bothTake(files[main]!, {
      fileName: main,
      compile: { readDocument: (name) => files[name] },
    });
  };
  const forms = (key: string, value: string) =>
    [
      ['an alias', `export type O = { ${key}: ${value} };`],
      ['an interface', `export interface O { ${key}: ${value} }`],
      ['a class', `export class O { ${key}: ${value}; }`],
      ['an alias of an unexported alias', `type H = { ${key}: ${value} };\nexport type O = H;`],
    ] as const;

  for (const place of ALL_PLACES) {
    it.each(forms(place.key, place.value))(`${place.name}: %s`, (_form, declares) => {
      const read = imported(declares, 'O as LO', (options) => place.source('', options));
      const inPlace = bothTake(place.source('', `{ ${place.key}: ${place.value} }`));
      sameModule(read, inPlace);
      expect(read.result.wgsl).toContain(place.attribute);
      expect(read.result.wgsl).not.toMatch(/\bstruct (O|H|LO)\b/);
    });
  }
});

describe('the pair of blend_src and the options of one field read from named types (P2, P3)', () => {
  const field = (first: string, aliases: string): string =>
    `${USE}${aliases}\nclass P {\n  a: location<0, vec4, ${first}>;\n  b: location<0, vec4, { blend_src: 1 }>;\n}\n` +
    '@fragment export function fs(): P { return new P(); }';

  it('an alias and an interface of { blend_src: 0 } give the module of the pair in place', () => {
    const inPlace = takeBlend(pair('', 'blend_src: 0', 'blend_src: 1'));
    for (const aliases of ['type O = { blend_src: 0 };', 'interface O { blend_src: 0 }']) {
      expect(takeBlend(field('O', aliases))).toBe(inPlace);
    }
  });

  it('an alias intersection and the one in place give the module of the merged options', () => {
    const merged = takeBlend(pair('', 'blend_src: 0, interpolate: "flat"', 'blend_src: 1'));
    const aliases = 'type A = { interpolate: "flat" };\ntype B = { blend_src: 0 };';
    expect(takeBlend(field('A & B', aliases))).toBe(merged);
    expect(takeBlend(field('{ interpolate: "flat" } & { blend_src: 0 }', ''))).toBe(merged);
    expect(merged).toContain('@location(0) @blend_src(0) @interpolate(flat) a: vec4<f32>');
  });
});

describe('what is read the same as in place, and what is no option (L10, L11, L12)', () => {
  it('L10: an invariant of false beside an interpolate, named and in an intersection', () => {
    const inPlace = bothHalves(
      fragmentOf('location<0, vec4, { interpolate: "flat", invariant: false }>'),
    );
    const named = bothHalves(
      fragmentOf('location<0, vec4, O>', 'type O = { interpolate: "flat", invariant: false };'),
    );
    const inter = bothHalves(
      fragmentOf(
        'location<0, vec4, A & { invariant: false }>',
        'type A = { interpolate: "flat" };',
      ),
    );
    for (const read of [named, inter]) {
      expect(read.compiler).toEqual(inPlace.compiler);
      expect(read.editor).toEqual(inPlace.editor);
      expect(read.result.wgsl).toBe(inPlace.result.wgsl);
    }
    expect(inPlace.result.wgsl).toContain('@interpolate(flat)');
  });

  it('L12: an alias of {} is no option, as {} in place', () => {
    const inPlace = bothTake(fragmentOf('location<0, vec4, {}>'));
    const named = bothTake(fragmentOf('location<0, vec4, O>', 'type O = {};'));
    sameModule(named, inPlace);
    expect(named.result.wgsl).not.toContain('struct');
    expect(named.result.wgsl).not.toContain('@interpolate');
  });
});

describe('a type that is also a value type stays a struct there (N9, L9, V1, N10, V2)', () => {
  it.each(LOCATION_PLACES.map((p) => [p.name, p] as const))('%s: L9', (_name, place) => {
    const aliases = `type O = { ${place.key}: ${place.value} };\nclass UsesO { o: O; }`;
    const read = bothTake(place.source(aliases, 'O'));
    expect(read.result.wgsl).toContain(place.attribute);
    expect(read.result.wgsl).toMatch(/\bstruct O\b/);
    expect(read.result.wgsl).toMatch(/\bstruct UsesO\b/);
  });

  it.each(POSITION_PLACES.map((p) => [p.name, p] as const))(
    '%s: N9, the value use alone is refused',
    (_name, place) => {
      const aliases = 'type O = { invariant: true };\nclass UsesO { o: O; }';
      bothRefuse(place.source(aliases, 'O'), 'TS8002', 'Unsupported type syntax "true".');
    },
  );

  it('V1: a struct named like options and used as a value type is a struct', () => {
    const source =
      `${USE}type Q = { interpolate: f32 };\n` +
      '@fragment export function fs(q: Q): location<0, vec4> { return vec4(q.interpolate); }';
    const text =
      '"Q.interpolate" has no location and the vertex results give "interpolate" none: ' +
      'write location<n, T> on it.';
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([`typeshade TS8010: ${text}`]);
    expect(halves.editor).toEqual([`typeshade TS8010: ${text}`]);
  });

  it('N10: a name of the written type stays the migration form', () => {
    const source = (type: string): string =>
      `${USE}type U = u32;\n@vertex export function vs(i: builtin<"vertex_index", ${type}>): builtin<"position"> { return vec4(f32(i)); }`;
    const named = bothHalves(source('U'));
    const written = bothHalves(source('u32'));
    const warning =
      '"vertex_index" has the type WGSL gives it, u32: write builtin<"vertex_index">, or run "typeshade migrate".';
    expect(named.compiler).toEqual([]);
    expect(named.editor).toEqual([`typeshade TS8028: ${warning}`]);
    expect(written.editor).toEqual(named.editor);
    expect(named.result.wgsl).toBe(written.result.wgsl);
  });

  it('V2: a name of an object type is the options on every builtin', () => {
    const source = (options: string, aliases = ''): string =>
      `${USE}${aliases}\n@fragment export function fs(): builtin<"frag_depth", ${options}> { return 0.5; }`;
    const sentence =
      'The interpolate option belongs on a location<…> value: it says how a VARYING is ' +
      'interpolated, and a builtin<…> carries its own rule.';
    const named = bothRefuse(source('O', 'type O = { interpolate: "flat" };'), 'TS8010', sentence);
    const inPlace = bothRefuse(source('{ interpolate: "flat" }'), 'TS8010', sentence);
    expect(named.result.wgsl).toBeUndefined();
    expect(inPlace.result.wgsl).toBeUndefined();
    expect(named.compiler).toEqual(inPlace.compiler);
    expect(named.editor).toEqual(inPlace.editor);
  });
});

describe('a generic alias with a constraint that its argument breaks (Q3)', () => {
  it('is read by the compiler, and TypeScript refuses it in the editor', () => {
    const [place] = LOCATION_PLACES;
    const halves = bothHalves(
      place!.source('type Opt<T extends "flat"> = { interpolate: T };', 'Opt<"linear">'),
    );
    expect(halves.compiler).toEqual([]);
    expect(halves.result.wgsl).toContain('@interpolate(linear)');
    expect(halves.editor).toEqual([
      expect.stringMatching(
        /^typescript 2344: Type '"linear"' does not satisfy the constraint '"flat"'\./,
      ),
    ]);
  });
});
