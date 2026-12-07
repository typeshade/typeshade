// Verifies: Rule 6.6
import { describe, expect, it } from 'vitest';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const USE = '"use typeshade";\n';
const POSITION = 'builtin<"position", { invariant: true }>';
const ENTRY = '@vertex export function vs(): vec4 { return h(); }';

const text = (written: string): string =>
  `"${written}" is written where no entry input or output stands, and options mark an entry's ` +
  "input or output. Write them on an entry's parameter, result or struct field, or remove them.";

describe('an option object outside an entry input or output is refused (Rule 6.6, OD-13, issue 2023)', () => {
  const cases: readonly (readonly [string, string, string])[] = [
    [
      'a helper result',
      `function h(): builtin<"position", { invariant: boolean }> { return vec4(0.); }\n${ENTRY}`,
      '{ invariant: boolean }',
    ],
    [
      'a helper result that states true',
      `function h(): ${POSITION} { return vec4(0.); }\n${ENTRY}`,
      '{ invariant: true }',
    ],
    [
      'a helper result of a location',
      `function h(): location<0, vec4, { interpolate: "flat" }> { return vec4(0.); }\n${ENTRY}`,
      '{ interpolate: "flat" }',
    ],
    [
      'a helper result of a blend_src',
      `function h(): location<0, vec4, { blend_src: 1 }> { return vec4(0.); }\n${ENTRY}`,
      '{ blend_src: 1 }',
    ],
    [
      'a local const',
      `@vertex export function vs(): vec4 {\n  const x: ${POSITION} = vec4(0.);\n  return x;\n}`,
      '{ invariant: true }',
    ],
    [
      'a module const',
      `const m: location<0, vec4, { interpolate: "flat" }> = vec4(0.);\n@vertex export function vs(): vec4 { return m; }`,
      '{ interpolate: "flat" }',
    ],
    [
      'an object literal accessor',
      `const o = { get p(): ${POSITION} { return vec4(0.); } };\n@vertex export function vs(): vec4 { return o.p; }`,
      '{ invariant: true }',
    ],
    [
      'a class accessor',
      `class K { get p(): ${POSITION} { return vec4(0.); } }\n@vertex export function vs(): vec4 { return new K().p; }`,
      '{ invariant: true }',
    ],
    [
      'a method result',
      `class K { m(): ${POSITION} { return vec4(0.); } }\n@vertex export function vs(): vec4 { return new K().m(); }`,
      '{ invariant: true }',
    ],
    [
      'an arrow function result',
      `const h = (): ${POSITION} => vec4(0.);\n${ENTRY}`,
      '{ invariant: true }',
    ],
    [
      'a type assertion',
      `@vertex export function vs(): vec4 { return vec4(0.) as ${POSITION}; }`,
      '{ invariant: true }',
    ],
    [
      'a parameter of a function type',
      `type F = (a: ${POSITION}) => vec4;\n@vertex export function vs(): vec4 { return vec4(0.); }`,
      '{ invariant: true }',
    ],
    [
      'a type parameter constraint',
      `function h<T extends ${POSITION}>(x: T): vec4 { return vec4(0.); }\n@vertex export function vs(): vec4 { return vec4(0.); }`,
      '{ invariant: true }',
    ],
    [
      'an unknown option key',
      `function h(): location<0, vec4, { color: 1 }> { return vec4(0.); }\n${ENTRY}`,
      '{ color: 1 }',
    ],
  ];

  it.each(cases)('%s', (_name, source, written) => {
    const halves = bothRefuse(USE + source, 'TS8028', text(written));
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('a named options type is refused by its name', () => {
    const source =
      'type O = { invariant: true };\n' +
      `function h(): builtin<"position", O> { return vec4(0.); }\n${ENTRY}`;
    bothRefuse(USE + source, 'TS8028', text('O'));
  });

  it('two such forms are two refusals, one on each', () => {
    const source =
      `function h(): ${POSITION} { return vec4(0.); }\n` +
      `function g(): location<0, vec4, { interpolate: "flat" }> { return vec4(0.); }\n${ENTRY}`;
    bothRefuse(USE + source, 'TS8028', [
      text('{ invariant: true }'),
      text('{ interpolate: "flat" }'),
    ]);
  });
});

describe('the places that take options stay as they were (Rule 6.6)', () => {
  const neighbours: readonly (readonly [string, string, string])[] = [
    [
      'an entry result',
      `@vertex export function vs(): ${POSITION} { return vec4(0.); }`,
      '@invariant',
    ],
    [
      'an entry result in a namespace',
      `namespace N { @vertex export function vs(): ${POSITION} { return vec4(0.); } }`,
      '@invariant',
    ],
    [
      'a struct field and a parameter',
      `interface O { p: ${POSITION}; u: location<0, vec2, { interpolate: "flat" }> }\n` +
        '@vertex export function vs(a: location<0, vec2, { interpolate: "flat" }>): O {\n' +
        '  return { p: vec4(0.), u: a };\n}',
      '@interpolate(flat)',
    ],
    [
      'a helper with no options',
      `function h(): builtin<"position"> { return vec4(0.); }\n${ENTRY}`,
      '@builtin(position)',
    ],
    [
      'a local const with no options',
      '@vertex export function vs(): vec4 { const x: vec4 = vec4(0.); return x; }',
      '@builtin(position)',
    ],
    [
      'an alias of an attribute type that is declared and not used',
      `type P = ${POSITION};\n@vertex export function vs(): vec4 { return vec4(0.); }`,
      '@builtin(position)',
    ],
    [
      'an options type that is declared and not used',
      `type O = { invariant: true };\n@vertex export function vs(): vec4 { return vec4(0.); }`,
      '@builtin(position)',
    ],
  ];

  it.each(neighbours)('%s', (_name, source, emitted) => {
    expect(bothTake(USE + source).result.wgsl).toContain(emitted);
  });

  it('a parameter of a helper keeps the sentences it had, and gets no third one', () => {
    const source =
      `function h(a: ${POSITION}): vec4 { return a; }\n` +
      '@vertex export function vs(): vec4 { return h(vec4(0.)); }';
    const halves = bothHalves(USE + source);
    expect(halves.compiler).toHaveLength(2);
    expect(halves.compiler.join('\n')).not.toContain('is written where');
    expect(halves.editor).toEqual(halves.compiler);
  });
});

describe('a parenthesised or nested attribute type at a place gets no new sentence (Rule 6.6)', () => {
  const said = (source: string): readonly string[] => {
    const halves = bothHalves(USE + source);
    return [...halves.compiler, ...halves.editor].filter((d) => d.includes('is written where'));
  };

  it.each([
    ['a result', `@vertex export function vs(): (${POSITION}) { return vec4(0.); }`],
    [
      'a parameter',
      `@vertex export function vs(a: (location<0, vec4, { interpolate: "flat" }>)): vec4 { return a; }`,
    ],
    [
      'an alias target',
      `type P = (${POSITION});\n@vertex export function vs(): vec4 { return vec4(0.); }`,
    ],
    [
      'a struct field',
      `interface O { p: (${POSITION}) }\n@vertex export function vs(): O { return { p: vec4(0.) }; }`,
    ],
    [
      'a nested attribute type as a result',
      '@fragment export function fs(): location<0, location<0, vec4, { interpolate: "flat" }>> { return vec4(1.); }',
    ],
    [
      'a nested attribute type as a struct field',
      'interface O { u: location<0, location<0, vec4, { interpolate: "flat" }>> }\n' +
        '@fragment export function fs(): O { return { u: vec4(1.) }; }',
    ],
  ])('%s', (_name, source) => {
    expect(said(source)).toEqual([]);
  });

  it('a type assertion to a parenthesised attribute type is still refused', () => {
    bothRefuse(
      USE + `@vertex export function vs(): vec4 { return vec4(0.) as (${POSITION}); }`,
      'TS8028',
      text('{ invariant: true }'),
    );
  });
});
