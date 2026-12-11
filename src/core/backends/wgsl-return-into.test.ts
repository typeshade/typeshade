// Verifies: Rule 3.2.

import { describe, expect, it } from 'vitest';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';

const PRELUDE = `"use typeshade";
interface Hit { a: f32; b: f32; }
interface O { p: builtin<"position">; x: location<0, f32>; }
@vertex export function v(i: builtin<"vertex_index">): O { return { p: vec4(f32(i), 0., 0., 1.), x: f32(i) }; }
`;

const CONSTANT = (name: string): string => `${PRELUDE}const ${name}: Hit = { a: 0.25, b: 0.5 };
function probe(x: f32): Hit { if (x > 1.) { return ${name}; } return { a: 0, b: 0 }; }
@fragment export function f(x: location<0, f32>): vec4 {
  let h: Hit = probe(x);
  let g: Hit = probe(x + 1.);
  return vec4(h.a + g.a, h.b + g.b, 0., 1.);
}
`;

function wgslOf(source: string): string {
  const { result } = bothTake(source);
  return result.wgsl ?? '';
}

describe('the pointer parameter of a return-into copy takes a free name', () => {
  it('a module constant `_dst` is read, not assigned to itself', () => {
    const wgsl = wgslOf(CONSTANT('_dst'));
    expect(wgsl).toContain('_into(');
    expect(wgsl).not.toContain('(*_dst) = (*_dst)');
    expect(wgsl).toMatch(/\(\*(_dst\d*)\) = _dst;/u);
    const { result } = bothTake(CONSTANT('_dst'));
    const cpu = compileModule(result.module);
    expect(cpu.fns['f']!(0.5)).toEqual([0.25, 0.5, 0, 1]);
  });

  it('a parameter `_dst` of the callee is read, not assigned to itself', () => {
    const wgsl =
      wgslOf(`${PRELUDE}function probe(_dst: Hit, x: f32): Hit { if (x > 1.) { return _dst; } return { a: 0, b: 0 }; }
@fragment export function f(x: location<0, f32>): vec4 {
  let h: Hit = probe({ a: 0.25, b: 0.5 }, x);
  let g: Hit = probe({ a: 0.25, b: 0.5 }, x + 1.);
  return vec4(h.a + g.a, h.b + g.b, 0., 1.);
}
`);
    expect(wgsl).not.toContain('(*_dst) = (*_dst)');
    expect(wgsl).not.toMatch(/_into\(_dst: /u);
  });

  it('a local `_dst` of the callee is read, not assigned to itself', () => {
    const wgsl = wgslOf(`${PRELUDE}function probe(x: f32): Hit {
  let _dst: Hit = { a: x, b: 0.5 };
  if (x > 1.) { return _dst; }
  return { a: 0, b: 0 };
}
@fragment export function f(x: location<0, f32>): vec4 {
  let h: Hit = probe(x);
  let g: Hit = probe(x + 1.);
  return vec4(h.a + g.a, h.b + g.b, 0., 1.);
}
`);
    expect(wgsl).not.toContain('(*_dst) = (*_dst)');
    expect(wgsl).not.toMatch(/\(\*_dst\) = .*_dst[^0-9]/u);
  });

  it('a module function `_dst` keeps its name', () => {
    const wgsl =
      wgslOf(`${PRELUDE}function _dst(x: f32): f32 { let s = x; for (let k = 0; k < 3; k++) { s = s * 2. + f32(k); } return s; }
function probe(x: f32): Hit { if (x > 1.) { return { a: _dst(x), b: 0.5 }; } return { a: 0, b: 0 }; }
@fragment export function f(x: location<0, f32>): vec4 {
  let h: Hit = probe(x);
  let g: Hit = probe(x + 1.);
  return vec4(h.a + g.a, h.b + g.b, 0., 1.);
}
`);
    expect(wgsl).toContain('_dst(x)');
    expect(wgsl).not.toMatch(/_into\(_dst: /u);
  });

  it('a nested return-into keeps one pointer name in each copy', () => {
    const wgsl = wgslOf(`${PRELUDE}const _dst: Hit = { a: 0.25, b: 0.5 };
function inner(x: f32): Hit { if (x > 1.) { return _dst; } return { a: 0, b: 0 }; }
function outer(x: f32): Hit { let t: Hit = inner(x); return { a: t.a, b: t.b }; }
@fragment export function f(x: location<0, f32>): vec4 {
  let h: Hit = outer(x);
  let g: Hit = outer(x + 1.);
  return vec4(h.a + g.a, h.b + g.b, 0., 1.);
}
`);
    expect(wgsl).not.toContain('(*_dst) = (*_dst)');
  });
});
