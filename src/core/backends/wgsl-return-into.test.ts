// Verifies: Rule 3.2.

import { describe, expect, it } from 'bun:test';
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

  it('a local `_dst` in a nested block of the callee keeps its name beside the pointer', () => {
    const source = `${PRELUDE}function probe(x: f32): Hit {
  let r: Hit = { a: 0., b: 0. };
  if (x > 1.) { let _dst: f32 = 0.25; r.a = _dst; r.b = 0.5; return r; }
  return r;
}
@fragment export function f(x: location<0, f32>): vec4 {
  let h: Hit = probe(x);
  let g: Hit = probe(x + 1.);
  return vec4(h.a + g.a, h.b + g.b, 0., 1.);
}
`;
    const wgsl = wgslOf(source);
    expect(wgsl).toMatch(/fn probe_into\(_dst0: ptr<function, Hit>/u);
    expect(wgsl).toContain('var _dst: f32 = 0.25;');
    expect(wgsl).toContain('(*_dst0).a = _dst;');
    expect(wgsl).not.toContain('(*_dst) = (*_dst)');
    const cpu = compileModule(bothTake(source).result.module);
    expect(cpu.fns['f']!(0.5)).toEqual([0.25, 0.5, 0, 1]);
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
    expect(wgsl).toMatch(/fn probe_into\(_dst0: ptr/u);
    expect(wgsl).toContain('_dst(x)');
    expect(wgsl).not.toMatch(/_into\(_dst: /u);
  });

  it('a nested return-into reads a module constant `_dst` in both copies', () => {
    const source = `${PRELUDE}const _dst: Hit = { a: 0.25, b: 0.5 };
function inner(x: f32): Hit { let s: f32 = 0.; for (let k = 0; k < 3; k++) { s = s + x; } if (s > 3.) { return _dst; } return { a: s * 0., b: 0 }; }
function outer(x: f32): Hit { let s: f32 = 0.; for (let k = 0; k < 3; k++) { s = s + x; } let t: Hit = inner(x); if (s > 100.) { t = { a: 9., b: t.b }; } return t; }
@fragment export function f(x: location<0, f32>): vec4 {
  let h: Hit = outer(x);
  let g: Hit = outer(x + 1.);
  return vec4(h.a + g.a, h.b + g.b, 0., 1.);
}
`;
    const wgsl = wgslOf(source);
    expect(wgsl).toMatch(/fn inner_into\(_dst0: ptr<function, Hit>/u);
    expect(wgsl).toMatch(/fn outer_into\(_dst0: ptr<function, Hit>/u);
    expect(wgsl).toContain('inner_into(_dst0, x);');
    expect(wgsl).toContain('(*_dst0) = _dst;');
    expect(wgsl).not.toContain('(*_dst)');
    const cpu = compileModule(bothTake(source).result.module);
    expect(cpu.fns['f']!(0.5)).toEqual([0.25, 0.5, 0, 1]);
  });
});
