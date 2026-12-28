import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { lowerKernel } from '../../../../core/passes/kernel-lower.js';
import { proveKernels } from '../../../../core/passes/parallel-loop.js';
import { runKernelPlan } from '../../../../core/testing/kernel-plan.js';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { TS_CODES } from '../../codes.js';

const sampled = (argument: string, statements: string): string => `"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: sampler;
declare const scale: uniform<f32>;
interface V { pos: builtin<"position">; uv: vec2; }
@vertex export function vs(i: builtin<"vertex_index">): V {
  const x = f32(i);
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
function g(k: f32, q: vec2): vec4 {
  let s = vec4(0.);
  k *= 4.;
  ${statements}
  return s;
}
@fragment export function fs(v: V): vec4 { return g(${argument}, v.uv); }
`;

const LEFT_EARLY =
  'let p = q; for (let i: i32 = 0; i < 8; i++) { if (f32(i) > k) { break; } p *= 1.1; s += textureSample(tex, smp, p); }';

const SENTENCE =
  'textureSample() is reached in a loop some invocations leave by a break taken under "V.uv" (a fragment input at @location(0)), which WGSL\'s derivative_uniformity rule refuses: the implicit level of detail is a difference between neighbouring invocations, and one that did not run has no value to difference against. The compiler could not compute the gradients before the loop: its operand changes on each iteration of a loop that not every invocation runs. Move the call above the loop and select from its result, or call textureSampleLevel or textureSampleGrad with the level or the gradients you want.';

describe('a parameter that its function assigns still holds what the call handed over (Rule 8.8)', () => {
  it('refuses a sample in a loop that a varying argument leaves early (Rule 8.5)', () => {
    bothRefuse(sampled('v.uv.x', LEFT_EARLY), TS_CODES.UNIFORMITY, SENTENCE);
  });

  it('takes the same loop where the argument is a uniform', () => {
    bothTake(sampled('scale', LEFT_EARLY));
  });

  it('takes the derivative of a sample above the branch of a varying argument', () => {
    const { wgsl } = bothTake(
      sampled('v.uv.x', 'if (k > 1.) { s = textureSample(tex, smp, q); }'),
    ).result;
    expect(wgsl).not.toMatch(/\btextureSample\(/);
  });

  it('gives a kernel loop the scalar argument that the kernel assigns first', () => {
    const { module } = bothTake(`"use typeshade";
export function k(a: array<f32>, n: f32, out: array<f32>): void {
  n += 1.;
  for (let i: u32 = 0; i < a.length; i++) { out[i] = a[i] * n; }
}
`).result;
    const args = (): (number | number[])[] => [[3, 1, 2], 2, [0, 0, 0, 0]];
    const cpu = args();
    compileModule(module!).fns.k!(...cpu);
    expect(cpu[2]).toEqual([9, 3, 6, 0]);
    const proof = proveKernels(module!).find((p) => p.fn === 'k')!;
    const plan = lowerKernel(
      module!.funcs.find((f) => f.name === 'k')!,
      module!,
      proof,
    );
    if ('noGpu' in plan) throw new Error(plan.noGpu);
    expect(runKernelPlan(module!, 'k', plan, args()).arrays.at(-1)).toEqual([9, 3, 6, 0]);
  });
});
