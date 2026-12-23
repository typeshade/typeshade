import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';

const wgslOf = (source: string): string => bothTake(`"use typeshade";\n${source}`).result.wgsl!;

describe('the address space of a pointer parameter', () => {
  it('stays with a parameter whose type gets another spelling', () => {
    const wgsl = wgslOf(`type F = (a: f32) => f32;
function sq(a: f32): f32 { return a * a; }
@fragment export function fs(): vec4 {
  let b: F = sq;
  const z = 2.;
  const d: F = z > 1. ? (a: f32): f32 => b(a) + z : sq;
  b = (a: f32) => a;
  return vec4(d(2.), 0., 0., 1.);
}`);
    expect(wgsl).toContain('fs_value(&cells_');
    expect(wgsl).toMatch(/fn fs_value\w*\(b: ptr<private, /);
    expect(wgsl).not.toContain('ptr<function');
  });
  it('is private for a module variable that a recursive function reads', () => {
    const wgsl = wgslOf(`let xs: array<f32, 3> = [1., 2., 3.];
function sum(ys: array<f32, 3>, n: i32): f32 { if (n < 1) { return ys[0]; } return sum(ys, n - 1) + ys[n]; }
@fragment export function fs(): vec4 { return vec4(sum(xs, 2), 0., 0., 1.); }`);
    expect(wgsl).toContain('fn sum(ys: ptr<private, array<f32, 3>>');
    expect(wgsl).toContain('sum(&xs, 2)');
  });
});
