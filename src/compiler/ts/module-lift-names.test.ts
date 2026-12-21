// Verifies: Rule 11.27 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { settleConstExprs } from '../../core/passes/const-expr.js';

const entry = (before: string, module = ''): string => `"use typeshade";
const K: f32 = 1. / 0.;
${module}
@fragment export function fs(uv: location<0, vec2>): vec4 {
${before}
}
`;

const declared = (wgsl: string): string[] =>
  [...wgsl.matchAll(/\b(?:let|var) (\w+)\b|\((\w+): [\w<>]+[,)]|, (\w+): [\w<>]+[,)]/g)].map(
    (m) => m[1] ?? m[2] ?? m[3]!,
  );

function takeBoth(source: string): { wgsl: string; values: number[] } {
  const { result } = bothTake(source);
  const oracle = result.eval('fs', [[0.5, 0.5]]) as number[];
  const settled = compileModule(settleConstExprs(result.module), { gpuStubs: true });
  expect(settled.fns.fs!([0.5, 0.5])).toEqual(oracle);
  return { wgsl: result.wgsl!, values: oracle };
}

function declaresOnce(wgsl: string): void {
  const names = declared(wgsl.slice(wgsl.indexOf('fn fs')));
  expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
}

describe('the names of the lift equal no name of the program (P7, F11)', () => {
  it('avoids a local named _k_K', () => {
    const { wgsl, values } = takeBoth(
      entry('  let _k_K = uv.x + 2.;\n  _k_K = _k_K + uv.y;\n  return vec4(K, _k_K, 0., 1.);'),
    );
    declaresOnce(wgsl);
    expect(wgsl).toContain('let _k_K_ = ');
    expect(values).toEqual([Infinity, 3, 0, 1]);
  });

  it('avoids a parameter named _k_K of a helper that is not inlined', () => {
    const { wgsl, values } = takeBoth(
      entry(
        '  return vec4(g(uv.x), 0., 0., 1.);',
        `function g(_k_K: f32): f32 {
  let s = 0.;
  for (let i = 0; i < 2; i++) { s += K + _k_K; }
  return s;
}`,
      ),
    );
    expect(wgsl).toMatch(/fn g\(_k_K: f32\)[^]*let _k_K_ = /);
    expect(values).toEqual([Infinity, 0, 0, 1]);
  });

  it('avoids a module constant and a module function named _k_K', () => {
    const constant = takeBoth(entry('  return vec4(K, _k_K, 0., 1.);', 'const _k_K: f32 = 5.;'));
    expect(constant.wgsl).toContain('const _k_K: f32 = 5.0;');
    expect(constant.wgsl).toContain('let _k_K_ = ');
    expect(constant.values).toEqual([Infinity, 5, 0, 1]);
    const named = takeBoth(
      entry(
        '  return vec4(K, _k_K(uv.x), 0., 1.);',
        'function _k_K(x: f32): f32 { let s = 0.; for (let i = 0; i < 2; i++) { s += x; } return s; }',
      ),
    );
    expect(named.wgsl).toContain('fn _k_K(x: f32)');
    expect(named.wgsl).toContain('let _k_K_ = ');
    expect(named.values).toEqual([Infinity, 1, 0, 1]);
  });

  it('avoids a local named _c2, which the bind of the entry would take', () => {
    const { wgsl, values } = takeBoth(`"use typeshade";
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let _c2 = uv.x;
  return vec4(1. / 0., _c2, 0., 1.);
}
`);
    declaresOnce(wgsl);
    expect(wgsl).toMatch(/let _c3 = 1\.0;/);
    expect(values).toEqual([Infinity, 0.5, 0, 1]);
  });

  it('avoids a name of the lifted lets inside the lift itself', () => {
    const { wgsl, values } = takeBoth(`"use typeshade";
const K: f32 = 1. / 0.;
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let _c4 = uv.x;
  _c4 = _c4 + uv.y;
  return vec4(K, _c4, 0., 1.);
}
`);
    declaresOnce(wgsl);
    expect(wgsl).not.toMatch(/let _c4 = 1\.0/);
    expect(values).toEqual([Infinity, 1, 0, 1]);
  });
});
