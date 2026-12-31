// Verifies: Rule 4.2, Rule 6.6, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake, type BothHalves } from '../../testing/both-halves.js';

const USE = '"use typeshade"\n';

type Place = 'result' | 'parameter' | 'field';

const FIELD_OUT = `interface Io { p: builtin<"position">; f: $T }
@vertex export function vs(): Io { return { p: vec4(0., 0., 0., 1.), f: $V } }
@fragment export function fs(i: Io): vec4 { return vec4(0.) }`;

const SOURCES: Readonly<Record<string, Readonly<Record<Place, string>>>> = {
  position: {
    result: '@vertex export function vs(): $T { return vec4(0., 0., 0., 1.) }',
    parameter: '@fragment export function fs(p: $T): vec4 { return p }',
    field: `interface Io { p: $T; u: location<0, vec2> }
@vertex export function vs(): Io { return { p: vec4(0., 0., 0., 1.), u: vec2(0.) } }
@fragment export function fs(i: Io): vec4 { return vec4(i.u, 0., 1.) }`,
  },
  location: {
    result: '@fragment export function fs(): $T { return vec4(0.) }',
    parameter: '@fragment export function fs(l: $T): vec4 { return l }',
    field: FIELD_OUT.replace('$V', 'vec4(0.)'),
  },
  vertexIndex: {
    result: '',
    parameter: '@vertex export function vs(i: $T): vec4 { return vec4(f32(i)) }',
    field: `class In { i: $T }
@vertex export function vs(v: In): vec4 { return vec4(f32(v.i)) }`,
  },
  fragDepth: {
    result: '@fragment export function fs(): $T { return 0.5 }',
    parameter: '',
    field: `interface Out { c: location<0, vec4>; d: $T }
@fragment export function fs(): Out { return { c: vec4(0.), d: 0.5 } }`,
  },
};

const sourceOf = (kind: string, place: Place, written: string, alias?: string): string => {
  const prelude = alias === undefined ? '' : `type ${alias} = ${written}\n`;
  return `${USE}${prelude}${SOURCES[kind]![place].replaceAll('$T', alias ?? written)}`;
};

const lines = (halves: BothHalves): readonly string[][] => [
  [...halves.compiler].sort(),
  [...halves.editor].sort(),
];

function sameReading(named: BothHalves, inPlace: BothHalves): void {
  expect(named.result.wgsl).toBe(inPlace.result.wgsl);
  expect(named.result.glsl).toEqual(inPlace.result.glsl);
  expect(lines(named)).toEqual(lines(inPlace));
}

const ROWS: readonly [string, string, Place, string][] = [
  ['position', 'builtin<"position">', 'result', '-> @builtin(position) vec4<f32>'],
  ['position', 'builtin<"position">', 'parameter', '@builtin(position) p: vec4<f32>'],
  ['position', 'builtin<"position">', 'field', '@builtin(position) p: vec4<f32>'],
  [
    'position',
    'builtin<"position", { invariant: true }>',
    'result',
    '-> @invariant @builtin(position) vec4<f32>',
  ],
  [
    'position',
    'builtin<"position", { invariant: true }>',
    'parameter',
    '@invariant @builtin(position) p: vec4<f32>',
  ],
  [
    'position',
    'builtin<"position", { invariant: true }>',
    'field',
    '@invariant @builtin(position) p: vec4<f32>',
  ],
  ['location', 'location<3, vec4>', 'result', '-> @location(3) vec4<f32>'],
  ['location', 'location<3, vec4>', 'parameter', '@location(3) l: vec4<f32>'],
  ['location', 'location<3, vec4>', 'field', '@location(3) f: vec4<f32>'],
  [
    'location',
    'location<3, vec4, { interpolate: "flat" }>',
    'result',
    '-> @location(3) @interpolate(flat) vec4<f32>',
  ],
  [
    'location',
    'location<3, vec4, { interpolate: "flat" }>',
    'parameter',
    '@location(3) @interpolate(flat) l: vec4<f32>',
  ],
  [
    'location',
    'location<3, vec4, { interpolate: "flat" }>',
    'field',
    '@location(3) @interpolate(flat) f: vec4<f32>',
  ],
  ['vertexIndex', 'builtin<"vertex_index">', 'parameter', '@builtin(vertex_index) i: u32'],
  ['vertexIndex', 'builtin<"vertex_index">', 'field', '@builtin(vertex_index) i: u32'],
  ['fragDepth', 'builtin<"frag_depth">', 'result', '-> @builtin(frag_depth) f32'],
  ['fragDepth', 'builtin<"frag_depth">', 'field', '@builtin(frag_depth) d: f32'],
];

