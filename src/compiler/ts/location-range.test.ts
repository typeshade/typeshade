import { describe, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const USE = '"use typeshade"\n';
const BOUND = '@location takes one integer literal from 0 to 2147483647: @location(0).';
const NON_NEGATIVE = '@location takes one non-negative integer literal: @location(0).';

const vertexInput = (number: string): string =>
  `${USE}@vertex export function vs(a: location<${number}, vec2>): vec4 { return vec4(a, 0., 1.) }`;

const interStage = (number: string): string =>
  `${USE}class V { pos!: builtin<"position">; uv!: location<${number}, vec2> }
@vertex export function vs(): V { return { pos: vec4(0.), uv: vec2(0.) } }
@fragment export function fs(i: V): vec4 { return vec4(i.uv, 0., 1.) }`;

const fragmentOutput = (number: string): string =>
  `${USE}class O { c!: location<${number}, vec4> }
@fragment export function fs(): O { return { c: vec4(0.) } }`;

describe('a location number is an i32 that Tint can read', () => {
  it.each([['0'], ['15'], ['65536'], ['2147483647']])(
    'takes location<%s> as a vertex input',
    (n) => {
      bothTake(vertexInput(n));
    },
  );

  it.each([['0'], ['65536'], ['2147483647']])('takes location<%s> as a fragment output', (n) => {
    bothTake(fragmentOutput(n));
  });

  it.each([['2147483648'], ['4294967295'], ['4294967296'], ['1e40']])(
    'refuses location<%s> as a vertex input',
    (n) => {
      bothRefuse(vertexInput(n), 'TS8028', BOUND);
    },
  );

  it.each([['2147483648'], ['4294967296'], ['1e40']])(
    'refuses location<%s> as a fragment output',
    (n) => {
      bothRefuse(fragmentOutput(n), 'TS8028', BOUND);
    },
  );

  it.each([['2147483648'], ['4294967296'], ['1e40']])(
    'refuses location<%s> as an inter-stage field',
    (n) => {
      bothRefuse(interStage(n), 'TS8028', BOUND);
    },
  );

  it('keeps the sentence of the neighbours for -1 and 0.5', () => {
    bothRefuse(vertexInput('-1'), 'TS8028', NON_NEGATIVE);
    bothRefuse(vertexInput('0.5'), 'TS8028', NON_NEGATIVE);
  });

  it('refuses the decorated form above the bound with the same sentence', () => {
    bothRefuse(
      `${USE}@vertex export function vs(@location(4294967296) a: vec2): vec4 { return vec4(a, 0., 1.) }`,
      'TS8028',
      BOUND,
    );
  });
});
