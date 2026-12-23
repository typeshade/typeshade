import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const SOURCE = `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([8]) export function cs(gid: builtin<"global_invocation_id">): void {
  const v = vec3(1., 2., 3.);
  const c = clamp(v, vec3(0.), vec3(1.));
  const k = abs(f32(gid.x));
  const m = mix(v, c, 0.5);
  const s = select(k, 2., gid.x > 3);
  out[gid.x] = c.x + k + m.y + s;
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

describe('the hover and signature help of a call of a specification builtin', () => {
  it('shows the texts of the vector form of clamp', () => {
    expect(tagLines(halves.hover('clamp(v'))).toEqual([
      '*@param* `x` — The value to clamp. Its type is `vec2`, `vec3`, `vec4`, `vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u` or `vec4u`, or a vector of `f64`. WGSL names it `e`.',
      '*@param* `low` — The lower bound. It is not greater than `high`. Its type is that of `x`.',
      '*@param* `high` — The upper bound. It is not less than `low`. Its type is that of `x`.',
      '*@returns* — `x` limited to the range from `low` to `high`: `min(max(x, low), high)`. Its type is that of `x`. The call works on each component.',
    ]);
  });

  it('shows the texts of the scalar form of abs', () => {
    expect(tagLines(halves.hover('abs(f32'))).toEqual([
      '*@param* `x` — The value whose absolute value to take. Its type is `f32`, `i32`, `u32` or `f64`. WGSL names it `e`.',
      '*@returns* — The absolute value of `x`. For an unsigned `x` it is `x` itself. Its type is the scalar type of `x`.',
    ]);
  });

  it('shows the texts of the form of mix with a scalar blend factor', () => {
    expect(tagLines(halves.hover('mix(v'))).toEqual([
      '*@param* `a` — The `vec3` that the result equals where `t` is 0. WGSL names it `e1`.',
      '*@param* `b` — The `vec3` that the result equals where `t` is 1. WGSL names it `e2`.',
      '*@param* `t` — The blend factor, an `f32`. The one factor applies to every component. WGSL names it `e3`.',
      '*@returns* — A `vec3`: the linear blend of `a` and `b`, `a * (1 - t) + b * t`.',
    ]);
  });

  it('gives signature help the text of the parameter at the cursor', () => {
    const help = helpAt('clamp(v, vec3(0.), ');
    const item = help?.signatures[help.activeSignature ?? 0];
    expect(item?.label).toBe('clamp(x: vec3, low: vec3, high: vec3): vec3');
    expect(help?.activeParameter).toBe(2);
    expect(item?.parameters.map((p) => p.documentation)).toEqual([
      'The value to clamp. Its type is `vec2`, `vec3`, `vec4`, `vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u` or `vec4u`, or a vector of `f64`. WGSL names it `e`.',
      'The lower bound. It is not greater than `high`. Its type is that of `x`.',
      'The upper bound. It is not less than `low`. Its type is that of `x`.',
    ]);
  });
});
