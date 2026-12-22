import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import { emitGlslModule } from '../../backends/glsl.js';
import { emitModule } from '../../backends/wgsl.js';
import { compileModule } from '../../oracle.js';
import { licm } from './index.js';

const SOURCE = `"use typeshade";
class Cov { slots: array<f32, 16>; n: u32; }
function total(c: Cov, k: f32): f32 {
  let s = 0.;
  for (let i: u32 = 0; i < 16; i++) s += c.slots[i] * sin(k);
  return s;
}
@fragment export function fs(p: builtin<"position">): location<0, vec4> {
  const c = new Cov();
  c.slots[1] = p.x;
  return vec4(total(c, p.y), 0., 0., 1.);
}
`;

const module = (): ReturnType<typeof compile>['module'] => {
  const r = compile(SOURCE);
  expect(r.diagnostics).toEqual([]);
  return r.module;
};

describe('LICM does not copy a whole struct or array out of a loop (#2358, item 2)', () => {
  it('reads the array field of a struct parameter in place on GLSL ES 3.00', () => {
    const glsl = emitGlslModule(module(), 'fragment');
    expect(glsl).not.toMatch(/float\[16\] _licm\d+ = \w+\.slots;/);
    expect(glsl).toContain('s += (fs_c.slots[i] * _licm0);');
    expect(glsl).toContain('float _licm0 = sin(k);');
  });

  it('reads the array field in place on WGSL too', () => {
    const wgsl = emitModule(licm(module()));
    expect(wgsl).not.toMatch(/let _licm\d+ = c\.slots;/);
    expect(wgsl).toContain('let _licm0 = sin(k);');
  });

  it('computes the same sum before and after the pass', () => {
    const m = module();
    const c = { slots: Array.from({ length: 16 }, (_, i) => i + 1), n: 0 };
    const before = compileModule(m).fns.total!(c, 0.5) as number;
    expect(compileModule(licm(m)).fns.total!(c, 0.5)).toBe(before);
    expect(before).toBeCloseTo(136 * Math.sin(0.5), 4);
  });
});
