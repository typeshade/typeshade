// The differential gate's WebGL2 kernel arm (roadmap todo 39, change 0172's validation): each
// generated kernel function whose loops the WebGL2 tier runs (Rule 11.8) is run on a real WebGL2
// context by the runtime's own loop runner (`onWebgl2`, `core/host-kernel-gl.ts`), with the
// programs the host face makes (`kernelGl`) and each loop's range as the call computes it
// (`scheduleKernelPlan`), and every element it writes is held BIT FOR BIT to the `f32` oracle,
// leaving out a value the oracle itself rounds (the `f64` oracle gives another `f32`).
//
// WHY IT CANNOT BE VACUOUSLY GREEN (AGENTS.md#gate-discipline):
//   1. A control kernel whose output depends on every input must match, and the same kernel run
//      with one uniform changed on the page only must be REPORTED as a difference.
//   2. The corpus must reach a floor of kernels the WebGL2 tier runs and of values compared.
//   3. A WebGL2 error, a lost context or a refused program fails the arm.
// The kernels the tier refuses are counted by reason; they are change 0172's work, not failures.

import type { Page } from 'playwright';
import { join } from 'node:path';
import { compile } from '../src/compiler/ts/compile.js';
import { kernelGl } from '../src/compiler/ts/host-face/kernel-gl.js';
import { kernelArrayLayout } from '../src/compiler/ts/host-types.js';
import type { KernelParam } from '../src/core/host-kernel.js';
import type { KernelGlLoop } from '../src/core/host-kernel-gl.js';
import type { Layout } from '../src/core/host-entry.js';
import type { CpuValue } from '../src/core/cpu-runtime.js';
import type { ModuleDecl, ShaderType, StructDecl } from '../src/core/ir/index.js';
import { compileModule } from '../src/core/oracle.js';
import { lowerKernel, type KernelPlan } from '../src/core/passes/kernel-lower.js';
import { proveKernels } from '../src/core/passes/parallel-loop.js';
import { generateKernelModule, mulberry32 } from '../src/core/testing/random-ir.js';
import { KERNEL_CLOSURES, kernelClosureModule } from './kernel-closure-cases.js';
import { copy, scheduleKernelPlan } from '../src/core/testing/kernel-plan.js';
import { readFileSync } from 'node:fs';
import { CORPUS_FILES } from '../examples/_example-file.js';
import type { KernelArray, KernelJob, KernelResult } from './gl-kernel-page.js';
import { bunBuild } from './bun-build/client.js';

const SEEDS = Number(process.env['TYPESHADE_DIFF_SEEDS'] ?? 48);
const LENGTHS = [1, 7, 300] as const;
const SCATTER_LENGTH = 13;

/** The floors of what the corpus must reach on the WebGL2 tier. */
const FLOORS = { kernels: 4, compared: 200 } as const;

const CONTROL = `"use typeshade";
export function scale(xs: array<f32>, out: array<f32>, k: f32): void {
  for (let i = 0; i < xs.length; i++) {
    out[i] = xs[i] * k + 1.;
  }
}
`;

/** Kernels in the shapes the WebGL2 tier runs today: integer and bit arithmetic, a struct and a
 *  vector read, scalar and vector uniforms, a strided loop, two loops in order, a skipped
 *  iteration, and an emulated double inside the loop, in a parameter, in an array read and in a
 *  closure that reads both, with the low word of each in the result, so a call that binds no
 *  `_fp64` guard or loses a word differs. The generated corpus mostly reduces or scatters, which
 *  change 0172 adds. */