describe('an attribute type behind a type alias is read as its target', () => {
  it.each(ROWS)('%s: %s at a %s, named and in place', (kind, written, place, attribute) => {
    const named = bothTake(sourceOf(kind, place, written, 'A'));
    const inPlace = bothTake(sourceOf(kind, place, written));
    expect(inPlace.result.wgsl).toContain(attribute);
    sameReading(named, inPlace);
  });

  it('reads a chain of aliases', () => {
    const chain = `${USE}type A = location<3, vec4, { interpolate: "flat" }>\ntype B = A\ntype C = B\n`;
    const body = '@fragment export function fs(l: C): vec4 { return l }';
    const named = bothTake(chain + body);
    expect(named.result.wgsl).toContain('@location(3) @interpolate(flat) l: vec4<f32>');
    sameReading(
      named,
      bothTake(sourceOf('location', 'parameter', 'location<3, vec4, { interpolate: "flat" }>')),
    );
  });

  it('reads an imported alias', () => {
    const library =
      '"use typeshade"\nexport type L = location<3, vec4>\nexport type P = builtin<"position">\n';
    const options = {
      fileName: '/a.shade.ts',
      compile: { readDocument: (path: string) => (path === '/lib.shade.ts' ? library : undefined) },
    };
    const source = `${USE}import type { L, P } from "./lib.shade.ts"
interface Io { p: P; c: L }
@vertex export function vs(): Io { return { p: vec4(0., 0., 0., 1.), c: vec4(0.) } }
@fragment export function fs(i: Io): vec4 { return i.c }`;
    const named = bothTake(source, options);
    expect(named.result.wgsl).toContain('@location(3) c: vec4<f32>');
    expect(named.result.wgsl).toContain('@builtin(position) p: vec4<f32>');
    const inPlace = bothTake(
      source
        .replace(/import .*\n/, '')
        .replace('p: P; c: L', 'p: builtin<"position">; c: location<3, vec4>'),
    );
    sameReading(named, inPlace);
  });

  it('reads a location whose type is body-decided, as it does in place', () => {
    const body = '{ const xs = [1, 2, 3, 4]; return vec4(f32(xs[l])) }';
    const inPlace = bothTake(
      `${USE}@fragment export function fs(l: location<2, number>): vec4 ${body}`,
    );
    const named = bothTake(
      `${USE}type L = location<2, number>\n@fragment export function fs(l: L): vec4 ${body}`,
    );
    expect(named.result.wgsl).toContain('@location(2) @interpolate(flat) l: i32');
    sameReading(named, inPlace);
  });
});

