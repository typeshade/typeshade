import { expect } from 'bun:test';
import { bothHalves, type BothHalves, type BothHalvesOptions } from './both-halves.js';

export const USE = '"use typeshade"\n';

export const fragmentResult = (aliases: string, options: string): string =>
  `${USE}${aliases}\n@fragment export function fs(): location<0, f32, { ${options} }> { return 1; }`;

export const structField = (aliases: string, options: string): string =>
  `${USE}${aliases}\nclass VOut { pos: builtin<"position">; v: location<0, f32, { ${options} }>; }\n` +
  '@vertex export function vs(): VOut { return new VOut(); }';

export const fragmentParameter = (aliases: string, options: string): string =>
  `${USE}${aliases}\n@fragment export function fs(a: location<0, f32, { ${options} }>): location<0, vec4> { return vec4(a); }`;

export const INTERPOLATE_PLACES = [
  ['a fragment result', fragmentResult],
  ['a struct field', structField],
  ['a fragment parameter', fragmentParameter],
] as const;

export const pair = (aliases: string, first: string, second: string): string =>
  `${USE}${aliases}\nclass P {\n  a: location<0, vec4, { ${first} }>;\n  b: location<0, vec4, { ${second} }>;\n}\n` +
  '@fragment export function fs(): P { return new P(); }';

export const oneField = (aliases: string, options: string): string =>
  `${USE}${aliases}\nclass P { a: location<0, vec4, { ${options} }>; }\n` +
  '@fragment export function fs(): P { return new P(); }';

export const BLEND_PLACES = [
  [
    'a pair',
    (aliases: string, value: string) => pair(aliases, `blend_src: ${value}`, 'blend_src: 1'),
  ],
  ['one field', (aliases: string, value: string) => oneField(aliases, `blend_src: ${value}`)],
] as const;

export const typeshadeLines = (lines: readonly string[]): string[] =>
  lines.filter((line) => line.startsWith('typeshade '));

export const typescriptCodes = (lines: readonly string[]): string[] =>
  lines.filter((line) => line.startsWith('typescript ')).map((line) => line.split(':')[0]!);

export function bothSay(
  halves: BothHalves,
  sentences: readonly [string, string][],
  typescript: readonly string[] = [],
): void {
  const want = sentences.map(([code, text]) => `typeshade ${code}: ${text}`);
  expect(typeshadeLines(halves.compiler)).toEqual(want);
  expect(typeshadeLines(halves.editor)).toEqual(want);
  expect(typescriptCodes(halves.compiler)).toEqual([]);
  expect<unknown>(typescriptCodes(halves.editor)).toEqual(typescript);
}

export const interpolateSentence =
  'interpolate takes a type, and optionally a sampling, as strings: { interpolate: "flat" } or ' +
  '{ interpolate: ["linear", "centroid"] }.';

export const TI3 = (written: string): string =>
  `interpolate is written "${written}", which is not supported yet. Write the type as a string, ` +
  '"flat", "linear" or "perspective", or an alias of one: { interpolate: "flat" }.';

export const TB1 = (written: string): string =>
  `blend_src is written "${written}", which is more than one value: it takes the literal 0 or 1. ` +
  'A type that allows either does not say which one the program means. Write { blend_src: 0 } ' +
  'or { blend_src: 1 }.';

export const TB2 = (written: string): string =>
  `blend_src is written "${written}", which the compiler does not read as 0 or 1. It reads the ` +
  'literal 0 or 1, or an alias of one: write { blend_src: 0 } or { blend_src: 1 }.';

export const TB3 = (written: string): string =>
  `blend_src is written "${written}", which is not supported yet. Write the literal 0 or 1, or an ` +
  'alias of one: { blend_src: 0 } or { blend_src: 1 }.';

export const bareResultSentence = (written: string): string =>
  `The result of "fs" writes { blend_src: ${written} }; a dual-source blend mixes two colours, so ` +
  'both sit at the same location<…>. Return a struct that declares { blend_src: 0 } and ' +
  '{ blend_src: 1 }.';

export function takeBlend(source: string, options: BothHalvesOptions = {}): string {
  const halves = bothHalves(source, options);
  expect(halves.compiler).toEqual([]);
  expect(halves.editor).toEqual([]);
  return halves.result.wgsl!;
}

export function sameModule(read: BothHalves, literal: BothHalves): void {
  expect(read.result.wgsl).toBe(literal.result.wgsl);
  expect(read.result.glsl).toEqual(literal.result.glsl);
}
