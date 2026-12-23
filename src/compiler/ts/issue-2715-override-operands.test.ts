// Verifies: Rule 7.4 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../core/oracle.js';
import { bothTake } from '../../testing/both-halves.js';

const program = (body: string, result: string): string => `"use typeshade";
declare const O: override<i32>;
declare const U: override<u32>;
declare const F: override<f32>;
export function t(ii: i32, f: f32): ${result} { ${body} }
`;

const wgslBody = (body: string, result = 'i32'): string => {
  const wgsl = bothTake(program(body, result)).result.wgsl!;
  return wgsl.slice(wgsl.indexOf('{\n', wgsl.indexOf('fn t(')) + 2, wgsl.lastIndexOf('\n}'));
};

const valueWith = (body: string, result: string, value: number): unknown => {
  const { module } = bothTake(program(body, result)).result;
  const overrides = module.overrides!.map((o) => ({ ...o, default: value }));
  return compileModule({ ...module, overrides }, { precision: 'f32' }).fns.t!(7, 1);
};

describe('an operation that WebGPU checks when it creates the pipeline reads its override from a let (#2715)', () => {
  it.each([
    ['return ii / O;', '  let _c1 = O;\n  return (ii / _c1);', 0, 7],
    ['return ii % O;', '  let _c1 = O;\n  return (ii % _c1);', 0, 0],
    ['return ii / (O - 3);', '  let _c1 = (O - 3);\n  return (ii / _c1);', 3, 7],
    ['return ii << O;', '  let _c1 = u32(O);\n  return (ii << _c1);', 33, 14],
    ['return ii >> U;', '  let _c1 = U;\n  return (ii >> _c1);', 40, 0],
    ['return O / -1;', '  let _c1 = O;\n  return (_c1 / -1);', -2147483648, -2147483648],
    ['return O << 31;', '  let _c1 = O;\n  return (_c1 << 31u);', 3, -2147483648],
    ['return clamp(ii, O, 1);', '  let _c1 = O;\n  return clamp(ii, _c1, 1);', 3, 1],
  ])('%s', (body, wgsl, value, result) => {
    expect(wgslBody(body)).toBe(wgsl);
    expect(valueWith(body, 'i32', value)).toBe(result);
  });

  it.each([
    ['return 1. / F;', '  let _c1 = F;\n  return (1.0 / _c1);', 0, Infinity],
    ['return min(F * 1e38, 7.);', '  let _c1 = F;\n  return min((_c1 * 1e+38), 7.0);', 100, 7],
    ['return mod(2., F);', '  let _c1 = F;\n  return (2.0 - _c1 * floor(2.0 / _c1));', 2, 0],
    [
      'return quantizeToF16(vec2(F)).x;',
      '  let _c1 = vec2<f32>(F);\n  return quantizeToF16(_c1).x;',
      2,
      2,
    ],
    ['return min(sqrt(F), 7.);', '  let _c1 = F;\n  return min(sqrt(_c1), 7.0);', 100, 7],
    [
      'return smoothstep(F, 1., f);',
      '  let _c1 = F;\n  return _smoothstep_f32(_c1, 1.0, f);',
      0,
      1,
    ],
    ['return vec2(1., 2.)[O];', '  let _c1 = O;\n  return vec2<f32>(1.0, 2.0)[_c1];', 1, 2],
  ])('%s', (body, wgsl, value, result) => {
    expect(wgslBody(body, 'f32')).toBe(wgsl);
    expect(valueWith(body, 'f32', value)).toBe(result);
  });

  it('binds one override once, also in a compound assignment and a loop condition', () => {
    const wgsl = wgslBody(
      'let x = ii; x /= O; x %= O; for (let i = 0; i < ii / O; i++) { x += 1; } return x;',
    );
    expect(wgsl.match(/= O;/g)).toHaveLength(1);
    expect(wgsl).not.toMatch(/[/%]=? O\b/);
  });

  it('binds the distance of a subgroup shuffle', () => {
    const { wgsl } = bothTake(`"use typeshade";
declare const U: override<u32>;
declare const out: storage<array<u32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = subgroupShuffleUp(gid.x, U);
}
`).result;
    expect(wgsl).toContain('= U;');
    expect(wgsl).toMatch(/subgroupShuffleUp\(gid\.x, _c\d+\)/);
  });

  it('leaves an operand that reads the invocation', () => {
    const { wgsl } = bothTake(`"use typeshade";
declare const F: override<f32>;
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(2. / (F + dpdx(F)), uv, 1.); }
`).result;
    expect(wgsl).toContain('(2.0 / (F + dpdx(F)))');
  });

  it('leaves an operation that WebGPU does not check', () => {
    expect(wgslBody('return abs(O) + min(O, 2) + O * 2 + O / 2 + O % 3 + ii;')).not.toContain(
      'let _c',
    );
    expect(wgslBody('return f / F + F * f + mix(f, 2., F);', 'f32')).not.toContain('let _c');
    expect(wgslBody('return O == 1 ? ii : 0;')).not.toContain('let _c');
  });
});