const MAPS = `"use typeshade";
class P {
  a: f32;
  b: u32;
}
export function addi(xs: array<i32>, out: array<i32>, k: i32): void {
  for (let i = 0; i < xs.length; i++) {
    out[i] = xs[i] * 3 + k;
  }
}
export function bits(xs: array<u32>, ys: array<u32>, out: array<u32>): void {
  for (let i = 0; i < xs.length; i++) {
    out[i] = (xs[i] ^ ys[i]) + (xs[i] >> 1);
  }
}
export function fromStruct(ps: array<P>, out: array<f32>): void {
  for (let i = 0; i < ps.length; i++) {
    out[i] = ps[i].a * f32(ps[i].b);
  }
}
export function fromVec(vs: array<vec4>, out: array<f32>, w: vec4): void {
  for (let i = 0; i < vs.length; i++) {
    out[i] = dot(vs[i], w);
  }
}
export function strided(xs: array<f32>, out: array<f32>): void {
  for (let i = 1; i < xs.length; i += 2) {
    out[i] = xs[i] - xs[i - 1];
  }
}
export function twoLoops(xs: array<f32>, a: array<f32>, b: array<f32>): void {
  for (let i = 0; i < xs.length; i++) {
    a[i] = xs[i] + 1.;
  }
  for (let i = 0; i < xs.length; i++) {
    b[i] = a[i] * 2.;
  }
}
export function skip(xs: array<f32>, out: array<f32>): void {
  for (let i = 0; i < xs.length; i++) {
    if (xs[i] < 0.) {
      continue;
    }
    out[i] = xs[i] / 2.;
  }
}
function low(x: f64): f32 {
  return f32((x - floor(x * 2.) / 2.) * 1073741824.);
}
export function doubleInside(xs: array<f32>, out: array<f32>, k: f32): void {
  for (let i = 0; i < xs.length; i++) {
    const wide = f64(xs[i]) + f64(k) / 1073741824.;
    out[i] = f32((wide - f64(xs[i])) * 1073741824.) + xs[i];
  }
}
export function doubleParam(xs: array<f32>, out: array<f32>, by: f64, at: vec2f64): void {
  for (let i = 0; i < xs.length; i++) {
    out[i] = low(by) + low(at.x) * 32. + low(at.y) * 1024. + f32(by) * xs[i];
  }
}
export function doubleRead(xs: array<f64>, vs: array<vec3f64>, out: array<f32>): void {
  for (let i = 0; i < xs.length; i++) {
    out[i] = low(xs[i]) + low(vs[i].x) * 32. + low(vs[i].z) * 1024. + f32(vs[i].y);
  }
}
export function doubleClosure(xs: array<f64>, out: array<f32>, by: f64): void {
  for (let i: u32 = 0; i < xs.length; i++) {
    const at = (k: u32): f64 => xs[k] + by;
    out[i] = low(at(i)) + low(at(i / 2)) * 32. + f32(at(i / 3));
  }
}
`;

type Scalar = 'f32' | 'i32' | 'u32';

/** One call: its job for the page, and the values the oracle wrote in `f32` and in `f64`. */
interface Case {
  readonly job: KernelJob;
  readonly outScalars: ReadonlyMap<string, Scalar>;
  readonly want: ReadonlyMap<string, readonly number[]>;
  readonly exact: ReadonlyMap<string, readonly number[]>;
}

function valueOf(
  t: ShaderType,
  structs: ReadonlyMap<string, StructDecl>,
  rnd: () => number,
): CpuValue {
  if (t.kind === 'scalar') {
    if (t.scalar === 'f32') return (Math.floor(rnd() * 33) - 16) / 2;
    if (t.scalar === 'i32') return Math.floor(rnd() * 41) - 20;
    if (t.scalar === 'u32') return Math.floor(rnd() * 40);
    return (rnd() < 0.5) as unknown as CpuValue;
  }
  if (t.kind === 'f64')
    return (Math.floor(rnd() * 33) - 16) / 2 + Math.floor(rnd() * 16) / 1073741824;
  if (t.kind === 'vec' || t.kind === 'vec64') {
    const lane = t.kind === 'vec64' ? { kind: 'f64' } : { kind: 'scalar', scalar: t.elem };
    return Array.from({ length: t.n }, () =>
      valueOf(lane as ShaderType, structs, rnd),
    ) as unknown as CpuValue;
  }
  if (t.kind === 'struct') {
    const s = structs.get(t.name)!;
    return Object.fromEntries(
      s.fields.map((f) => [f.name, valueOf(f.type, structs, rnd)]),
    ) as unknown as CpuValue;
  }
  if (t.kind === 'array' && t.size !== undefined)
    return Array.from({ length: t.size }, () =>
      valueOf(t.elem, structs, rnd),
    ) as unknown as CpuValue;
  throw new Error(`gl-kernel-arm: no value for a ${t.kind}`);
}

const scalarOf = (t: ShaderType): Scalar | undefined =>
  t.kind === 'scalar' && t.scalar !== 'bool' ? (t.scalar as Scalar) : undefined;

function bitsOf(s: Scalar, xs: readonly number[]): number[] {
  if (s === 'f32') return [...new Uint32Array(new Float32Array(xs).buffer)];
  if (s === 'i32') return [...new Uint32Array(new Int32Array(xs).buffer)];
  return [...new Uint32Array(xs)];
}

/** The call of kernel `fn` of `m` with `args`, as the WebGL2 tier of `runChecked` makes it, or
 *  the reason the tier does not run it. */
