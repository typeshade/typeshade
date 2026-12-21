import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';
import { compileModuleJs } from '../cpu-codegen.js';
import { dispatchCompute } from './dispatch.js';

const PLAIN = `"use typeshade";
const C = vec2(1., 2.);
let p: vec2 = C;
declare const out: storage<array<f32>, "read_write">;
@compute([4, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = p.x;
  p.x = p.x + 10.;
}
`;

const BARRIER = `"use typeshade";
const C = vec2(1., 2.);
let p: vec2 = C;
let tile: workgroup<array<f32, 4>>;
declare const out: storage<array<f32>, "read_write">;
@compute([4, 1, 1]) export function k(
  gid: builtin<"global_invocation_id">,
  lid: builtin<"local_invocation_id">,
): void {
  tile[lid.x] = p.x;
  p.x = p.x + 10.;
  workgroupBarrier();
  out[gid.x] = tile[u32(3) - lid.x] + p.x;
}
`;

const ATOMIC = `"use typeshade";
const C = vec2(1., 2.);
let p: vec2 = C;
let counter: workgroup<atomic<u32>>;
declare const out: storage<array<f32>, "read_write">;
@compute([4, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  atomicAdd(counter, u32(1));
  out[gid.x] = p.x;
  p.x = p.x + 10.;
}
`;

const SCALAR = `"use typeshade";
let s: f32 = 5.;
declare const out: storage<array<f32>, "read_write">;
@compute([4, 1, 1]) export function k(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = s;
  s = s + 1.;
}
`;

function results(source: string, callable = true): { dispatch: number[]; fns: number[] }[] {
  const { result } = bothTake(source);
  return [compileModule, compileModuleJs].map((make) => {
    const dispatchOut = [0, 0, 0, 0];
    const viaDispatch = make(result.module);
    viaDispatch.setBinding('out', dispatchOut);
    viaDispatch.dispatch('k', 1);
    const fnsOut = [0, 0, 0, 0];
    const viaFns = make(result.module);
    viaFns.setBinding('out', fnsOut);
    for (let g = 0; callable && g < 4; g++) viaFns.fns.k!([g, 0, 0], [g, 0, 0]);
    return { dispatch: dispatchOut, fns: fnsOut };
  });
}

describe('a private variable belongs to one invocation of a dispatch', () => {
  it('an aggregate initializer is copied for each invocation', () => {
    for (const r of results(PLAIN)) {
      expect(r.dispatch).toEqual([1, 1, 1, 1]);
      expect(r.fns).toEqual([1, 1, 1, 1]);
    }
  });

  it('an aggregate initializer is copied across a barrier', () => {
    const [oracle, js] = results(BARRIER, false);
    expect(oracle!.dispatch).toEqual([12, 12, 12, 12]);
    expect(js!.dispatch).toEqual(oracle!.dispatch);
  });

  it('an aggregate initializer is copied across an atomic', () => {
    const [oracle, js] = results(ATOMIC);
    expect(oracle!.dispatch).toEqual([1, 1, 1, 1]);
    expect(js!.dispatch).toEqual(oracle!.dispatch);
  });

  it('an aggregate initializer is copied by the lockstep scheduler', () => {
    const { result } = bothTake(PLAIN);
    const out = [0, 0, 0, 0];
    dispatchCompute(result.module, 'k', 1, { out }, { order: 'lockstep' });
    expect(out).toEqual([1, 1, 1, 1]);
  });

  it('a scalar initializer starts each invocation at its value', () => {
    for (const r of results(SCALAR)) expect(r.dispatch).toEqual([5, 5, 5, 5]);
  });
});
