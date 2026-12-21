// Verifies: Rule 4.2, Rule 6.6, Rule 12.7
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const USE = '"use typeshade"\n';
const POSITION = 'builtin<"position", { invariant: true }>';
const FLAT = 'location<3, vec4, { interpolate: "flat" }>';
const BODY = '{ return vec4(0., 0., 0., 1.) }';
const FS = '@fragment export function fs(): vec4 { return vec4(0.) }\n';

const text = (options: string, alias: string): string =>
  `"${options}", the options of ${alias}, are written where no entry input or output stands, ` +
  `and options mark an entry's input or output. Write ${alias} on an entry's parameter, ` +
  'result or struct field, or use a type with no options.';

const inPlaceText = (options: string): string =>
  `"${options}" is written where no entry input or output stands, and options mark an entry's ` +
  "input or output. Write them on an entry's parameter, result or struct field, or remove them.";

const PLACES: readonly (readonly [string, string])[] = [
  ['a helper result', `function h(): A ${BODY}\n${FS}`],
  ['a module constant', `const x: A = vec4(0.)\n${FS}`],
  ['a local', `function h(): vec4 { let v: A = vec4(0.); return v }\n${FS}`],
  ['a union at an entry result', `@vertex export function vs(): A | vec4 ${BODY}`],
  [
    'a type argument at an entry parameter',
    `class W<T> { v: T }\n@vertex export function vs(w: W<A>): vec4 ${BODY}`,
  ],
  ['an arrow function result', `const f = (): A => vec4(0.)\n${FS}`],
  ['a type assertion', `function h(): vec4 { return (vec4(0.) as A) }\n${FS}`],
  ['an accessor', `class C { get x(): A ${BODY} }\n${FS}`],
  ['a type parameter constraint', `function h<T extends A>(x: T): T { return x }\n${FS}`],
];

describe('an alias with options where no entry input or output stands is refused (Rule 4.2, Rule 6.6, issue 2090)', () => {
  it.each(PLACES)('refuses %s once, as the written form is, in both halves', (_name, body) => {
    const named = bothRefuse(
      `${USE}type A = ${POSITION}\n${body}`,
      'TS8028',
      text('{ invariant: true }', 'A'),
    );
    expect(named.result.wgsl).toBeUndefined();
    bothRefuse(
      `${USE}${body.replaceAll('A', POSITION)}`,
      'TS8028',
      inPlaceText('{ invariant: true }'),
    );
  });

  it('refuses a location alias with options, and names the option it carries', () => {
    bothRefuse(
      `${USE}type L = ${FLAT}\nfunction h(): vec4 { let v: L = vec4(0.); return v }\n${FS}`,
      'TS8028',
      text('{ interpolate: "flat" }', 'L'),
    );
  });

  it('names the alias that is written, through a chain of aliases', () => {
    bothRefuse(
      `${USE}type A = ${POSITION}\ntype B = A\nfunction h(): B ${BODY}\n${FS}`,
      'TS8028',
      text('{ invariant: true }', 'B'),
    );
  });

  it('refuses an alias with the options of the migration form once, with no warning beside it', () => {
    const options = '{ invariant: true }';
    bothRefuse(
      `${USE}type A = builtin<"position", vec4, ${options}>\nfunction h(): A ${BODY}\n${FS}`,
      'TS8028',
      text(options, 'A'),
    );
    bothRefuse(
      `${USE}function h(): builtin<"position", vec4, ${options}> ${BODY}\n${FS}`,
      'TS8028',
      inPlaceText(options),
    );
  });

  it('refuses a field that may be absent with the two sentences of the written form', () => {
    const source = (type: string): string =>
      `interface Io { p: ${type} | undefined }\n@vertex export function vs(): Io { return { p: vec4(0.) } }`;
    const named = bothHalves(`${USE}type A = ${POSITION}\n${source('A')}`);
    const inPlace = bothHalves(`${USE}${source(POSITION)}`);
    expect(named.compiler).toHaveLength(2);
    expect(named.compiler[0]).toBe(`typeshade TS8028: ${text('{ invariant: true }', 'A')}`);
    expect(inPlace.compiler[0]).toBe(`typeshade TS8028: ${inPlaceText('{ invariant: true }')}`);
    expect(named.compiler[1]).toBe(inPlace.compiler[1]);
    expect(named.editor).toEqual(named.compiler);
    expect(inPlace.editor).toEqual(inPlace.compiler);
  });

  it('keeps the one refusal of an alias in an intersection and in an array', () => {
    const layout = (name: string): string =>
      `An intersection is one value in every one of its types at once, and ${name} and vec4 have ` +
      'different layouts, so no GPU value is both. Only a brand is erased: a property under a ' +
      '"unique symbol" key, or one typed as a string literal.';
    const intersection = (type: string): string =>
      `@vertex export function vs(): ${type} & vec4 ${BODY}`;
    bothRefuse(`${USE}type A = ${POSITION}\n${intersection('A')}`, 'TS8002', layout('A'));
    bothRefuse(`${USE}${intersection(POSITION)}`, 'TS8002', layout(POSITION));
    const unsized =
      'This function returns array<vec4>, an array with no size. A result that holds an array ' +
      'with no size is not supported yet. Read the binding by its name where the value is needed.';
    const array = (type: string): string =>
      `@vertex export function vs(): ${type}[] { return [vec4(0.)] }`;
    bothRefuse(`${USE}type A = ${POSITION}\n${array('A')}`, 'TS8020', unsized);
    bothRefuse(`${USE}${array(POSITION)}`, 'TS8020', unsized);
  });
});

