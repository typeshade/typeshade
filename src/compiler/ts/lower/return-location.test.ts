import { describe, expect, it } from 'vitest';
import { reflect } from '../../../core/reflect.js';
import { bothHalves, bothRefuse, bothTake, type BothHalves } from '../../../testing/both-halves.js';

const USE = '"use typeshade"\n';
const BOUND = '@location takes one integer literal from 0 to 2147483647: @location(0).';
const NON_NEGATIVE = '@location takes one non-negative integer literal: @location(0).';

const bare = (result: string): string =>
  `${USE}@fragment export function fs(): ${result} { return vec4(0.) }`;

const structForm = (number: string): string =>
  `${USE}class O { c!: location<${number}, vec4> }
@fragment export function fs(): O { return { c: vec4(0.) } }`;

const reflectedLocation = (halves: BothHalves): number | undefined =>
  reflect(halves.result.module!).entries.find((e) => e.name === 'fs')!.io.outputs[0]!.location;

describe('a bare fragment result takes the location it states', () => {
  it.each([['0'], ['1'], ['3'], ['2147483647']])('takes location<%s, vec4>', (n) => {
    const halves = bothTake(bare(`location<${n}, vec4>`));
    expect(halves.result.wgsl).toContain(`fn fs() -> @location(${n}) vec4<f32>`);
    expect(halves.result.glsl?.fragment).toContain(`layout(location = ${n}) out vec4`);
    expect(reflectedLocation(halves)).toBe(Number(n));
    expect(halves.hover('fs')).toContain(`returns a render target at @location(${n})`);
  });

  it.each([['vec4'], ['location<0, vec4>']])('keeps @location(0) for %s', (written) => {
    const halves = bothTake(bare(written));
    expect(halves.result.wgsl).toContain('fn fs() -> @location(0) vec4<f32>');
    expect(reflectedLocation(halves)).toBe(0);
  });

  it('keeps @location(0) for an inferred result', () => {
    const halves = bothTake(`${USE}@fragment export function fs() { return vec4(0.) }`);
    expect(halves.result.wgsl).toContain('fn fs() -> @location(0) vec4<f32>');
  });

  it('takes a scalar result at the written location', () => {
    const halves = bothTake(`${USE}@fragment export function fs(): location<2, f32> { return 0. }`);
    expect(halves.result.wgsl).toContain('fn fs() -> @location(2) f32');
  });

  it('gives the bare form and the struct form the same location', () => {
    const bareForm = bothTake(bare('location<3, vec4>'));
    const field = bothTake(structForm('3'));
    expect(reflectedLocation(bareForm)).toBe(3);
    expect(reflectedLocation(field)).toBe(3);
    expect(field.result.wgsl).toContain('@location(3) c: vec4<f32>');
    expect(field.result.glsl?.fragment).toContain('layout(location = 3) out vec4');
  });

  it.each([['-1'], ['0.5']])('refuses location<%s, vec4>', (n) => {
    bothRefuse(bare(`location<${n}, vec4>`), 'TS8028', NON_NEGATIVE);
  });

  it.each([['2147483648'], ['4294967296'], ['1e40']])('refuses location<%s, vec4>', (n) => {
    bothRefuse(bare(`location<${n}, vec4>`), 'TS8028', BOUND);
  });

  it.each([['0'], ['1']])('refuses { blend_src: %s } on a bare result', (n) => {
    bothRefuse(
      bare(`location<0, vec4, { blend_src: ${n} }>`),
      'TS8028',
      `The result of "fs" writes { blend_src: ${n} }; a dual-source blend mixes two colours, ` +
        `so both sit at the same location<…>. Return a struct that declares { blend_src: 0 } ` +
        `and { blend_src: 1 }.`,
    );
  });

  it('takes the struct pair that declares both blend sources', () => {
    const halves = bothHalves(`${USE}interface DualOut {
  color: location<0, vec4, { blend_src: 0 }>;
  mask: location<0, vec4, { blend_src: 1 }>;
}
@fragment export function fs(): DualOut {
  return { color: vec4(1.), mask: vec4(0.) };
}`);
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
    expect(halves.result.wgsl).toContain('enable dual_source_blending;');
    expect(halves.result.wgsl).toContain('@location(0) @blend_src(0) color: vec4<f32>');
    expect(halves.result.wgsl).toContain('@location(0) @blend_src(1) mask: vec4<f32>');
  });
});
