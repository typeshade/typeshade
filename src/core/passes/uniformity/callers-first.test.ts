import { describe, expect, it, spyOn } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import type { ModuleDecl } from '../../ir/nodes.js';
import { uniformityViolations } from '../uniformity.js';
import { callersFirst } from './callers-first.js';
import { callsOf } from './summary.js';
import * as walking from './walk.js';

const chain = (length: number): ModuleDecl => {
  const links = Array.from(
    { length },
    (_, i) =>
      `function h${i}(x: f32): f32 { return ${i === 0 ? 'x * 2.' : `h${i - 1}(x) + ${i}.`}; }`,
  );
  return bothTake(`"use typeshade";
${links.join('\n')}
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { return vec4(h${length - 1}(uv.x)); }`)
    .result.module;
};

const orderOf = (m: ModuleDecl): readonly string[] | undefined => {
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const calls = new Map(m.funcs.map((f) => [f.name, callsOf(f, byName)]));
  return callersFirst(m.funcs, calls)?.map((f) => f.name);
};

function walksOf(m: ModuleDecl): number {
  const spy = spyOn(walking, 'walkFunction');
  try {
    expect(uniformityViolations(m)).toEqual([]);
    return spy.mock.calls.length;
  } finally {
    spy.mockRestore();
  }
}

describe('the order in which the uniformity check walks the functions', () => {
  it('puts each caller before its callees', () => {
    expect(orderOf(chain(4))).toEqual(['fs', 'h3', 'h2', 'h1', 'h0']);
  });

  it('has no order where a function reaches itself', () => {
    const m = chain(3);
    const [h0, h1, ...rest] = m.funcs;
    expect(orderOf({ ...m, funcs: [{ ...h0!, body: h1!.body }, h1!, ...rest] })).toBeUndefined();
  });

  it('walks each function once to settle and once to report, at any depth of the calls', () => {
    for (const length of [3, 24]) expect(walksOf(chain(length))).toBe(2 * (length + 1));
  });

  it('names the input that reaches a derivative through its callers', () => {
    bothRefuse(
      `"use typeshade";
class U { a: f32; }
declare const u: uniform<U>;
let g: f32 = 0.;
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { let t = 0.; if (uv.x > .5) { t += h4(u.a); } return vec4(t); }
function h0(x: f32): f32 { return dpdx(x); }
function h1(y: f32): f32 { let t = 0.; if (y > .5) { t += h0(g); } g = u.a; return t; }
function h2(x: f32, y: f32): f32 { const t = h1(y); if (y > .5) { return h0(g); } return t; }
function h4(y: f32): f32 { let t = 0.; if (h2(y, u.a) > .5) { t += h1(y); } return t; }`,
      'TS8052',
      'dpdx() is reached under "uv" (a fragment input at @location(0)), which WGSL\'s derivative_uniformity rule refuses: it differences neighbouring invocations, and one that did not run has no value to difference against. The compiler could not compute it before the branch: its operand reads "g", which the branch writes. Compute the value it differences before the branch, call dpdx() there, and use the result inside.',
    );
  });
});
