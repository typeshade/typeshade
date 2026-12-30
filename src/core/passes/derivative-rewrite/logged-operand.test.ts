// Verifies: Rule 7.9, Rule 8.5
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { typescriptModule } from '../../../testing/typescript-value.js';
import { compileModuleJs } from '../../cpu-codegen.js';
import { compileModule } from '../../oracle.js';
import { optimizeAt } from '../opt/optimize.js';

const HELPERS = `declare const t: texture_2d<f32>;
declare const sm: sampler;
let g: f32 = 1.;
function logged(v: f32): f32 { console.log(v); return v; }
function slope(v: f32): f32 { return dpdx(v) + v; }
function through(v: f32): f32 { return slope(logged(v)); }
function sums(p: vec2f): f32 {
  let r = 0.;
  for (let i = 0; i < 4; i++) { r += textureSample(t, sm, p * r).x; }
  console.log(r);
  return r;
}
`;

const fragment = (body: string): string => `"use typeshade";
${HELPERS}@fragment
export function fs(uv: location<0, vec2f>): location<0, vec4f> {
  g = uv.y;
  let r = 0.;
  ${body}
  return vec4f(r, g, 0., 1.);
}
`;

const READS = 'reads "uv" (a fragment input at @location(0))';
const UNDER = 'under "uv" (a fragment input at @location(0))';
const DERIVATIVE =
  'it differences neighbouring invocations, and one that did not run has no value to difference ' +
  'against. The compiler could not compute it before';
const SAMPLE =
  'the implicit level of detail is a difference between neighbouring invocations, and one that ' +
  'did not run has no value to difference against. The compiler could not compute the gradients ' +
  'before';
const LOGS =
  'its operand logs, and a log stays where the program runs it. Write the log as a statement of its own.';

const derivative = (reached: string, past: string, reason = LOGS): string =>
  `dpdx() is reached ${reached}, which WGSL's derivative_uniformity rule refuses: ${DERIVATIVE} ` +
  `${past}: ${reason} Compute the value it differences before ${past}, call dpdx() there, and ` +
  'use the result inside.';
const sample = (reached: string, past: string, reason = LOGS): string =>
  `textureSample() is reached ${reached}, which WGSL's derivative_uniformity rule refuses: ` +
  `${SAMPLE} ${past}: ${reason} Move the call above ${past} and select from its result, or call ` +
  'textureSampleLevel or textureSampleGrad with the level or the gradients you want.';

const IN_ARM = `in an arm of a ?: whose condition ${READS}`;

describe('an operand that logs is not copied ahead of the control flow that chooses it', () => {
  it.each([
    [
      'an argument in an arm of a ?:',
      'r = uv.x > 1. ? slope(logged(2.)) : 3.;',
      derivative(IN_ARM, 'the ?:'),
    ],
    [
      'an argument in a branch',
      'if (uv.x > 1.) { r = slope(logged(2.)); }',
      derivative(UNDER, 'the branch'),
    ],
    [
      'an argument on the right of an &&',
      'r = uv.x > 1. && slope(logged(2.)) > 0. ? 1. : 2.;',
      derivative(`on the right of an && or || whose left side ${READS}`, 'the && or ||'),
    ],
    [
      'a coordinate in an arm of a ?:',
      'r = uv.x > 1. ? textureSample(t, sm, vec2f(logged(uv.x), uv.y)).x : 3.;',
      sample(IN_ARM, 'the ?:'),
    ],
    [
      'an argument inside a called function',
      'r = uv.x > 1. ? through(uv.y) : 3.;',
      derivative(IN_ARM, 'the ?:'),
    ],
    [
      'a local of the branch',
      'if (uv.x > 1.) { const q = logged(uv.x); r = dpdx(q); }',
      derivative(UNDER, 'the branch'),
    ],
    [
      'an operand after a return',
      'if (uv.x > 1.) { return vec4f(1.); } const q = logged(uv.y); r = dpdx(q);',
      derivative(`after a return taken ${UNDER}`, 'the return'),
    ],
  ])('refuses %s', (_form, body, sentence) => {
    bothRefuse(fragment(body), 'TS8052', sentence);
  });

  it.each([
    ['the log as a statement of the branch', 'if (uv.x > 1.) { console.log(2.); r = d; }'],
    ['the log in the other arm', 'r = uv.x > 1. ? d : logged(3.);'],
  ])('takes the derivative in a const before the choice, and %s', (_form, choice) => {
    const source = fragment(`const d = slope(2.); ${choice}`);
    const { module } = bothTake(source).result;
    for (const x of [0, 2]) {
      const uv = { x, y: 4 };
      const wanted: unknown[] = [];
      const want = typescriptModule(source.replace('@fragment', ''), {
        console: { log: (v: unknown) => wanted.push(v) },
        dpdx: () => 0,
        vec4f: (...lanes: number[]) => lanes,
      })['fs']!(uv);
      for (const level of ['O0', 'O1', 'O2'] as const)
        for (const engine of [compileModule, compileModuleJs as typeof compileModule]) {
          const logs: unknown[] = [];
          const { fns } = engine(optimizeAt(module, level), {
            gpuStubs: true,
            consoleSink: ({ args }) => logs.push(...args),
          });
          const got: unknown = fns['fs']!([uv.x, uv.y] as never);
          expect([level, engine.name, got, logs]).toEqual([level, engine.name, want, wanted]);
        }
    }
  });
});

describe('a log beside a call that every invocation reaches together', () => {
  it('is refused in the other arm of a derivative that cannot move', () => {
    bothRefuse(
      fragment('r = uv.x > 1. ? slope(g) : logged(3.);'),
      'TS8052',
      derivative(IN_ARM, 'the ?:', 'its operand reads "g", which the branch writes.'),
    );
  });

  it('is refused in a function that samples at a place that its loop computes', () => {
    bothRefuse(
      fragment('r = uv.x > .5 ? sums(uv) : 3.;'),
      'TS8052',
      sample(
        IN_ARM,
        'the ?:',
        'its operand changes on each iteration of a loop that not every invocation runs.',
      ),
    );
    bothTake(fragment('const d = sums(uv); r = uv.x > .5 ? d : 3.;'));
  });

  const subgroup = (body: string): string => `"use typeshade";
declare const o: storage<array<f32>, "read_write">;
function logged(v: f32): f32 { console.log(v); return v; }
@compute([4]) export function main(id: builtin<"local_invocation_id">): void {
  const x = f32(id.x); ${body} }
`;

  it('is refused in the other arm of a subgroup call', () => {
    bothRefuse(
      subgroup('o[0] = x > 1. ? subgroupAdd(x) : logged(3.);'),
      'TS8052',
      'subgroupAdd() is reached in an arm of a ?: whose condition reads "id" ' +
        '(@builtin(local_invocation_id)), and every invocation of the subgroup has to reach it ' +
        "together: WGSL's subgroup_uniformity rule refuses the call where one may not. Call it " +
        'before the ?:, or make the condition a value the whole workgroup shares (a uniform, a ' +
        'module const, builtin<"workgroup_id">).',
    );
    bothTake(subgroup('const s = subgroupAdd(x); o[0] = x > 1. ? s : logged(3.);'));
  });
});
