import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../../testing/both-halves.js';

const USE = '"use typeshade"\n';

const second = (name: string, second: string, first: string): string =>
  `"@${second}" is a second stage attribute on "${name}", after "@${first}": an entry has ` +
  `exactly one stage, "@vertex", "@fragment" or "@compute([…])" (Rule 8.1).`;

describe('a second stage attribute is one diagnostic (Rule 12.4)', () => {
  it.each([
    [
      'a vec4 location',
      '@vertex @fragment export function fs(): location<0, vec4> { return vec4(1.); }',
    ],
    [
      'a vec2 location',
      '@vertex @fragment export function fs(): location<0, vec2> { return vec2(1.); }',
    ],
    [
      'a compute stage with a located parameter',
      '@compute([1]) @fragment export function fs(a: location<0, vec4>): location<0, vec4> { return a; }',
    ],
    [
      'a struct result without a position',
      'interface O { c: location<0, vec4> }\n@vertex @fragment export function fs(): O { return { c: vec4(1.) }; }',
    ],
    [
      'a frag_depth result',
      '@vertex @fragment export function fs(): builtin<"frag_depth"> { return 0.5; }',
    ],
  ])('refuses %s once', (_name, source) => {
    const first = source.includes('@compute') ? 'compute' : 'vertex';
    bothRefuse(USE + source, 'TS8028', second('fs', 'fragment', first));
  });

  it('refuses a second stage written before the first once', () => {
    bothRefuse(
      `${USE}@fragment @vertex export function fs(): location<0, vec4> { return vec4(1.); }`,
      'TS8028',
      second('fs', 'vertex', 'fragment'),
    );
  });

  it('takes one stage', () => {
    bothTake(`${USE}@fragment export function fs(): location<0, vec4> { return vec4(1.); }`);
  });
});

describe('a single stage keeps its own refusals', () => {
  it('keeps the TS8020 of a vertex location result', () => {
    bothRefuse(
      `${USE}@vertex export function vs(): location<0, vec4> { return vec4(1.); }`,
      'TS8020',
      '"vs" is a vertex entry, so it returns the position, and a value is the position or a ' +
        'location, never both. The result is written location<0, …>. Return a vec4 for the ' +
        'position, or a struct with a field typed builtin<"position"> and a field typed ' +
        'location<0, vec4>.',
    );
  });

  it('keeps the TS8029 of a located parameter on compute', () => {
    const halves = bothHalves(
      `${USE}@compute([1]) export function cs(a: location<0, vec4>): void { }`,
    );
    const line =
      'typeshade TS8029: "a" is at a location<…> on a compute entry, which has no user IO: a ' +
      'compute shader reads its work from resources and the builtin<…> invocation ids.';
    expect(halves.compiler).toEqual([line]);
    expect(halves.editor).toEqual([line]);
  });

  it('keeps the TS8020 of a vertex frag_depth result', () => {
    bothRefuse(
      `${USE}@vertex export function vs(): builtin<"frag_depth"> { return 0.5; }`,
      'TS8020',
      '"vs" is a vertex entry, so it returns the position: a vec4, which is the position on its own, or a struct with a field typed builtin<"position">. It returns f32.',
    );
  });
});