describe('an alias whose use is refused for another reason gets that one diagnostic (Rule 12.4)', () => {
  const only = (source: string, code: string, start: string): void => {
    const halves = bothHalves(source);
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]!.startsWith(`typeshade ${code}: ${start}`)).toBe(true);
    expect(halves.editor).toContain(halves.compiler[0]);
    expect(halves.editor.some((line) => line.includes('TS8028'))).toBe(false);
  };

  it('keeps TS8024 for an alias of an unknown builtin', () => {
    only(
      `${USE}type A = builtin<"color", { invariant: true }>\nfunction h(): A ${BODY}\n${FS}`,
      'TS8024',
      'Unknown builtin "color".',
    );
  });

  it('keeps TS8010 for a generic interface that holds the alias', () => {
    only(
      `${USE}type P = ${POSITION}\ntype A = P\ninterface W<T> { p: T }\n@vertex export function vs(): W<A> { return { p: vec4(0.) } }`,
      'TS8010',
      '"W" is a generic interface;',
    );
  });

  it('keeps TS8002 for a generic class that has another error', () => {
    only(
      `${USE}type P = ${POSITION}\ntype A = P\nclass W<T> { v: T; w: bogus }\nfunction h(w: W<A>): vec4 { return vec4(0.) }\n${FS}`,
      'TS8002',
      'Unknown type "bogus".',
    );
  });
});

describe('an alias that stands at an entry input or output stays read', () => {
  it.each([
    ['an entry result', `type A = ${POSITION}\n@vertex export function vs(): A ${BODY}`],
    [
      'an entry parameter',
      `type A = ${FLAT}\n@fragment export function fs(l: A): vec4 { return l }`,
    ],
    [
      'a struct field',
      `type A = ${POSITION}\ninterface Io { p: A }\n@vertex export function vs(): Io { return { p: vec4(0., 0., 0., 1.) } }\n@fragment export function fs(i: Io): vec4 { return i.p }`,
    ],
    [
      'a chain of aliases',
      `type A = ${FLAT}\ntype B = A\n@fragment export function fs(l: B): vec4 { return l }`,
    ],
  ])('reads %s', (_name, source) => {
    bothTake(USE + source);
  });

  it('does not read a name that a generic parameter shadows', () => {
    bothTake(
      `${USE}type T = ${POSITION}\nclass Wrap<T> { v: T }\n@vertex export function vs(w: Wrap<vec4>): vec4 { return w.v }`,
    );
  });
});

describe('an alias with no options as a helper result or a local is taken as in place (Rule 4.2)', () => {
  it.each([
    'function h(): $T { return vec4(0.) }',
    'function h(): vec4 { let v: $T = vec4(0.); return v }',
    'const x: $T = vec4(0.)',
  ])('takes %s as the written form is taken', (shape) => {
    const named = bothTake(`${USE}type L = location<3, vec4>\n${shape.replace('$T', 'L')}\n${FS}`);
    const inPlace = bothTake(`${USE}${shape.replace('$T', 'location<3, vec4>')}\n${FS}`);
    expect(named.result.wgsl).toBe(inPlace.result.wgsl);
  });
});