function caseOf(
  m: ModuleDecl,
  fn: string,
  args: readonly CpuValue[],
  id: string,
): Case | { readonly refused: string } {
  const f = m.funcs.find((x) => x.name === fn)!;
  const proof = proveKernels(m).find((p) => p.fn === fn);
  if (proof === undefined) return { refused: 'it was not proved' };
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const params: KernelParam[] = [];
  for (const p of f.params) {
    if (p.type.kind !== 'array' || p.type.size !== undefined) continue;
    const layout = kernelArrayLayout(p.type, structs);
    if ('none' in layout) return { refused: layout.none };
    params.push({
      name: p.name,
      k: 'array',
      layout: layout as Layout & { k: 'a' },
      writes: false,
      s: '',
    } as KernelParam);
  }
  const gl = kernelGl(f, m, proof, params);
  if ('noWebgl2' in gl) return { refused: gl.noWebgl2 };
  const plan: KernelPlan | { noGpu: string } = lowerKernel(f, m, proof);
  if ('noGpu' in plan) return { refused: `no plan: ${plan.noGpu}` };
  if (plan.finish !== undefined)
    return { refused: 'it stores after its loops (the CPU tier runs the stores)' };
  if (plan.loops.some((l) => l.device !== undefined))
    return { refused: 'a range the device holds' };
  const schedule = scheduleKernelPlan(m, fn, plan, args);
  const ranges = gl.loops.map((_, j) => {
    const loop = plan.loops[j]!;
    const s = schedule.steps.find((x) => x.entry === loop.entry);
    return s === undefined
      ? { start: 0, step: loop.step, n: 0 }
      : { start: Number(s.args['_start']), step: loop.step, n: Number(s.args['_n']) };
  });
  const run = (precision: 'f32' | 'f64'): CpuValue[] => {
    const values = args.map(copy);
    compileModule(m, { precision }).fns[fn]!(...values);
    return values;
  };
  const wantValues = run('f32');
  const exactValues = run('f64');
  const lengthOf = (name: string): number =>
    (args[f.params.findIndex((p) => p.name === name)] as unknown as unknown[]).length;
  const writesPast = gl.loops.some((l: KernelGlLoop, j) => {
    const { start, step, n } = ranges[j]!;
    const last = start + step * (n - 1);
    return n > 0 && (Math.min(start, last) < 0 || Math.max(start, last) >= lengthOf(l.out));
  });
  if (writesPast)
    return { refused: 'the arguments index past an array, which the call refuses (Rule 8.22)' };
  const outs = [...new Set(gl.loops.map((l: KernelGlLoop) => l.out))];
  const outScalars = new Map(gl.loops.map((l: KernelGlLoop) => [l.out, l.outScalar] as const));
  const at = (name: string): number => f.params.findIndex((p) => p.name === name);
  const arrays: KernelArray[] = [];
  const uniforms: [string, unknown][] = [];
  f.params.forEach((p, i) => {
    const v = args[i]!;
    if (p.type.kind === 'array' && p.type.size === undefined) {
      const xs = v as unknown as readonly CpuValue[];
      const elem = p.type.elem;
      const s = scalarOf(elem);
      const lane = elem.kind === 'vec' && elem.elem !== 'bool' ? (elem.elem as Scalar) : undefined;
      if (elem.kind === 'f64' || elem.kind === 'vec64')
        arrays.push({ name: p.name, doubles: (xs as unknown as number[][]).flat() });
      else
        arrays.push(
          s !== undefined
            ? { name: p.name, scalar: s, bits: bitsOf(s, xs as readonly number[]) }
            : lane !== undefined
              ? {
                  name: p.name,
                  scalar: lane,
                  bits: bitsOf(lane, (xs as unknown as number[][]).flat()),
                }
              : { name: p.name, value: v },
        );
      uniforms.push([p.name, xs.length]);
    } else uniforms.push([p.name, v]);
  });
  return {
    job: { id, loops: gl.loops, ranges, arrays, uniforms, outs },
    outScalars,
    want: new Map(outs.map((o) => [o, wantValues[at(o)] as unknown as number[]])),
    exact: new Map(outs.map((o) => [o, exactValues[at(o)] as unknown as number[]])),
  };
}

