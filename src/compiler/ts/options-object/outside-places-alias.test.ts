// Verifies: Rule 4.2, Rule 6.6, Rule 12.7
import { describe, expect, it } from 'vitest';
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
];

describe('an alias with options where no entry input or output stands is refused (Rule 4.2, Rule 6.6, issue 2090)', () => {
  it.each(PLACES)('refuses %s once, in both halves', (_name, body) => {
    const named = bothRefuse(
      `${USE}type A = ${POSITION}\n${body}`,
      'TS8028',
      text('{ invariant: true }', 'A'),
    );
    expect(named.result.wgsl).toBeUndefined();
    const inPlace = bothHalves(`${USE}${body.replaceAll('A', POSITION)}`);
    expect(inPlace.compiler).toHaveLength(1);
    expect(inPlace.compiler[0]).toContain('TS8028');
  });

  it('refuses a location alias with options, and names the option it carries', () => {
    bothRefuse(
      `${USE}type L = ${FLAT}\nfunction h(): vec4 { let v: L = vec4(0.); return v }\n${FS}`,
      'TS8028',
      text('{ interpolate: "flat" }', 'L'),
    );
  });

  it('names the options of the first alias in a chain that has options', () => {
    bothRefuse(
      `${USE}type A = ${POSITION}\ntype B = A\nfunction h(): B ${BODY}\n${FS}`,
      'TS8028',
      text('{ invariant: true }', 'B'),
    );
  });

  it('refuses where an entry result holds the alias in a union, as in place', () => {
    const source = `@vertex export function vs(): $T | vec4 ${BODY}`;
    const named = bothHalves(`${USE}type A = ${POSITION}\n${source.replace('$T', 'A')}`);
    const inPlace = bothHalves(`${USE}${source.replace('$T', POSITION)}`);
    expect(named.compiler).toHaveLength(1);
    expect(inPlace.compiler).toHaveLength(1);
    expect(named.editor).toEqual(named.compiler);
  });

  it('keeps the one refusal of an alias in an intersection and in an array', () => {
    const intersection = bothHalves(
      `${USE}type A = ${POSITION}\n@vertex export function vs(): A & vec4 ${BODY}`,
    );
    expect(intersection.compiler).toHaveLength(1);
    expect(intersection.compiler[0]).toContain('TS8002');
    expect(intersection.editor).toEqual(intersection.compiler);
    const array = bothHalves(
      `${USE}type A = ${POSITION}\n@vertex export function vs(): A[] { return [vec4(0.)] }`,
    );
    expect(array.compiler).toHaveLength(1);
    expect(array.compiler[0]).toContain('TS8020');
    expect(array.editor).toEqual(array.compiler);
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
