import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../../../core/backends/wgsl.js';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import { uninlined } from '../../../../core/testing/keep-helpers.js';

const o1 = (source: string): string =>
  emitModuleAt(uninlined(() => bothTake(source)).result.module, 'O1');

describe('a method, a static function and a local function with a defaulted number parameter', () => {
  const w = o1(`"use typeshade";
class A {
  base: f32 = 1.;
  pick(k: number = 2): number { return k; }
  static twice(v: f32, k: number = 2): number { return k; }
}
@fragment export function fs(): vec4 {
  function local(k: number = 4): number { return k; }
  const a = new A();
  const n: i32 = 3;
  return vec4(
    f32(a.pick()) + f32(a.pick(n)) + a.pick(1.5),
    f32(A.twice(1., n)) + A.twice(1.),
    f32(local()) + f32(local(n)) + local(0.5),
    1.,
  );
}
`);

  it('are compiled for each width their calls use', () => {
    expect(w).toContain('fn A_pick_f32(self_: ptr<function, A>, k: f32) -> f32 {');
    expect(w).toContain('fn A_pick_i32(self_: ptr<function, A>, k: i32) -> i32 {');
    expect(w).toContain('fn A_twice_i32(v: f32, k: i32) -> i32 {');
    expect(w).toContain('fn fs_local_i32(k: i32) -> i32 {');
  });

  it('fill the default of a call that leaves it out in the width of that call', () => {
    expect(w).toContain('A_pick_f32(&a, 2.0)');
    expect(w).toContain('A_twice_f32(1.0, 2.0)');
    expect(w).toContain('fs_local_f32(4.0)');
  });

  it('read the width of the argument where a call gives one', () => {
    expect(w).toContain('A_pick_i32(&a, 3)');
    expect(w).toContain('A_twice_i32(1.0, 3)');
    expect(w).toContain('fs_local_i32(3)');
  });

  it('refuse a default that the width of the call cannot hold', () => {
    const halves = bothHalves(`"use typeshade";
class A { pick(k: number = 2.5): number { return k; } }
@fragment export function fs(): vec4 { const n: i32 = 3; return vec4(f32(new A().pick(n)), 1., 1., 1.); }
`);
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toContain('The default for "k" is f32, and the parameter is i32.');
    expect(halves.editor).toEqual(halves.compiler);
  });
});
