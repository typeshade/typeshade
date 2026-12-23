import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE = `"use typeshade";
@compute([8]) export function cs(gid: builtin<"global_invocation_id">): void {
  const a = vec3(1.0, 2.0, 3.0);
  const b = vec4u(gid.xy, 1, 2);
  const c = vec2i(vec2(1.5, 2.5));
  const d = mat2x2(vec2(1.0, 0.0), vec2(0.0, 1.0));
  const e = u32(1.5);
}
`;

const halves = bothTake(SOURCE);
const service = createTypeshadeLanguageService();
service.openDocument('a.shade.ts', SOURCE);

const tagLines = (hover: string | undefined): string[] =>
  (hover ?? '').split('\n\n').filter((section) => /^\*@(param|returns|template)\*/.test(section));

const helpAt = (needle: string) =>
  service.getSignatureHelp(
    'a.shade.ts',
    service.positionAt('a.shade.ts', SOURCE.indexOf(needle) + needle.length),
  );

describe('the hover and signature help of a constructor call', () => {
  it('shows the lane texts of the form of vec4u that takes a vec2u', () => {
    expect(tagLines(halves.hover('vec4u(gid'))).toEqual([
      '*@param* `xy` — The `x` and `y` components of the result, taken from a `vec2u`. WGSL names it `v1`.',
      '*@param* `z` — The `z` component of the result, a `u32`. WGSL names it `e1`.',
      '*@param* `w` — The `w` component of the result, a `u32`. WGSL names it `e2`.',
      '*@returns* — A `vec4u` made of `xy`, `z` and `w`, in this order.',
    ]);
  });

  it('shows the conversion text of the form of vec2i that takes a vec2', () => {
    expect(tagLines(halves.hover('vec2i(vec2'))).toEqual([
      '*@param* `value` — The `vec2` to convert. Each component is truncated toward zero. WGSL names it `e`.',
      '*@returns* — A `vec2i` with each component of `value` converted to `i32`.',
    ]);
  });

  it.each([
    ['vec3f64', 'vec3i', 'Each component is converted to `f64`.'],
    ['vec3f64', 'vec3', 'Each component is widened to `f64`.'],
    ['vec3', 'vec3f64', 'Each component is narrowed to `f32`.'],
    ['vec3i', 'vec3f64', 'Each component is truncated toward zero.'],
  ])('shows how %s converts a %s', (to, from, sentence) => {
    const { hover } = bothTake(
      `"use typeshade";\nexport function k(v: ${from}): ${to} { return ${to}(v); }\n`,
    );
    expect(tagLines(hover(`${to}(v)`))[0]).toContain(`The \`${from}\` to convert. ${sentence}`);
  });

  it('shows the column texts of the form of mat2x2 that takes two columns', () => {
    expect(tagLines(halves.hover('mat2x2(vec2'))).toEqual([
      '*@param* `column0` — Column 0 of the result, a `vec2<T>` with one component for each row. WGSL names it `v1`.',
      '*@param* `column1` — Column 1 of the result, a `vec2<T>` with one component for each row. WGSL names it `v2`.',
      '*@returns* — A `mat2x2` whose columns are `column0` and `column1`, in this order.',
    ]);
  });

  it('shows the cast texts of u32', () => {
    expect(tagLines(halves.hover('u32(1'))).toEqual([
      '*@param* `value` — The number or `bool` to cast to `u32`. A `bool` gives 1 for `true` and 0 for `false`. A literal outside [0, 2^32-1] is a compile error. WGSL names it `e`.',
      '*@returns* — `value` as a `u32`. A float is truncated toward zero. An `i32` keeps its 32-bit pattern. A `bool` gives 1 or 0.',
    ]);
  });

  it('gives signature help the text of the parameter at the cursor', () => {
    const help = helpAt('vec4u(gid.xy, ');
    const item = help?.signatures[help.activeSignature ?? 0];
    expect(help?.activeParameter).toBe(1);
    expect(item?.parameters.map((p) => p.documentation)).toEqual([
      'The `x` and `y` components of the result, taken from a `vec2u`. WGSL names it `v1`.',
      'The `z` component of the result, a `u32`. WGSL names it `e1`.',
      'The `w` component of the result, a `u32`. WGSL names it `e2`.',
    ]);
  });
});