describe('the refusal of an attribute type behind a type alias is the one in place', () => {
  const REFUSED: readonly [string, string, Place][] = [
    ['location', 'location<0, vec4, { interpolate: "bogus" }>', 'result'],
    ['location', 'location<0, vec4, { interpolate: "bogus" }>', 'parameter'],
    ['location', 'location<0, vec4, { interpolate: "bogus" }>', 'field'],
    ['location', 'location<0, vec4, { blend_src: 0 | 1 }>', 'result'],
    ['location', 'location<0, vec4, { blend_src: 0 | 1 }>', 'field'],
    ['position', 'builtin<"position", { invariant: boolean }>', 'result'],
    ['position', 'builtin<"position", { invariant: boolean }>', 'parameter'],
    ['position', 'builtin<"position", { invariant: boolean }>', 'field'],
    ['location', 'location<0, vec4, { color: 1 }>', 'result'],
    ['location', 'location<0, vec4, { color: 1 }>', 'parameter'],
    ['location', 'location<0, vec4, { color: 1 }>', 'field'],
    ['location', 'location<0, vec4, { interpolate: "flat" } | { blend_src: 0 }>', 'result'],
    ['location', 'location<0, vec4, { blend_src: 5 }>', 'result'],
    ['location', 'location<0, vec4, { blend_src: 5 }>', 'parameter'],
    ['location', 'location<0, vec4, { blend_src: 5 }>', 'field'],
    ['position', 'builtin<"position", vec4, { interpolate: "flat" }>', 'result'],
    ['position', 'builtin<"position", vec4, { interpolate: "flat" }>', 'field'],
    ['vertexIndex', 'builtin<"vertex_index", { invariant: true }>', 'parameter'],
    ['fragDepth', 'builtin<"frag_depth">', 'parameter'],
    ['location', 'builtin<"nope">', 'parameter'],
  ];

  it.each(REFUSED)('%s: %s at a %s', (kind, written, place) => {
    const source = SOURCES[kind]![place] === '' ? undefined : sourceOf(kind, place, written, 'A');
    if (source === undefined) return;
    const named = bothHalves(source);
    const inPlace = bothHalves(sourceOf(kind, place, written));
    expect(inPlace.compiler.length).toBeGreaterThan(0);
    expect(named.result.wgsl).toBeUndefined();
    sameReading(named, inPlace);
  });

  it('refuses a fragment parameter that no stage gives, with the in-place text', () => {
    const source = `${USE}type D = builtin<"frag_depth">
@fragment export function fs(d: D): vec4 { return vec4(0.) }`;
    const inPlace = `${USE}@fragment export function fs(d: builtin<"frag_depth">): vec4 { return vec4(0.) }`;
    const named = bothHalves(source);
    expect(named.compiler.length).toBeGreaterThan(0);
    sameReading(named, bothHalves(inPlace));
  });

  it('names the alias a vertex result is written as, and the location it stands for', () => {
    const source = `${USE}type L = location<3, vec4>
@vertex export function vs(): L { return vec4(0.) }`;
    const named = bothHalves(source);
    expect(named.compiler).toHaveLength(1);
    expect(named.compiler[0]).toContain('TS8020');
    expect(named.compiler[0]).toContain('The result is written L, which is location<3, …>.');
    expect(named.editor).toEqual(named.compiler);
  });
});

describe('a name is read as an alias only where the alias is in scope', () => {
  const entry = '@vertex export function vs(w: Wrap<vec4>): vec4 { return w.v }';

  it.each(['class Wrap<T> { v: T }', 'class Wrap<T> { v: T; n: f32 }'])(
    'does not read a generic parameter that shares an alias name: %s',
    (declaration) => {
      const shadowed = bothTake(`${USE}type T = location<3, vec4>\n${declaration}\n${entry}`);
      const plain = bothTake(`${USE}${declaration}\n${entry}`);
      expect(shadowed.result.wgsl).toContain('@location(0) v: vec4<f32>');
      sameReading(shadowed, plain);
    },
  );

  it('reads the alias where no generic parameter shadows it', () => {
    const halves = bothTake(
      `${USE}type T = location<3, vec4>\nclass Wrap { v: T }\n${entry.replace('Wrap<vec4>', 'Wrap')}`,
    );
    expect(halves.result.wgsl).toContain('@location(3) v: vec4<f32>');
  });
});

