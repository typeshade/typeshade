// Times the generated CPU tier on a vec3/vec4 and swizzle heavy kernel.
// Run: bun scripts/bench-cpu-vector.ts [items] [samples]. Prints the generated JS of shade().
import { compile } from '../src/compiler/ts/compile.js';
import { generateModuleJs } from '../src/core/cpu-codegen.js';
import { createCodegenRuntime } from '../src/core/cpu-codegen-full-runtime.js';
import type { CpuValue } from '../src/core/cpu-runtime.js';

const source = `"use typeshade";
function shade(p: vec3, n: vec3, t: f32): vec4 {
  const a: vec3 = p.zxy * 0.5 + n.yzx;
  const b: vec3 = normalize(a.xzy + vec3(t, 0.25, 0.5));
  const d: f32 = max(dot(b, n.zyx), 0.0);
  const c: vec4 = vec4(b.zyx * d, 1.0) + a.xyzx * 0.1;
  return c.wzyx * c;
}
export function render(out: array<f32>, n: u32): void {
  for (let i: u32 = 0; i < n; i++) {
    const x: f32 = f32(i) * 0.001;
    const c: vec4 = shade(vec3(x, 1.0 - x, 0.5), vec3(0.0, 1.0, 0.0), x);
    out[i] = c.x + c.y + c.z + c.w;
  }
}
`;
const result = compile(source);
if (result.diagnostics.some((d) => d.category === 'error'))
  throw new Error(JSON.stringify(result.diagnostics));
const gen = generateModuleJs(result.module, { precision: 'f32' });
if (gen.fallbacks.length) throw new Error('The benchmark must run generated functions only.');
console.log(gen.fns.find((s) => s.startsWith('"shade"')));

const runtime = createCodegenRuntime();
const fns = new Function('$', gen.factorySource)(runtime) as Record<
  string,
  (...args: CpuValue[]) => CpuValue
>;
runtime.F = fns;
const items = Number(process.argv[2] ?? 1_000_000);
const samples = Number(process.argv[3] ?? 15);
const out = Array<number>(items).fill(0);
const run = (): number => {
  const start = performance.now();
  fns.render!(out, items);
  return performance.now() - start;
};
for (let i = 0; i < 3; i++) run();
const times = Array.from({ length: samples }, run).sort((a, b) => a - b);
let sum = 0;
for (const v of out) sum += v;
console.log(
  `items=${items} samples=${samples} median=${times[samples >> 1]!.toFixed(1)}ms min=${times[0]!.toFixed(1)}ms checksum=${sum}`,
);