/** The first element the page wrote that differs from the oracle, or `undefined`. */
function difference(
  k: Case,
  r: KernelResult | undefined,
  tally: { compared: number },
): string | undefined {
  if (r === undefined) return 'the page returned no result';
  if (r.error !== undefined) return r.error;
  for (const [name, want] of k.want) {
    const s = k.outScalars.get(name)!;
    const exact = k.exact.get(name)!;
    const wantBits = bitsOf(s, want);
    const got = r.outs?.[name];
    if (got === undefined || got.length !== want.length)
      return `${name}: ${String(got?.length)} words, want ${String(want.length)}`;
    for (let i = 0; i < want.length; i++) {
      if (
        s === 'f32' &&
        Math.fround(exact[i]!) !== want[i] &&
        !(Number.isNaN(exact[i]) && Number.isNaN(want[i]))
      )
        continue;
      tally.compared++;
      if (got[i] !== wantBits[i])
        return `${name}[${String(i)}]: oracle ${String(want[i])} (0x${wantBits[i]!.toString(16)}), webgl2 0x${got[i]!.toString(16)}`;
    }
  }
  return undefined;
}

/** Run the arm on `page`; the number of failures. */
export async function glKernelArm(page: Page): Promise<number> {
  const built = await bunBuild({
    entrypoints: [join(import.meta.dirname, 'gl-kernel-page.ts')],
    target: 'browser',
    format: 'esm',
  });
  if (!built.success)
    throw new Error(`the WebGL2 kernel page did not build: ${built.logs.map(String).join('\n')}`);
  await page.addScriptTag({ content: built.outputs[0]!.text, type: 'module' });
  const runOnPage = (jobs: KernelJob[]): Promise<{ renderer: string; results: KernelResult[] }> =>
    page.evaluate(
      (j) =>
        (
          globalThis as unknown as {
            __runKernels: (j: unknown) => { renderer: string; results: KernelResult[] };
          }
        ).__runKernels(j),
      jobs,
    );

  let failures = 0;
  const fail = (line: string): void => {
    failures++;
    console.error(`FAIL  ${line}`);
  };

  // The control and its instrument.
  const control = compile(CONTROL, { fileName: 'gl-kernel-control.shade.ts' }).module;
  const xs = Array.from({ length: 300 }, (_, i) => (i % 17) / 4);
  const controlArgs: CpuValue[] = [xs, new Array(300).fill(0), 3] as unknown as CpuValue[];
  const controlCase = caseOf(control, 'scale', controlArgs, 'control');
  if ('refused' in controlCase)
    throw new Error(`gl-kernel-arm: the control is refused: ${controlCase.refused}`);
  const wrongJob: KernelJob = {
    ...controlCase.job,
    id: 'control, k changed on the page',
    uniforms: controlCase.job.uniforms.map(([n, v]) => [n, n === 'k' ? 4 : v] as const),
  };

  const dirtyJob: KernelJob = {
    ...controlCase.job,
    id: 'control, state left set by the host',
    dirty: true,
  };
  const longXs = Array.from({ length: 5000 }, (_, i) => (i % 17) / 4);
  const longArgs = [longXs, new Array(5000).fill(0), 3] as unknown as CpuValue[];
  const longCase = caseOf(control, 'scale', longArgs, 'control long');
  if ('refused' in longCase)
    throw new Error(`gl-kernel-arm: the long control is refused: ${longCase.refused}`);
  const longDirtyJob: KernelJob = {
    ...longCase.job,
    id: 'control of 5000 elements, state left set by the host',
    dirty: true,
  };

  const cases: Case[] = [];
  const refused = new Map<string, number>();
  let kernels = 0;
  const reason = (why: string): string =>
    why.replace(/"[^"]*"/g, '"…"').replace(/loop \d+/g, 'loop N');
  /** Each call of kernel `fn` of `m` at each length; whether the tier ran it. */
  const calls = (id: string, m: ModuleDecl, fn: string, scatter: ReadonlySet<string>): boolean => {
    const f = m.funcs.find((x) => x.name === fn)!;
    const structs = new Map(m.structs.map((s) => [s.name, s]));
    for (const n of LENGTHS) {
      const rnd = mulberry32(id.length * 7919 + n);
      let k: Case | { readonly refused: string };
      try {
        const args = f.params.map((p) => {
          if (p.type.kind === 'array' && p.type.size === undefined) {
            const elem = p.type.elem;
            return Array.from({ length: scatter.has(p.name) ? SCATTER_LENGTH : n }, () =>
              valueOf(elem, structs, rnd),
            ) as unknown as CpuValue;
          }
          return valueOf(p.type, structs, rnd);
        });
        k = caseOf(m, fn, args, `${id} at ${String(n)}`);
      } catch (e) {
        k = {
          refused: `the arm cannot build its arguments: ${e instanceof Error ? e.message : String(e)}`,
        };
      }
      if ('refused' in k) {
        if (n === LENGTHS[0])
          refused.set(reason(k.refused), (refused.get(reason(k.refused)) ?? 0) + 1);
        return false;
      }
      cases.push(k);
    }
    kernels++;
    return true;
  };
  const maps = compile(MAPS, { fileName: 'gl-kernel-maps.shade.ts' });
  if (maps.diagnostics.some((d) => d.category === 'error'))
    throw new Error(
      `gl-kernel-arm: the map kernels do not compile: ${maps.diagnostics[0]!.message}`,
    );
  const mapNames = [...MAPS.matchAll(/^export function (\w+)/gm)].map((x) => x[1]!);
  const mapsRun = mapNames.filter((fn) => calls(`maps/${fn}`, maps.module, fn, new Set()));
  const closures = kernelClosureModule();
  for (const fn of KERNEL_CLOSURES)
    if (!calls(`closures/${fn}`, closures, fn, new Set()))
      fail(`the WebGL2 tier refused the closure kernel ${fn}, which it must run`);
  for (const file of CORPUS_FILES) {
    const r = compile(readFileSync(join('examples', file), 'utf8'), { fileName: file });
    if (r.diagnostics.some((d) => d.category === 'error')) continue;
    for (const proof of proveKernels(r.module))
      calls(`${file}#${proof.fn}`, r.module, proof.fn, new Set());
  }
  for (let seed = 1; seed <= SEEDS; seed++) {
    const c = generateKernelModule(seed, { exact: true });
    calls(
      `seed ${String(seed)}`,
      c.module,
      c.kernel,
      new Set(c.arrays.filter((a) => a.role === 'scatter').map((a) => a.name)),
    );
  }
  if (mapsRun.length !== mapNames.length)
    fail(
      `the map kernels the WebGL2 tier must run: ${mapNames.filter((n) => !mapsRun.includes(n)).join(', ')} refused`,
    );

  const { renderer, results } = await runOnPage([
    controlCase.job,
    wrongJob,
    dirtyJob,
    longDirtyJob,
    ...cases.map((k) => k.job),
  ]);
  console.log(`webgl2 kernel differential: WebGL2 renderer ${renderer}`);
  const byId = new Map(results.map((r) => [r.id, r]));
  const tally = { compared: 0 };

  const controlDiff = difference(controlCase, byId.get('control'), tally);
  if (controlDiff !== undefined)
    fail(`the control kernel did not match the oracle: ${controlDiff}`);
  else console.log('instrument: the control kernel matched the oracle');
  const wrongDiff = difference(controlCase, byId.get(wrongJob.id), { compared: 0 });
  if (wrongDiff === undefined)
    fail('instrument: the control run with k changed on the page matched the oracle');
  else
    console.log(
      `instrument: the control run with k changed on the page was REPORTED (${wrongDiff.slice(0, 100)})`,
    );

  const dirtyDiff = difference(controlCase, byId.get(dirtyJob.id), { compared: 0 });
  if (dirtyDiff !== undefined)
    fail(`the control kernel did not match the oracle with host state left set: ${dirtyDiff}`);
  else console.log('instrument: the control kernel matched the oracle with host state left set');
  const longDiff = difference(longCase, byId.get(longDirtyJob.id), { compared: 0 });
  if (longDiff !== undefined)
    fail(`the control of 5000 elements did not match with host state left set: ${longDiff}`);
  else
    console.log(
      'instrument: the control of 5000 elements matched the oracle with host state left set',
    );

  for (const k of cases) {
    const diff = difference(k, byId.get(k.job.id), tally);
    if (diff !== undefined) fail(`${k.job.id}: ${diff}`);
  }
  if (kernels < FLOORS.kernels)
    fail(
      `the corpus reaches ${String(kernels)} kernels the WebGL2 tier runs, under the floor of ${String(FLOORS.kernels)}`,
    );
  if (tally.compared < FLOORS.compared)
    fail(
      `the arm compared ${String(tally.compared)} values, under the floor of ${String(FLOORS.compared)}`,
    );
  const reasons = [...refused]
    .sort((a, b) => b[1] - a[1])
    .map(([why, n]) => `${String(n)} × ${why}`)
    .join('; ');
  console.log(
    `webgl2 kernel differential: ${String(kernels)} kernel functions run on WebGL2 (the map kernels, the examples' and the generated seeds') (${String(cases.length)} calls), ${String(tally.compared)} values bit for bit against the f32 oracle · refused by the tier (change 0172's work): ${reasons || 'none'} · failures: ${String(failures)}`,
  );
  return failures;
}