describe('a neighbour of the alias form is read as before', () => {
  const IO = `interface Io { p: builtin<"position">; c: location<2, vec4> }
@vertex export function vs(): Out { return { p: vec4(0., 0., 0., 1.), c: vec4(0.) } }
@fragment export function fs(i: Out): vec4 { return i.c }`;

  it('reads an alias of a struct whose fields carry attributes', () => {
    const named = bothTake(`${USE}type Out = Io\n${IO}`);
    const plain = bothTake(`${USE}${IO.replaceAll('Out', 'Io')}`);
    expect(named.result.wgsl).toContain('@location(2) c: vec4<f32>');
    sameReading(named, plain);
  });

  it('reads an interface that extends one with attribute fields', () => {
    const source = `${USE}interface Base { p: builtin<"position"> }
interface Out extends Base { c: location<2, vec4> }
@vertex export function vs(): Out { return { p: vec4(0., 0., 0., 1.), c: vec4(0.) } }
@fragment export function fs(i: Out): vec4 { return i.c }`;
    const halves = bothTake(source);
    expect(halves.result.wgsl).toContain('@location(2) c: vec4<f32>');
  });

  it('reads an alias as the options and as an option value', () => {
    const named = bothTake(`${USE}type Flat = { interpolate: "flat" }\ntype Yes = true
@fragment export function fs(a: location<1, vec4, Flat>, b: builtin<"position", { invariant: Yes }>): vec4 { return a + b }`);
    expect(named.result.wgsl).toContain('@location(1) @interpolate(flat) a: vec4<f32>');
    expect(named.result.wgsl).toContain('@invariant @builtin(position) b: vec4<f32>');
  });

  it('reads an alias of a plain type as that type, with no attribute', () => {
    const named = bothTake(`${USE}type V = vec4
@vertex export function vs(v: V): vec4 { return v }`);
    expect(named.result.wgsl).toContain('@location(0) v: vec4<f32>');
  });
});

describe('an alias form that no entry place stands for is refused as the written form is', () => {
  const NOT_ENTRY = (name: string): string =>
    `"@${name}" does not apply to a parameter of a function that is not an entry: it marks ` +
    `an entry's input or output. Remove it.`;
  const FS = '@fragment export function fs(): vec4 { return vec4(0.) }';
  const KERNEL =
    '"p" is at a location<…> on a compute entry, which has no user IO: a compute shader ' +
    'reads its work from resources and the builtin<…> invocation ids.';

  it.each([
    ['builtin<"position">', 'builtin'],
    ['location<3, vec4>', 'location'],
  ])('refuses %s as the parameter of a helper, as in place', (written, name) => {
    const helper = (type: string): string => `function h(p: ${type}): vec4 { return p }\n${FS}`;
    const named = bothRefuse(
      `${USE}type A = ${written}\n${helper('A')}`,
      'TS8028',
      NOT_ENTRY(name),
    );
    const inPlace = bothRefuse(`${USE}${helper(written)}`, 'TS8028', NOT_ENTRY(name));
    expect(named.result.wgsl).toBeUndefined();
    expect(inPlace.result.wgsl).toBeUndefined();
  });

  it('refuses a position alias as the parameter of a compute entry, as in place', () => {
    const text =
      'Builtin "position" is not a valid compute input; it is a vertex output or fragment input.';
    const entry = (type: string): string => `@compute([1]) export function k(p: ${type}): void { }`;
    bothRefuse(`${USE}type A = builtin<"position">\n${entry('A')}`, 'TS8025', text);
    bothRefuse(`${USE}${entry('builtin<"position">')}`, 'TS8025', text);
  });

  it('refuses a location alias as the parameter of a compute entry, as in place', () => {
    const entry = (type: string): string => `@compute([1]) export function k(p: ${type}): void { }`;
    bothRefuse(`${USE}type A = location<3, vec4>\n${entry('A')}`, 'TS8029', KERNEL);
    bothRefuse(`${USE}${entry('location<3, vec4>')}`, 'TS8029', KERNEL);
  });
});

describe('an alias that names itself, or an attribute chain that repeats, is one refusal', () => {
  const CYCLE = 'Type alias "A" is defined in terms of itself (A -> B -> A), so it names no type.';
  const entry = '@fragment export function fs(a: A): vec4 { return vec4(0.) }';

  it.each(['type A = B\ntype B = A', 'type A = location<0, B>\ntype B = location<1, A>'])(
    'reads %s at an entry input and refuses the cycle once',
    (aliases) => {
      const halves = bothHalves(`${USE}${aliases}\n${entry}`);
      expect(halves.compiler).toEqual([`typeshade TS8002: ${CYCLE}`]);
      expect(halves.editor).toContain(`typeshade TS8002: ${CYCLE}`);
      expect(halves.result.wgsl).toBeUndefined();
    },
  );
});
