// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const D = `"use typeshade";
declare function e(x: f32): void;
declare function h(x: f32): f32;
declare const g: extern<f32>;
`;

const fs = (body: string, functions = ''): string =>
  `${D}${functions}@fragment
export function fs(p: builtin<"position">): location<0, vec4> {
  const x = p.x;
  let r = 0.;
  ${body}
  return vec4(r);
}
`;

const mainOf = (source: string): string => {
  const text = bothTake(source).result.glsl!.fragment;
  return text.slice(text.indexOf('void main() {')).replace(/\n\s+/g, '\n');
};

const refusal = (callee: string): string =>
  `${callee}() is reached under "p" (@builtin(position)), which WGSL's derivative_uniformity ` +
  `rule refuses: it differences neighbouring invocations, and one that did not run has no ` +
  `value to difference against. The compiler could not compute it before the branch: its ` +
  `operand reads "g", which a function the host supplies can write, and such a call runs in ` +
  `between. ` +
  `Compute the value it differences before the branch, call ${callee}() there, and use the ` +
  `result inside.`;

describe('a derivative of a host global under a branch (D5)', () => {
  it('moves the read when the host call is before the branch', () => {
    expect(mainOf(fs('e(x);\n  if (x > 3.) { r = dpdx(x * g); }'))).toContain(
      'e(x);\nfloat hoist_d_h0 = dFdx((x * g));\nif ((x > 3.0)) {',
    );
  });

  it('moves the read when the host call is after it in the branch', () => {
    expect(mainOf(fs('if (x > 3.) { r = dpdx(x * g); e(x); }'))).toContain(
      'float hoist_d_h0 = dFdx((x * g));\nif ((x > 3.0)) {\nr = hoist_d_h0;\ne(x);',
    );
  });

  it('keeps a read saved before the host call', () => {
    expect(mainOf(fs('if (x > 3.) { const a = g; e(x); r = dpdx(x * a); }'))).toContain(
      'float a_h0 = g;\nfloat hoist_d_h1 = dFdx((x * a_h0));\nif ((x > 3.0)) {\ne(x);',
    );
  });

  it('computes after a host call of the condition, which runs first', () => {
    expect(mainOf(fs('if (h(x) > 3.) { r = dpdx(x * g); }'))).toContain(
      'float _seq0 = h(x);\nfloat hoist_d_h0 = dFdx((x * g));',
    );
  });

  it('moves a read of a function that the branch calls', () => {
    const source = fs(
      'e(x);\n  if (x > 3.) { r = dpdx(x * rd()); }',
      'function rd(): f32 { return g; }\n',
    );
    expect(mainOf(source)).toContain('e(x);\nfloat hoist_d_h0 = dFdx((x * g));');
  });

  const REFUSED: readonly (readonly [string, string, string?])[] = [
    ['before it in the branch', 'if (x > 3.) { e(x); r = dpdx(x * g); }'],
    ['before it in one expression', 'if (x > 3.) { r = h(x) + dpdx(x * g); }'],
    ['before a read the branch saves', 'if (x > 3.) { e(x); const a = g; r = dpdx(x * a); }'],
    ['in an inner branch before it', 'if (x > 3.) { if (x > 4.) { e(x); } r = dpdx(x * g); }'],
    [
      'through a function of the file',
      'if (x > 3.) { w(x); r = dpdx(x * g); }',
      'function w(q: f32) { e(q); }\n',
    ],
    [
      'before the call of a function that reads it',
      'if (x > 3.) { e(x); r = dpdx(x * rd()); }',
      'function rd(): f32 { return g; }\n',
    ],
    [
      'before it in the function that holds it',
      'if (x > 3.) { r = dd(x); }',
      'function dd(q: f32): f32 { e(q); return dpdx(q * g); }\n',
    ],
    [
      'before the call of the function that holds it',
      'if (x > 3.) { e(x); r = dd(x); }',
      'function dd(q: f32): f32 { return dpdx(q * g); }\n',
    ],
  ];
  for (const [where, body, functions] of REFUSED)
    it(`refuses with a host call ${where}`, () => {
      bothRefuse(fs(body, functions), 'TS8052', refusal('dpdx'));
    });
});
