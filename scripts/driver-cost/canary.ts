import { judge } from './compare.js';
import { jobKey } from './dedupe.js';
import { ToolMissing } from './tools.js';
import type { Job, Outcome, Stage } from './types.js';

const chain = (length: number): string =>
  Array.from(
    { length },
    (_, i) => `  x = sin(x * ${String(i + 2)}.5) + sqrt(abs(x + ${String(i)}.25));`,
  ).join('\n');

const computeCanary = (length: number): Job => ({
  kind: 'compute',
  entry: 'main',
  wgsl: `@group(0) @binding(0) var<storage, read_write> data: array<f32>;
@compute @workgroup_size(1) fn main() {
  var x = data[0];
${chain(length)}
  data[1] = x;
}`,
});

const renderCanary = (length: number): Job => ({
  kind: 'render',
  vertexEntry: 'vs',
  fragmentEntry: 'fs',
  buffers: [],
  targets: [{ format: 'rgba8unorm' }],
  wgsl: `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u), f32(i >> 1u), 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  var x = p.x;
${chain(length)}
  return vec4f(x);
}`,
});

export const CANARY_PAIRS: readonly (readonly [Stage, Job, Job])[] = [
  ['compute', computeCanary(1), computeCanary(24)],
  ['fragment', renderCanary(1), renderCanary(24)],
];

export const CANARY_JOBS: readonly Job[] = CANARY_PAIRS.flatMap(([, small, large]) => [
  small,
  large,
]);

export function proveInstrument(outcomes: ReadonlyMap<string, Outcome>): void {
  for (const [stage, ...jobs] of CANARY_PAIRS) {
    const [small, large] = jobs.map((job) => {
      const outcome = outcomes.get(jobKey(job))!;
      if ('error' in outcome)
        throw new ToolMissing(`the ${stage} canary was not measured: ${outcome.error}`);
      return outcome.stats[stage]!;
    });
    if (judge(small!, large!) !== 'regression')
      throw new ToolMissing(
        `the instrument is blind: a larger ${stage} shader measures ` +
          `${String(large!.instructions)} instructions, a small one ${String(small!.instructions)}`,
      );
  }
}
