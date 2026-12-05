// ═══ The oracle cases of the learning path (change 0145, amendment A2, M4.6) ═══
//
// For each step, the entry and the bindings its `host.ts` passes, built from `_reference.ts`'s
// inputs, so `examples/_oracle.ts` can compute what the step's `run()` should give from the CPU
// oracle. A binding is built again at each call: a dispatch writes its arrays in place.
// `parallel-sum` has no case: its `tiers` omit `cpu` (a barrier), so no CPU `run()` exists to hold.
// `double-array`, `image-blur` and `sum-array` have none: a kernel function has no entry to dispatch.
// `path-examples.test.ts` calls their oracle functions.

import type { OracleCase } from '../_oracle.js';
import { INPUTS } from './_reference.js';

const canvasSize = (): OracleCase['bindings'] => () => ({ size: [INPUTS.size, INPUTS.size] });

const frame = (time: number): OracleCase['bindings'] => {
  const size = [INPUTS.size, INPUTS.size];
  return () => ({ frame: { size, time } });
};

const drawing = (entry: string, bindings: OracleCase['bindings'] = () => ({})): OracleCase => ({
  kind: 'fragment',
  entry,
  size: INPUTS.size,
  bindings,
});

export const ORACLE_CASES: Readonly<Record<string, OracleCase>> = {
  'first-color': drawing('fs'),
  'uv-gradient': drawing('fs', canvasSize()),
  'moving-wave': drawing('fs', frame(INPUTS.time)),
  'sdf-shapes': drawing('fs', canvasSize()),
  'tile-pattern': drawing('fs', canvasSize()),
  fractal: drawing('fs', canvasSize()),
  palette: drawing('fs', canvasSize()),
  'bouncing-balls': drawing('fs', frame(INPUTS.time)),
  'ray-tracer': drawing('fs', canvasSize()),
  histogram: {
    kind: 'compute',
    entry: 'histogram',
    workgroups: Math.ceil(INPUTS.histogram.count / 64),
    bindings: () => ({
      values: Array.from({ length: INPUTS.histogram.count }, (_, i) => ((i * 37) % 100) / 100),
      bins: new Array<number>(8).fill(0),
    }),
    read: (b) => b['bins'] as number[],
  },
};
