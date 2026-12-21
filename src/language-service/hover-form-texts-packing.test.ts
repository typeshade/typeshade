import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE = `"use typeshade";
export function f(c: vec4, w: u32, p: vec4i): vec4 {
  const word = pack4x8unorm(c);
  const lanes = unpack4xI8(pack4xI8Clamp(p));
  return unpack4x8unorm(word + w) + vec4(f32(lanes.x));
}
`;

const halves = bothTake(SOURCE);
const service = createTypeshadeLanguageService();
service.openDocument('a.shade.ts', SOURCE);

const tagLines = (hover: string | undefined): string[] =>
  (hover ?? '').split('\n\n').filter((section) => /^\*@(param|returns)\*/.test(section));

const helpAt = (needle: string) =>
  service.getSignatureHelp(
    'a.shade.ts',
    service.positionAt('a.shade.ts', SOURCE.indexOf(needle) + needle.length),
  );

describe('the hover and signature help of a call of a packing function', () => {
  it('shows the texts of the form of pack4x8unorm', () => {
    expect(tagLines(halves.hover('pack4x8unorm(c'))).toEqual([
      '*@param* `e` — The four `f32` values to pack, each in [0, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low byte.',
      '*@returns* — A `u32` that holds the four values as unsigned normalized bytes. Component 0 is in the low byte.',
    ]);
  });

  it('shows the texts of the form of unpack4xI8', () => {
    expect(tagLines(halves.hover('unpack4xI8(pack'))).toEqual([
      '*@param* `e` — The `u32` to unpack. Each of its four bytes is read as a signed integer.',
      '*@returns* — A `vec4i`. Each component is a byte of `e`, sign-extended. Component 0 comes from the low byte.',
    ]);
  });

  it('gives signature help the text of the parameter at the cursor', () => {
    const help = helpAt('pack4x8unorm(');
    const item = help?.signatures[help.activeSignature ?? 0];
    expect(item?.label).toBe('pack4x8unorm(e: vec4): u32');
    expect(item?.parameters.map((p) => p.documentation)).toEqual([
      'The four `f32` values to pack, each in [0, 1]. A value outside that range is clamped. Each value is rounded to the nearest step. Component 0 goes to the low byte.',
    ]);
  });
});
