import { writeFileSync } from 'node:fs';
import { compile } from '../src/compiler/ts/compile.js';
import { compileModuleJs } from '../src/core/cpu-codegen.js';
import { compileModule, type CpuValue } from '../src/core/oracle.js';
import { lowerWgsl } from '../src/core/backends/wgsl.js';
import { optimizeAt } from '../src/core/passes/opt/optimize.js';
import { copy, runKernelPlan } from '../src/core/testing/kernel-plan.js';
import { lowerKernelPruned } from '../src/core/passes/kernel-prune.js';
import { proveKernels } from '../src/core/passes/parallel-loop.js';
import { typescriptModule } from '../src/testing/typescript-value.js';
import { BUILT } from './evaluation-order-study/built.js';
import { onGpu, type GpuJob } from './evaluation-order-study/gpu.js';
import { KERNELS, PROGRAMS } from './evaluation-order-study/programs.js';

interface Row {
  issue: number;
  form: string;
  status: string;
  javascript: string;
  tiers: Record<string, string>;
  wgsl: string;
  glsl: string;
  said: string[];
}

const DRAW =
  '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> { return vec4(t(uv.x), 0., 0., 1.); }\n';

const SHIMS = { max: Math.max, vec2: (x: number, y: number) => ({ x, y }) };

const attempt = (run: () => unknown): string => {
  try {
    const value = run();
    return typeof value === 'number' ? String(Math.fround(value)) : JSON.stringify(value);
  } catch (error) {
    return `throws ${(error as Error).message.split('\n')[0]!}`;
  }
};

const near = (a: string, b: string): boolean =>
  a === b || Math.abs(Number(a) - Number(b)) <= 1e-4 * Math.max(1, Math.abs(Number(b)));

const verdict = (row: Row): string => {
  if (row.said.some((s) => s.startsWith('error'))) return 'refused';
  return Object.values(row.tiers).every((v) => near(v, row.javascript)) ? 'right' : 'WRONG';
};

const only = process.argv
  .find((a) => a.startsWith('--only='))
  ?.slice(7)
  .split(',')
  .map(Number);
const chosen = PROGRAMS.filter((p) => only === undefined || only.includes(p.issue));
const rows: Row[] = [];
const jobs: { row: Row; job: GpuJob; compiles?: true | undefined }[] = [];

for (const { issue, form, source, args } of chosen) {
  const row: Row = {
    issue,
    form,
    status: '',
    javascript: '',
    tiers: {},
    wgsl: '',
    glsl: '',
    said: [],
  };
  rows.push(row);
  row.javascript = attempt(() => typescriptModule(source, SHIMS)['t']!(...args));
  const result = compile(source + DRAW);
  row.said = result.diagnostics.map((d) => `${d.category} ${d.code}: ${d.message}`);
  if (row.said.some((s) => s.startsWith('error'))) continue;
  for (const [name, make] of [
    ['tree', compileModule],
    ['js', compileModuleJs],
  ] as const)
    for (const level of ['O0', 'O2'] as const)
      row.tiers[`${name} ${level}`] = attempt(() =>
        (
          make(optimizeAt(result.module, level), { precision: 'f32' }).fns['t'] as (
            ...a: unknown[]
          ) => unknown
        )(...args),
      );
  row.wgsl = result.wgsl ?? '';
  row.glsl = result.glsl?.fragment ?? '';
  jobs.push({ row, job: { wgsl: row.wgsl, fragment: row.glsl, x: args[0]! } });
}

for (const { issue, form, want, run, texts, compiles } of BUILT.filter(
  (b) => only === undefined || only.includes(b.issue),
)) {
  const row: Row = {
    issue,
    form,
    status: '',
    javascript: want,
    tiers: {},
    wgsl: '',
    glsl: '',
    said: [],
  };
  rows.push(row);
  try {
    for (const [k, v] of Object.entries(await run())) row.tiers[k] = String(v);
    const job = texts?.();
    if (job === undefined) continue;
    row.wgsl = job.wgsl;
    row.glsl = job.fragment;
    jobs.push({ row, job, compiles });
  } catch (error) {
    row.said.push(`error ${(error as Error).message}`);
  }
}

if (!process.argv.includes('--no-gpu')) {
  const answers = await onGpu(jobs.map((j) => j.job));
  for (const [i, answer] of answers.entries()) {
    const { row, compiles } = jobs[i]!;
    if (compiles === true) {
      if (/^Tint/.test(String(answer.webgpu))) row.tiers['WebGPU'] = String(answer.webgpu);
      continue;
    }
    row.tiers['WebGPU'] = String(answer.webgpu);
    row.tiers['WebGL2'] = String(answer.webgl2);
  }
}

const XS = [4, 2, 3, 1];
for (const { issue, form, source } of KERNELS.filter(
  (k) => only === undefined || only.includes(k.issue),
)) {
  const row: Row = {
    issue,
    form,
    status: '',
    javascript: '',
    tiers: {},
    wgsl: '',
    glsl: '',
    said: [],
  };
  rows.push(row);
  const arrays = (): CpuValue[] => [[0, 0, 0], XS].map((a) => copy(a as unknown as CpuValue));
  row.javascript = attempt(() => {
    const values = arrays();
    typescriptModule(source)['f']!(...values);
    return values[0];
  });
  const result = compile(source);
  row.said = result.diagnostics.map((d) => `${d.category} ${d.code}: ${d.message}`);
  if (row.said.some((s) => s.startsWith('error'))) continue;
  row.tiers['tree O0'] = attempt(() => {
    const values = arrays();
    (compileModule(result.module, { precision: 'f32' }).fns['f'] as (...a: unknown[]) => unknown)(
      ...values,
    );
    return values[0];
  });
  row.tiers['WGSL plan, on the oracle'] = attempt(() => {
    const m = result.module;
    const plan = lowerKernelPruned(
      m.funcs.find((f) => f.name === 'f')!,
      m,
      proveKernels(m).find((q) => q.fn === 'f')!,
    );
    if ('noGpu' in plan) throw new Error(plan.noGpu);
    return runKernelPlan(m, 'f', { ...plan, module: lowerWgsl(plan.module, 'O2') }, arrays())
      .arrays[0];
  });
}

for (const row of rows) {
  row.status = verdict(row);
  const tiers = Object.entries(row.tiers);
  const wrong = tiers.filter(([, v]) => !near(v, row.javascript)).map(([k, v]) => `${k}=${v}`);
  const refusal = row.said.find((s) => s.startsWith('error')) ?? '';
  console.log(
    `#${row.issue} | ${row.form} | ${row.status} | JS ${row.javascript} | ${wrong.join(', ')}${refusal.slice(0, 170)}`,
  );
}
const count = (s: string): number => rows.filter((r) => r.status === s).length;
console.log(
  `${rows.length} programs: ${count('right')} right, ${count('WRONG')} wrong, ${count('refused')} refused`,
);
const out = process.argv.find((a) => a.startsWith('--json='))?.slice(7);
if (out !== undefined) writeFileSync(out, JSON.stringify(rows, null, 1));
process.exit(0);
