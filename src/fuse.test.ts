// The fuse scope (change 0058, steps 2 to 5): a body that makes kernel calls over `Resident`
// arrays, a plan that runs them as one unit in the kernel queue, and a report of what the plan
// did. Node has no WebGPU, so the calls run on the CPU tier, where `dispatches` and `submissions`
// are zero, and the WebGPU half runs on a recording fake device: one `queue.submit` for the whole
// scope, the dispatches in the order the calls were made, and a submission of its own for each
// step that must see what the batch wrote: a call on the CPU tier. A module built with
// `typeshade({ fuse: true })` has the facts the planner fuses a chain by: the groups it makes, the
// reason of each call that stands apart, the entry built for a group and cached for its shape, and
// the limit of the device are read here on the recording device, the planner alone is
// `src/core/fuse-group.test.ts`, and the fused module against the calls run apart is
// `src/core/fuse-entry.test.ts`. The scratch arrays of step 4 are read here on the same device:
// which buffers the device was asked for and which of them it was asked to destroy, what the
// arrays held when the dispatch was submitted, and the refusals. A reduction as the last call of a
// group (step 5) is read on the same device: the dispatches of its loop and of each fold level,
// the module they share, the one submission they share with the rest of the plan, the device
// buffer of partials the levels share, the uniform of each level, and the copy of the folded slot
// that the submission carries (the follow-up of D7). The fake device reads back zeros unless a
// test gives it bytes to map, so a sum is held to its shape and its counts here, to the bytes it
// is given in a test that gives some, and to its value on the CPU tier. A real device,
// SwiftShader, is `journeys/loop-fuse` and `journeys/mnist/bench-submissions.mjs`.
//
// Verifies: Rule 8.24, Rule 11.8, Rule 11.13 (docs/language-design.md; traced in reqs/).

import { afterAll, afterEach, describe, expect, it, vi } from 'bun:test';
import { mock } from 'bun:test';
import * as glContextModule from './core/gl-context.js';
import * as glComputeModule from './core/gl-compute.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from './compiler/ts/host-face.js';
import * as root from './index.js';
import * as runtime from './runtime.js';
import { fuse, type FuseReport, type FuseScope } from './fuse.js';
import { buildPlan, ScratchState } from './core/fuse-plan.js';
import { configure, kernelQueue, residentState } from './core/resident.js';
import { fuseSlot } from './core/fuse-scope.js';
import { fusedFor } from './core/fuse-entry.js';
import { fp64Source } from './core/fuse-f64.js';
import { FP64_PASSES } from './core/passes/fp64-passes.js';
import type { Resident } from './core/resident.js';
import type { Buffer } from './runtime/resource.js';
import type { f32, i32, vec4f } from './runtime/host-types.js';
import {
  bindCacheStats,
  DispatchBatch,
  gpuDevice,
  pendingClears,
  type ComputeEntry,
  type EntryBinding,
  type GpuDevice,
} from './core/host-entry.js';
import type { KernelFace } from './core/host-kernel.js';
import { array } from './runtime.js';

// The WebGL2 context of the call layer is the one thing a test cannot make in Node. A test that
// reads the WebGL2 tier of a report sets `webgl.context` to a stand-in for its length; every other
// test sees what Node has, no context.
const webgl = { context: null as unknown };
const glContextReal = { ...glContextModule };
mock.module('./core/gl-context.js', () => ({
  ...glContextReal,
  glContext: () => webgl.context,
}));

// The pass program of an entry on WebGL2 reads back through a fence that a stand-in context cannot
// signal. A test of an entry on that tier replaces `runGlCompute` with a count of its passes.
const glCompute = {
  run: null as null | ((...a: unknown[]) => Promise<{ passes: number }>),
};
const glComputeReal = { ...glComputeModule };
mock.module('./core/gl-compute.js', () => {
  return {
    ...glComputeReal,
    runGlCompute: (...a: Parameters<typeof glComputeReal.runGlCompute>) =>
      glCompute.run === null ? glComputeReal.runGlCompute(...a) : glCompute.run(...a),
  };
});

const RUNTIME = resolve(__dirname, 'runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
afterEach(() => configure({ runtime: null }));

const OPS = `"use typeshade";
export function add(out: array<f32>, a: array<f32>, b: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function mul(out: array<f32>, a: array<f32>, b: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] * b[i];
  }
}
export function relu(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = max(x[i], 0.);
  }
}
export function bump(xs: array<f32>) {
  for (let i: u32 = 0; i < xs.length; i++) {
    xs[i] = xs[i] + 1.;
  }
}
export function twice(xs: array<f32>) {
  for (let i: u32 = 0; i < xs.length; i++) {
    xs[i] = xs[i] * 2.;
  }
}
export function fillTo(out: array<f32>, n: u32) {
  for (let i: u32 = 0; i < n; i++) {
    out[i] = 1.;
  }
}
export function total(xs: array<f32>): f32 {
  let s = 0.;
  for (const x of xs) {
    s += x;
  }
  return s;
}
export function spread(xs: array<f32>): vec2 {
  let sum = 0.;
  let top = -1e30;
  for (let i: u32 = 0; i < xs.length; i++) {
    sum += xs[i];
    top = max(top, xs[i]);
  }
  return vec2(sum, top);
}
export function prefix(out: array<f32>) {
  for (let i: u32 = 1; i < out.length; i++) {
    out[i] = out[i] + out[i - 1];
  }
}
export function pairsum(out: array<f32>, t: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = t[i] + t[i ^ 1];
  }
}
export function sized(out: array<f32>, x: array<f32>): u32 {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = x[i] * 2.;
  }
  return out.length;
}
@workgroup_size([128]) export function triple128(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = x[i] * 3.;
  }
}
export function doubleTotal(out: array<f32>, xs: array<f32>): f32 {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = xs[i] * 2.;
  }
  let s = 0.;
  for (const x of out) {
    s += x;
  }
  return s;
}
export function lenscale(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = x[i] * f32(x.length);
  }
}
export function iadd(out: array<i32>, a: array<i32>, b: array<i32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function uadd(out: array<u32>, a: array<u32>, b: array<u32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
declare const sink: storage<array<f32>, "read_write">;
@compute([64]) export function fill(gid: builtin<"global_invocation_id">) {
  if (gid.x >= sink.length) {
    return;
  }
  sink[gid.x] = 1.;
}
interface Color {
  color: location<0, vec4>;
}
@fragment export function shade(p: builtin<"position">): Color {
  return { color: vec4(p.x, p.y, 0., 1.) };
}
declare const data: storage<array<f32>>;
@fragment export function show(p: builtin<"position">): vec4 {
  return vec4(data[u32(p.x)], 0., 0., 1.);
}
@compute([64]) export function copyData(gid: builtin<"global_invocation_id">) {
  if (gid.x >= sink.length) {
    return;
  }
  sink[gid.x] = data[gid.x] + 1.;
}
`;

type Call = (...a: unknown[]) => Promise<unknown>;
type Ops = Record<
  | 'add'
  | 'mul'
  | 'relu'
  | 'bump'
  | 'twice'
  | 'fillTo'
  | 'total'
  | 'spread'
  | 'prefix'
  | 'pairsum'
  | 'sized'
  | 'triple128'
  | 'doubleTotal'
  | 'lenscale'
  | 'iadd'
  | 'uadd'
  | 'fill'
  | 'copyData'
  | 'shade'
  | 'show',
  Call
>;

const generated = hostFace(OPS, { fileName: '/app/ops.shade.ts', runtime: RUNTIME, fuse: false });
expect(generated.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
/** The same module built with `typeshade({ fuse: true })`: each kernel function's face carries the
 *  facts of its loop and its loop IR, which the planner fuses a chain of calls from. */
const generatedForFusion = hostFace(OPS, {
  fileName: '/app/ops.shade.ts',
  runtime: RUNTIME,
  fuse: true,
});
expect(generatedForFusion.diagnostics.filter((d) => d.category === 'error')).toEqual([]);

/** A generated module, loaded: its calls go through `runtime/host/runtime.ts`. */
async function loadCode(code: string, name = 'ops'): Promise<Ops> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-fuse-'));
  dirs.push(dir);
  const file = join(dir, `${name}.shade.mjs`);
  writeFileSync(file, code);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Ops;
}

/** The generated module of `OPS`, loaded. */
const load = (): Promise<Ops> => loadCode(generated.code!);

/** The generated module of `OPS` built for fusion, loaded. */
const loadFused = (): Promise<Ops> => loadCode(generatedForFusion.code!);

/** The kernel face of a function of `OPS`, as the generated module carries it. */
function faceOf(name: string): KernelFace {
  const e = generated.exports!.find((x) => x.name === name);
  if (e?.kind !== 'kernel') throw new Error(`${name} is ${e?.kind}`);
  return e.face;
}

const floats = (...xs: number[]): Float32Array => Float32Array.of(...xs);
const live = (...xs: number[]): Buffer<f32> => array(floats(...xs));
const zeros = (n: number): Buffer<f32> => array(new Float32Array(n));
/** A call on a Buffer is checked at the call (change 0138, R2; Amendment A10, Q-I): a refusal
 *  throws there. `attempt` gives it as a rejection, as a call with plain data gives it. */
const attempt = (f: () => unknown): Promise<unknown> => (async () => f())();
/** Wait for a call and for every call recorded before it: a call on a Buffer returns at once, and
 *  runs when it is submitted (change 0138, R2). */
const done = async (call: unknown): Promise<void> => {
  await call;
  await kernelQueue.idle();
};

describe('the plan record', () => {
  it('names each call, its loops and the residents it reads and writes, and what depends on what', () => {
    const [t, u, out, a, c] = [zeros(3), zeros(3), zeros(3), live(1, 2, 3), live(4, 5, 6)];
    const host = floats(1, 1, 1);
    const plan = buildPlan([
      { k: faceOf('add'), args: [t, a, host] },
      { k: faceOf('mul'), args: [u, t, c] },
      { k: faceOf('relu'), args: [out, u] },
      { k: faceOf('add'), args: [t, out, a] },
    ]);
    // The residents, in the order the calls first reach them; a host array is none of them.
    expect<unknown>(plan.residents).toEqual([t, a, u, c, out].map((r) => residentState(r)));
    expect(plan.calls).toEqual([
      { name: 'add', loops: ['add_loop0'], reads: [1], writes: [0] },
      { name: 'mul', loops: ['mul_loop0'], reads: [0, 3], writes: [2] },
      { name: 'relu', loops: ['relu_loop0'], reads: [2], writes: [4] },
      { name: 'add', loops: ['add_loop0'], reads: [4, 1], writes: [0] },
    ]);
    expect(plan.dependencies).toEqual([
      { from: 0, to: 1, resident: 0, kind: 'read-after-write' },
      { from: 1, to: 2, resident: 2, kind: 'read-after-write' },
      { from: 2, to: 3, resident: 4, kind: 'read-after-write' },
      // `t` was written by call 0, and call 3 writes it again.
      { from: 0, to: 3, resident: 0, kind: 'write-after-write' },
    ]);
  });

  it('puts every call in a group of its own, with a barrier before each call after the first', () => {
    const [x, y] = [zeros(2), zeros(2)];
    const plan = buildPlan([
      { k: faceOf('bump'), args: [x] },
      { k: faceOf('twice'), args: [y] },
      { k: faceOf('bump'), args: [x] },
    ]);
    expect(plan.groups).toEqual([
      { calls: [0], fused: false },
      { calls: [1], fused: false },
      { calls: [2], fused: false },
    ]);
    expect(plan.barriers).toEqual([1, 2]);
    // No call reads or writes what another wrote, but call 2 writes what call 0 did.
    expect(plan.dependencies).toEqual([{ from: 0, to: 2, resident: 0, kind: 'write-after-write' }]);
  });

  it('takes the last writer as the one a call depends on, and has nothing for a read of a read', () => {
    const [x, y, z] = [zeros(2), live(1, 2), zeros(2)];
    const plan = buildPlan([
      { k: faceOf('relu'), args: [x, y] },
      { k: faceOf('relu'), args: [z, y] },
      { k: faceOf('bump'), args: [x] },
      { k: faceOf('bump'), args: [x] },
      { k: faceOf('relu'), args: [z, x] },
    ]);
    expect(plan.dependencies).toEqual([
      { from: 0, to: 2, resident: 0, kind: 'write-after-write' },
      { from: 2, to: 3, resident: 0, kind: 'write-after-write' },
      { from: 3, to: 4, resident: 0, kind: 'read-after-write' },
      { from: 1, to: 4, resident: 2, kind: 'write-after-write' },
    ]);
  });

  it('is empty for no calls', () => {
    expect(buildPlan([])).toEqual({
      calls: [],
      residents: [],
      dependencies: [],
      groups: [],
      barriers: [],
    });
  });
});

describe('a fuse scope on the CPU tier (Node has no WebGPU)', () => {
  it('runs a chain and reports it: one group a call, nothing dispatched or submitted', async () => {
    const m = await load();
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, -2, 3, -4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    expect(await out.read()).toEqual(floats(4, 0, 8, 0));
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'cpu',
      dispatches: 0,
      submissions: 0,
      groups: [
        { calls: ['add'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['mul'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['relu'], fused: false, tier: 'cpu', dispatches: 0 },
      ],
    } satisfies FuseReport);
  });

  it('records a call and does not run it: it reads its arguments when the plan runs', async () => {
    const m = await load();
    const out = zeros(3);
    const host = floats(1, 2, 3);
    let recorded = -1;
    const done = fuse((scope) => {
      void m.add(out, host, live(10, 10, 10));
      recorded = scope.recorded;
    });
    // The body has returned, and the plan has not run: a host array still changes the sum.
    host[0] = 100;
    await done;
    expect(recorded).toBe(1);
    expect(await out.read()).toEqual(floats(110, 12, 13));
  });

  it('counts the calls the body has recorded', async () => {
    const m = await load();
    const x = live(1);
    const counts: number[] = [];
    await fuse((scope) => {
      counts.push(scope.recorded);
      void m.bump(x);
      counts.push(scope.recorded);
      void m.bump(x);
      counts.push(scope.recorded);
    });
    expect(counts).toEqual([0, 1, 2]);
  });

  it('runs at the place the scope holds: after the calls made before it, before the calls made after', async () => {
    const m = await load();
    const x = live(1, 2);
    // ((x + 1) * 2) + 1, and in no other order.
    void m.bump(x);
    const scoped = fuse(() => {
      void m.twice(x);
    });
    void m.bump(x);
    await scoped;
    expect(await x.read()).toEqual(floats(5, 7));
  });

  it.each([
    ['read()', 'a read of a Buffer', (x: Buffer<f32>) => void x.read()],
    ['set()', 'a set of a Buffer', (x: Buffer<f32>) => x.set(floats(9, 9))],
    ['dispose()', 'the dispose of a Buffer', (x: Buffer<f32>) => x.dispose()],
  ])(
    'refuses %s of a Buffer inside the body, which would run before the calls recorded earlier',
    async (call, what, use) => {
      const m = await load();
      const x = live(1, 2);
      await expect(
        fuse(() => {
          void m.bump(x);
          use(x);
        }),
      ).rejects.toThrow(
        new TypeError(
          `${call}: ${what} cannot run inside fuse(), which records kernel calls only. Call it outside fuse().`,
        ),
      );
      // The call recorded before it did not run, the queue is free, and the handle is whole.
      expect(kernelQueue.pending).toBe(0);
      expect(await x.read()).toEqual(floats(1, 2));
      // Outside a scope the same use is what it was.
      x.set(floats(3, 4));
      expect(await x.read()).toEqual(floats(3, 4));
    },
  );

  it('refuses any other use of the kernel queue inside the body', async () => {
    const m = await load();
    const x = live(1, 2);
    const refusal = (what: string) =>
      new TypeError(
        `the kernel queue: ${what} cannot run inside fuse(), which records kernel calls only. Call it outside fuse().`,
      );
    await expect(
      fuse(() => {
        void m.bump(x);
        void kernelQueue.run(async () => undefined);
      }),
    ).rejects.toThrow(refusal('a call that joins it'));
    await expect(fuse(() => void kernelQueue.idle())).rejects.toThrow(
      refusal('a call that waits on it'),
    );
    await expect(fuse(() => kernelQueue.whenIdle(() => undefined))).rejects.toThrow(
      refusal('a call that waits on it'),
    );
    expect(kernelQueue.pending).toBe(0);
    expect(await x.read()).toEqual(floats(1, 2));
  });

  it('takes the scope as one item in the queue, at the place fuse was called', async () => {
    const m = await load();
    const x = live(1, 2);
    // ((x + 1) * 2) + 1: a call made before, the scope, and a call made after, in that order,
    // however the promises are awaited.
    void m.bump(x);
    const scoped = fuse(() => {
      void m.twice(x);
    });
    const read = x.read();
    void m.bump(x);
    await scoped;
    // The read was made after the scope and before the last call.
    expect(await read).toEqual(floats(4, 6));
    expect(await x.read()).toEqual(floats(5, 7));
  });

  it('resolves each recorded call to what the call resolves to, once the plan has run', async () => {
    const m = await load();
    const x = live(1, 2, 3);
    let sum: Promise<unknown> | undefined;
    let bumped: Promise<unknown> | undefined;
    await fuse(() => {
      bumped = m.bump(x);
      sum = m.total(x);
    });
    await expect(bumped).resolves.toBeUndefined();
    await expect(sum).resolves.toBe(9);
  });

  it('runs a function that runs on the CPU, and a reduction, in the plan', async () => {
    const m = await load();
    const x = live(1, 1, 1, 1);
    const report = await fuse(() => {
      void m.prefix(x);
      void m.total(x);
    });
    expect(await x.read()).toEqual(floats(1, 2, 3, 4));
    expect(report.groups.map((g) => g.calls)).toEqual([['prefix'], ['total']]);
  });

  it('takes a body that returns the promise of a call, as an expression body does', async () => {
    const m = await load();
    const x = live(1, 2);
    await expect(fuse(() => m.bump(x))).resolves.toMatchObject({ groups: [{ calls: ['bump'] }] });
    expect(await x.read()).toEqual(floats(2, 3));
  });

  it('reports an empty scope as the CPU tier with nothing in it', async () => {
    await expect(fuse(() => {})).resolves.toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'cpu',
      dispatches: 0,
      submissions: 0,
      groups: [],
    });
  });

  it('runs one plan for a nested fuse, and returns the scope around it its report', async () => {
    const m = await load();
    const x = live(1, 2);
    let inner: Promise<FuseReport> | undefined;
    const outer = fuse(() => {
      void m.bump(x);
      inner = fuse((scope) => {
        void m.twice(x);
        expect(scope.recorded).toBe(2);
      });
      void m.bump(x);
    });
    const report = await outer;
    expect(await inner).toBe(report);
    expect(report.groups.map((g) => g.calls)).toEqual([['bump'], ['twice'], ['bump']]);
    expect(await x.read()).toEqual(floats(5, 7));
  });

  it('fails the scope that holds a nested body which throws', async () => {
    const m = await load();
    const x = live(1, 2);
    await expect(
      fuse(() => {
        void m.bump(x);
        fuse(() => {
          throw new Error('inner');
        });
      }),
    ).rejects.toThrow('inner');
    expect(await x.read()).toEqual(floats(1, 2));
  });

  it('refuses an async body, as a TypeError and before it runs', async () => {
    let ran = false;
    await expect(
      fuse(async () => {
        ran = true;
      }),
    ).rejects.toThrow(
      new TypeError(
        'fuse(): the body is synchronous, and this one is not. A call made after an await runs outside the scope. Remove async, and await the promise that fuse() returns.',
      ),
    );
    expect(ran).toBe(false);
    // A body that is async in effect: a promise that is none of the scope's.
    await expect(fuse(() => Promise.resolve() as never)).rejects.toThrow(/the body is synchronous/);
    await expect(fuse(1 as never)).rejects.toThrow(
      new TypeError('fuse(): takes the body of the scope as a function; got number 1.'),
    );
  });

  it('refuses an async body nested in a scope, and leaves the slot free', async () => {
    const m = await load();
    const x = live(1);
    await expect(
      fuse(() => {
        void m.bump(x);
        void fuse(async () => {});
      }),
    ).rejects.toThrow(/the body is synchronous/);
    // Nothing recorded ran, and a call outside any scope runs.
    expect(await x.read()).toEqual(floats(1));
    await m.bump(x);
    expect(await x.read()).toEqual(floats(2));
  });

  it('refuses a call that writes a host array, naming the call and the parameter', async () => {
    const m = await load();
    const x = live(1, 2);
    await expect(
      fuse(() => {
        void m.bump(x);
        void m.twice(floats(1, 2));
      }),
    ).rejects.toThrow(
      new TypeError(
        'twice(): parameter "xs" is a Float32Array, and a call inside fuse() writes only a Buffer. fuse() reads nothing back. Pass array(...), or call twice() outside fuse().',
      ),
    );
    // The call recorded before it did not run.
    expect(await x.read()).toEqual(floats(1, 2));
  });

  it('refuses a call with the wrong number of arguments', async () => {
    const m = await load();
    await expect(
      fuse(() => {
        void m.relu(live(1));
      }),
    ).rejects.toThrow(new TypeError('relu() takes 2 arguments; got 1.'));
  });

  it('records a call that reads a host array', async () => {
    const m = await load();
    const out = zeros(2);
    await fuse(() => {
      void m.relu(out, floats(-1, 5));
    });
    expect(await out.read()).toEqual(floats(0, 5));
  });

  it('refuses a draw, naming the call, and records an entry call that takes Residents (change 0069)', async () => {
    const m = await load();
    const sink = zeros(4);
    await expect(
      fuse(() => {
        void m.shade({}, {});
      }),
    ).rejects.toThrow(
      new TypeError(
        'shade(): a draw cannot run inside fuse(), which records kernel calls only. Call it outside fuse().',
      ),
    );
    // In the body the entry call is recorded, and the plan runs it on the CPU tier.
    const report = await fuse(() => {
      void m.fill({ sink }, 1);
    });
    expect(await sink.read()).toEqual(floats(1, 1, 1, 1));
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'cpu',
      dispatches: 0,
      submissions: 0,
      groups: [{ calls: ['fill'], fused: false, tier: 'cpu', dispatches: 0 }],
    });
    // Outside a scope the entry call is what it was.
    await m.fill({ sink }, 1);
    expect(await sink.read()).toEqual(floats(1, 1, 1, 1));
  });

  it('leaves nothing to run when the body throws, and frees its place in the queue', async () => {
    const m = await load();
    const x = live(1, 2);
    let call: Promise<unknown> | undefined;
    await expect(
      fuse(() => {
        call = m.bump(x);
        throw new Error('the body failed');
      }),
    ).rejects.toThrow('the body failed');
    await expect(call).rejects.toThrow('the body failed');
    expect(kernelQueue.pending).toBe(0);
    // A read and a call after it neither wait for nor see the scope.
    expect(await x.read()).toEqual(floats(1, 2));
    await m.twice(x);
    expect(await x.read()).toEqual(floats(2, 4));
  });

  it('checks every call before any runs, and keeps the error on what the calls write', async () => {
    const m = await load();
    const [a, short, out] = [live(1, 2, 3, 4), zeros(2), zeros(4)];
    // `fillTo` writes 4 elements of `short`, which holds 2.
    const failed = fuse(() => {
      void m.relu(out, a);
      void m.fillTo(short, 4);
    });
    const refusal =
      'fillTo(): parameter "out" holds 2 elements, and loop 1 writes it at indices 0 to 3.';
    await expect(failed).rejects.toThrow(new TypeError(refusal));
    // `relu` did not run either, and the arrays both of them write carry the error.
    expect(residentState(out)!.host).toEqual(new Float32Array(4));
    await expect(out.read()).rejects.toThrow(refusal);
    await expect(short.read()).rejects.toThrow(refusal);
    // A call that takes it is refused until set(data) gives it new values (A7, decision b; one
    // set of rules, change 0138, Amendment A10, Q-I).
    expect(() => m.relu(out, a)).toThrow(refusal);
    out.set(new Float32Array(4));
    void m.relu(out, a);
    expect(await out.read()).toEqual(floats(1, 2, 3, 4));
  });

  it('refuses one resident passed as two parameters, and runs none of the plan', async () => {
    const m = await load();
    const [x, out] = [live(1, 2), zeros(2)];
    await expect(
      fuse(() => {
        void m.bump(x);
        void m.add(out, x, x);
        void m.add(x, x, out);
      }),
    ).rejects.toThrow(new TypeError('add(): parameter "b" is the same Buffer as parameter "a".'));
    expect(residentState(x)!.error).toBeDefined();
  });

  it('keeps the error of a scope nobody awaits on what it writes, for read() to throw', async () => {
    const m = await load();
    const short = zeros(2);
    // No `.catch`, no `await`: a failed scope nobody awaits is no unhandled rejection.
    void fuse(() => {
      void m.fillTo(short, 4);
    });
    await expect(short.read()).rejects.toThrow(
      'fillTo(): parameter "out" holds 2 elements, and loop 1 writes it at indices 0 to 3.',
    );
  });

  it('leaves a call outside a scope as it was', async () => {
    const m = await load();
    const x = live(1, 2);
    await m.bump(x);
    await m.twice(x);
    expect(await x.read()).toEqual(floats(4, 6));
    await expect(m.bump(floats(1))).resolves.toBeUndefined();
  });

  it('does not export fuse from the package root or from typeshade/runtime', () => {
    expect('fuse' in root).toBe(false);
    expect('fuse' in runtime).toBe(false);
  });
});

// ─── WebGPU, on a device that records what it is given ─────────────────────────────────────────

interface FakeOptions {
  /** What `popErrorScope` resolves to: a validation error's message. */
  readonly validation?: string;
  /** With `validation`, the one pop (counting from 1) that resolves to it; every pop otherwise. */
  readonly validationAt?: number;
  /** What a shader module's compilation info reports as an error. */
  readonly compile?: string;
  /** The message of the error that making a bind group throws. */
  readonly bindGroup?: string;
  /** What the device reports as `maxStorageBuffersPerShaderStage`; none when left out. */
  readonly storageBuffers?: number;
  /** Called with each `queue.submit`, before it is recorded. */
  readonly onSubmit?: () => void;
  /** What a staging buffer of `size` bytes holds when it is mapped; zeros when left out. */
  readonly mapped?: (size: number) => ArrayBuffer;
  /** Offer `createComputePipelineAsync`, as a browser's device does; a test double without it
   *  gets the synchronous `createComputePipeline`. Each creation is recorded as a command. */
  readonly asyncPipelines?: boolean;
  /** The device reports and grants `timestamp-query` (change 0066). */
  readonly timestamps?: boolean;
  /** `createQuerySet` throws. */
  readonly noQuerySet?: boolean;
  /** Mapping a staging buffer that holds timestamps rejects. */
  readonly stampMapFails?: boolean;
}

/** A buffer the fake device was asked to make. */
interface MadeBuffer {
  readonly size: number;
  readonly usage: number;
  /** Whether `queue.writeBuffer` gave it contents. */
  written: boolean;
  /** What `queue.writeBuffer` last put in it. */
  contents?: ArrayBuffer;
  /** Whether the device was asked to destroy it. */
  destroyed: boolean;
  /** Every `queue.writeBuffer` the device was given for it, in order, with its offset. */
  writes: { at: number; bytes: ArrayBuffer }[];
  /** The timestamps a copy or a resolve put in it (change 0066), as 64-bit values. */
  timestamps?: ArrayBuffer;
}

/** `GPUBufferUsage` of the uniform buffer a batch keeps for its uniforms (`UNIFORM | COPY_DST`). */
const UNIFORM_RING = 64 | 8;
/** `GPUBufferUsage` of a Resident's buffer (`RESIDENT_USAGE` in `core/host-entry.ts`): `INDIRECT`
 *  (256) among them, for an entry call's indirect count (change 0075, D3). */
const RESIDENT_BUFFER = 256 | 128 | 64 | 32 | 16 | 8 | 4;

/** The buffers a batch made for one flush: neither a Resident's nor the uniform buffer. */
function batchMade(gpu: { readonly made: readonly MadeBuffer[] }): MadeBuffer[] {
  return gpu.made.filter((b) => b.usage !== RESIDENT_BUFFER && b.usage !== UNIFORM_RING);
}

/** `GPUBufferUsage.STORAGE`, which the specification fixes. */
const STORAGE = 128;

/** A device that makes nothing and records the commands it gets, in order. A buffer reads back
 *  as zeros. */
function fakeGpu(options: FakeOptions = {}) {
  const commands: string[] = [];
  /** The WGSL of every shader module the device was asked to make. */
  const shaders: string[] = [];
  /** How many resources each bind group the device was asked to make binds. */
  const binds: number[] = [];
  /** Every buffer the device was asked to make, in order. */
  const made: MadeBuffer[] = [];
  let pops = 0;
  /** The dynamic offsets of each bind of a group that has them, in the order the device was bound. */
  const dynamic: number[][] = [];
  /** How many `queue.writeBuffer` calls the device was given. */
  let writeCount = 0;
  /** The `timestampWrites` of each pass, as the pair of its beginning and its end index. */
  const stamped: [number, number][] = [];
  /** The `count` of each query set the device made, and how many were destroyed. */
  const querySets: { count: number; destroyed: boolean }[] = [];
  /** The buffer and the byte offset of each indirect dispatch, in order (change 0075). */
  const indirect: { record: MadeBuffer; offset: number }[] = [];
  const buffer = (size: number, usage = 0) => {
    const record: MadeBuffer = { size, usage, written: false, destroyed: false, writes: [] };
    made.push(record);
    return {
      record,
      mapAsync: async () => {
        if (options.stampMapFails && record.timestamps !== undefined)
          throw new Error('the timestamps do not map');
      },
      getMappedRange: () => options.mapped?.(size) ?? record.timestamps ?? new ArrayBuffer(size),
      unmap: () => {},
      destroy: () => {
        record.destroyed = true;
      },
    };
  };
  const pass = {
    setPipeline: () => {},
    setBindGroup: (_i: number, _g: unknown, offsets: readonly number[] = []) => {
      if (offsets.length > 0) dynamic.push([...offsets]);
    },
    dispatchWorkgroups: (x: number, y: number, z: number) =>
      commands.push(`dispatch ${x} ${y} ${z}`),
    dispatchWorkgroupsIndirect: (b: { record: MadeBuffer }, offset: number) => {
      indirect.push({ record: b.record, offset });
      commands.push(`dispatchIndirect at ${offset}`);
    },
    end: () => {},
  };
  const encoder = {
    beginComputePass: (d?: {
      timestampWrites?: { beginningOfPassWriteIndex: number; endOfPassWriteIndex: number };
    }) => {
      const w = d?.timestampWrites;
      if (w !== undefined) stamped.push([w.beginningOfPassWriteIndex, w.endOfPassWriteIndex]);
      return pass;
    },
    copyBufferToBuffer: (
      s: { record: MadeBuffer },
      offset: number,
      d: { record: MadeBuffer },
      _do: number,
      n: number,
    ) => {
      // A copy of timestamps carries them on, as the device would.
      if (s.record.timestamps !== undefined)
        d.record.timestamps = s.record.timestamps.slice(offset, offset + n);
      commands.push(`copy ${n} at ${offset}`);
    },
    // Timestamp k holds 100 * k nanoseconds, so a pass that ends at 2i + 1 and begins at 2i
    // takes 100 nanoseconds.
    resolveQuerySet: (_q: unknown, first: number, count: number, dst: { record: MadeBuffer }) => {
      const bytes = new DataView(new ArrayBuffer(8 * count));
      for (let k = 0; k < count; k++) bytes.setBigUint64(8 * k, BigInt(100 * (first + k)), true);
      dst.record.timestamps = bytes.buffer;
      commands.push(`resolve ${count}`);
    },
    finish: () => ({}),
  };
  const device = {
    createShaderModule: (d: { code: string }) => {
      shaders.push(d.code);
      return {
        getCompilationInfo: async () => ({
          messages:
            options.compile === undefined
              ? []
              : [{ type: 'error', message: options.compile, lineNum: 1, linePos: 2 }],
        }),
      };
    },
    createComputePipeline: () => {
      commands.push('pipeline');
      return { getBindGroupLayout: () => ({}) };
    },
    ...(options.asyncPipelines
      ? {
          createComputePipelineAsync: async () => {
            commands.push('pipeline async');
            return { getBindGroupLayout: () => ({}) };
          },
        }
      : {}),
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createTexture: () => ({ createView: () => ({}), destroy: () => {} }),
    createBuffer: (d: { size: number; usage: number }) => buffer(d.size, d.usage),
    createQuerySet: (d: { count: number }) => {
      if (options.noQuerySet) throw new Error('no query set');
      const set = { count: d.count, destroyed: false };
      querySets.push(set);
      return {
        ...set,
        destroy: () => {
          set.destroyed = true;
        },
      };
    },
    createBindGroup: (d: { entries: readonly unknown[] }) => {
      if (options.bindGroup !== undefined) throw new Error(options.bindGroup);
      binds.push(d.entries.length);
      return {};
    },
    createCommandEncoder: () => encoder,
    pushErrorScope: () => commands.push('push'),
    popErrorScope: async () => {
      commands.push('pop');
      pops++;
      const fails =
        options.validation !== undefined &&
        (options.validationAt === undefined || options.validationAt === pops);
      return fails ? { message: options.validation! } : null;
    },
    queue: {
      writeTexture: () => {},
      writeBuffer: (b: { record?: MadeBuffer }, at: number, data: ArrayBuffer) => {
        writeCount++;
        if (b.record === undefined) return;
        b.record.written = true;
        b.record.contents = data.slice(0);
        b.record.writes.push({ at, bytes: data.slice(0) });
      },
      submit: () => {
        options.onSubmit?.();
        commands.push('submit');
      },
    },
    lost: new Promise<never>(() => {}),
    ...(options.timestamps
      ? { features: { has: (name: string) => name === 'timestamp-query' } }
      : {}),
    ...(options.storageBuffers !== undefined
      ? { limits: { maxStorageBuffersPerShaderStage: options.storageBuffers } }
      : {}),
  };
  configure({ runtime: { device } });
  return {
    commands,
    shaders,
    binds,
    dynamic,
    made,
    /** The device the calls ran on, the key of its bind-group cache. */
    device: device as unknown as GpuDevice,
    /** How many `queue.writeBuffer` calls the device was given so far. */
    get writes(): number {
      return writeCount;
    },
    /** The storage buffers the device was asked to make and was given nothing to put in: the
     *  zeroed buffer of a scratch array that stays a buffer. A Resident's is written when made. */
    get zeroed(): MadeBuffer[] {
      return made.filter((b) => (b.usage & STORAGE) !== 0 && !b.written);
    },
    /** The query sets the device made. */
    get querySets(): { count: number; destroyed: boolean }[] {
      return querySets;
    },
    /** The buffer and the byte offset of each indirect dispatch, in order (change 0075). */
    indirect,
    /** The `timestampWrites` pairs the passes were recorded with, in order. */
    get stamped(): [number, number][] {
      return stamped;
    },
    /** The commands of the dispatches and submissions alone, in order. */
    get flow(): string[] {
      return commands.filter((c) => c.startsWith('dispatch') || c === 'submit');
    },
    get submits(): number {
      return commands.filter((c) => c === 'submit').length;
    },
  };
}

describe('device-owned scratch returns to the bounded array pool (#992)', () => {
  function recording(options: FakeOptions = {}) {
    const gpu = fakeGpu(options);
    const destroyCounts = new Map<object, number>();
    const create = gpu.device.createBuffer.bind(gpu.device);
    gpu.device.createBuffer = (descriptor) => {
      const buffer = create(descriptor);
      const destroy = buffer.destroy.bind(buffer);
      buffer.destroy = () => {
        destroyCounts.set(buffer, (destroyCounts.get(buffer) ?? 0) + 1);
        destroy();
      };
      return buffer;
    };
    const make = gpu.device.createCommandEncoder.bind(gpu.device);
    gpu.device.createCommandEncoder = () => ({
      ...make(),
      clearBuffer: () => gpu.commands.push('clear'),
    });
    return Object.assign(gpu, { destroyCounts });
  }

  it('allocates for a host-only pool slot, then reports a real buffer lease (change 0128)', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const ordinary = dev.array(4, 'f32');
    const out = dev.array(4, 'f32');
    dev.release(ordinary);
    expect(gpu.made).toEqual([]);
    const run = () =>
      dev.fuse((scope) => {
        void m.pairsum(out, scope.scratch(4));
      });
    try {
      expect((await run()).webgpuScratch).toEqual({
        allocations: 1,
        allocatedBytes: 16,
        reuses: 0,
        reusedBytes: 0,
      });
      expect((await run()).webgpuScratch).toEqual({
        allocations: 0,
        allocatedBytes: 0,
        reuses: 1,
        reusedBytes: 16,
      });
      expect(gpu.made.filter((b) => b.usage === RESIDENT_BUFFER).map((b) => b.size)).toEqual([
        16, 16,
      ]);
      expect(dev.statistics).toMatchObject({ allocations: 2, reuses: 0 });
    } finally {
      await dev.dispose();
    }
  });

  it('sums different sizes once across nested scopes and keeps them in a chunk (change 0128)', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    let nested: Promise<FuseReport> | undefined;
    const body = (scope: FuseScope) => {
      void m.lenscale(out, scope.scratch(4));
      nested = fuse((inner) => {
        void m.lenscale(out, inner.scratch(8));
      });
    };
    try {
      const first = await dev.fuse(body);
      expect(await nested).toBe(first);
      expect(first.webgpuScratch).toEqual({
        allocations: 2,
        allocatedBytes: 48,
        reuses: 0,
        reusedBytes: 0,
      });
      const second = await dev.fuse(body, { chunk: { key: 'scratch-metrics', units: 4 } });
      expect(second.webgpuScratch).toEqual({
        allocations: 0,
        allocatedBytes: 0,
        reuses: 2,
        reusedBytes: 48,
      });
      expect(second.chunk).toMatchObject({ key: 'scratch-metrics', units: 4 });
      expect(gpu.made.filter((b) => b.usage === RESIDENT_BUFFER).map((b) => b.size)).toEqual([
        16, 16, 32,
      ]);
      expect(first.webgpuScratch).toEqual({
        allocations: 2,
        allocatedBytes: 48,
        reuses: 0,
        reusedBytes: 0,
      });
    } finally {
      await dev.dispose();
    }
  });

  it('rejects a failed allocation and starts the next successful plan with fresh counts (change 0128)', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    try {
      await dev.fuse(() => {
        void m.fillTo(out, 1);
      });
      const create = gpu.device.createBuffer.bind(gpu.device);
      gpu.device.createBuffer = (descriptor) => {
        if (descriptor.usage === RESIDENT_BUFFER) throw new Error('scratch allocation failed');
        return create(descriptor);
      };
      const run = () =>
        dev.fuse((scope) => {
          void m.pairsum(out, scope.scratch(4));
        });
      await expect(run()).rejects.toThrow('scratch allocation failed');
      expect(gpu.made.filter((b) => b.usage === RESIDENT_BUFFER)).toHaveLength(1);
      gpu.device.createBuffer = create;
      expect((await run()).webgpuScratch).toEqual({
        allocations: 1,
        allocatedBytes: 16,
        reuses: 0,
        reusedBytes: 0,
      });
      expect((await run()).webgpuScratch).toEqual({
        allocations: 0,
        allocatedBytes: 0,
        reuses: 1,
        reusedBytes: 16,
      });
    } finally {
      await dev.dispose();
    }
  });

  it('does not count a pooled buffer from another native device as a reuse (change 0128)', async () => {
    const gpu = recording();
    const other = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const ordinary = dev.array(floats(1, 2, 3, 4));
    const out = dev.array(4, 'f32');
    // Exercise the pool guard with an actual buffer created on a different device.
    residentState(ordinary)!.bufferFor(
      other.device,
      { k: 'a', n: null, st: 4, e: { k: 's', t: 'f32' } },
      () => floats(1, 2, 3, 4).buffer as ArrayBuffer,
      false,
    );
    dev.release(ordinary);
    try {
      const report = await dev.fuse((scope) => {
        void m.pairsum(out, scope.scratch(4));
      });
      expect(report.webgpuScratch).toEqual({
        allocations: 1,
        allocatedBytes: 16,
        reuses: 0,
        reusedBytes: 0,
      });
      expect(other.made.filter((b) => b.usage === RESIDENT_BUFFER)).toHaveLength(1);
      expect(gpu.made.filter((b) => b.usage === RESIDENT_BUFFER)).toHaveLength(2);
    } finally {
      await dev.dispose();
    }
  });

  it('counts the first GPU acquisition after CPU work, not its upload or rebind (change 0128)', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    try {
      for (let i = 0; i < 2; i++) {
        const report = await dev.fuse((scope) => {
          const t = scope.scratch(4);
          void m.prefix(t);
          void m.pairsum(out, t);
          void m.pairsum(out, t);
        });
        expect(report.groups.map((g) => g.tier)).toEqual(['cpu', 'webgpu', 'webgpu']);
        expect(report.webgpuScratch).toEqual(
          i === 0
            ? { allocations: 1, allocatedBytes: 16, reuses: 0, reusedBytes: 0 }
            : { allocations: 0, allocatedBytes: 0, reuses: 1, reusedBytes: 16 },
        );
      }
      expect(gpu.made.filter((b) => b.usage === RESIDENT_BUFFER)).toHaveLength(2);
    } finally {
      await dev.dispose();
    }
  });

  it('reports repeated allocations for the default owner without a pool (change 0128)', async () => {
    const gpu = recording();
    const m = await loadFused();
    const out = zeros(4);
    for (let i = 0; i < 2; i++) {
      const report = await fuse((scope) => {
        void m.pairsum(out, scope.scratch(4));
      });
      expect(report.webgpuScratch).toEqual({
        allocations: 1,
        allocatedBytes: 16,
        reuses: 0,
        reusedBytes: 0,
      });
    }
    const buffers = gpu.made.filter((b) => b.usage === RESIDENT_BUFFER);
    expect(buffers).toHaveLength(3);
    expect(buffers.filter((b) => b.destroyed)).toHaveLength(2);
  });

  it.each(['cpu', 'webgl2'] as const)(
    'records known zeros for scratch on %s (change 0128)',
    async (tier) => {
      const m = await loadFused();
      const out = zeros(4);
      if (tier === 'webgl2') webgl.context = stubGl();
      configure({ prefer: [tier] });
      try {
        const report = await fuse((scope) => {
          void m.pairsum(out, scope.scratch(4));
        });
        expect(report.tier).toBe(tier);
        expect(report.webgpuScratch).toEqual({
          allocations: 0,
          allocatedBytes: 0,
          reuses: 0,
          reusedBytes: 0,
        });
      } finally {
        webgl.context = null;
        configure({});
      }
    },
  );

  it('reuses one scratch buffer, clears before dispatch, and keeps array() counters and expired handles', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device, poolBytes: 16 });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    let first: Resident<unknown> | undefined;
    const run = () =>
      dev.fuse((scope) => {
        const t = scope.scratch(4);
        first ??= t;
        void m.fillTo(t, 2);
        void m.pairsum(out, t);
      });
    try {
      const before = await run();
      expect(before.webgpuScratch).toEqual({
        allocations: 1,
        allocatedBytes: 16,
        reuses: 0,
        reusedBytes: 0,
      });
      const buffers = gpu.made.filter((b) => b.usage === RESIDENT_BUFFER);
      expect(buffers).toHaveLength(2);
      expect(buffers.every((b) => !b.destroyed)).toBe(true);
      expect(dev.statistics).toMatchObject({ allocations: 1, reuses: 0, live: 2, pooledBytes: 16 });
      gpu.commands.length = 0;
      const after = await run();
      expect(after).toEqual({
        ...before,
        webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 1, reusedBytes: 16 },
      });
      expect(before.webgpuScratch).toEqual({
        allocations: 1,
        allocatedBytes: 16,
        reuses: 0,
        reusedBytes: 0,
      });
      expect(gpu.made.filter((b) => b.usage === RESIDENT_BUFFER)).toEqual(buffers);
      expect(
        gpu.commands.filter((c) => c === 'clear' || c.startsWith('dispatch') || c === 'submit'),
      ).toEqual(['clear', 'dispatch 1 1 1', 'dispatch 1 1 1', 'submit']);
      expect(buffers[0]!.writes).toEqual([]);
      expect(dev.statistics).toMatchObject({ allocations: 1, reuses: 0, pooledBytes: 16 });
      await expect(first!.read()).rejects.toThrow('scratch array');
      expect(() => first!.set(floats(9, 9, 9, 9))).toThrow('scratch array');
      await expect(
        dev.fuse(() => {
          void m.bump(first);
        }),
      ).rejects.toThrow('whose plan has run');
    } finally {
      await dev.dispose();
    }
    expect(gpu.made.filter((b) => b.usage === RESIDENT_BUFFER).every((b) => b.destroyed)).toBe(
      true,
    );
  });

  it.each([0, 15])('destroys scratch that cannot fit poolBytes %i', async (poolBytes) => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device, poolBytes });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    try {
      for (let i = 0; i < 2; i++) {
        const report = await dev.fuse((scope) => {
          void m.pairsum(out, scope.scratch(4));
        });
        expect(report.webgpuScratch).toEqual({
          allocations: 1,
          allocatedBytes: 16,
          reuses: 0,
          reusedBytes: 0,
        });
      }
      await kernelQueue.idle();
      const buffers = gpu.made.filter((b) => b.usage === RESIDENT_BUFFER);
      expect(buffers).toHaveLength(3);
      expect(buffers.filter((b) => b.destroyed)).toHaveLength(2);
      expect(dev.statistics).toMatchObject({ allocations: 1, reuses: 0, pooledBytes: 0, live: 1 });
    } finally {
      await dev.dispose();
    }
  });

  it('shares the pool with array(), in both directions, and zeroes an ordinary reused handle', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device, poolBytes: 64 });
    const m = await loadFused();
    const ordinary = dev.array(floats(9, 9, 9, 9));
    const out = dev.array(4, 'f32');
    try {
      await dev.fuse(() => {
        void m.pairsum(out, ordinary);
      });
      const buffer = residentState(ordinary)!.gpu!.buffer;
      dev.release(ordinary);
      const count = gpu.made.length;
      const report = await dev.fuse((scope) => {
        void m.pairsum(out, scope.scratch(4));
      });
      expect(report.webgpuScratch).toEqual({
        allocations: 0,
        allocatedBytes: 0,
        reuses: 1,
        reusedBytes: 16,
      });
      expect(gpu.made).toHaveLength(count);
      const again = dev.array(4, 'f32');
      expect(residentState(again)!.gpu!.buffer).toBe(buffer);
      expect(await again.read()).toEqual(floats(0, 0, 0, 0));
      expect(dev.statistics).toMatchObject({ allocations: 2, reuses: 1, pooledBytes: 0 });
    } finally {
      await dev.dispose();
    }
  });

  it('evicts the oldest scratch buffer within the shared byte bound', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device, poolBytes: 32 });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    const run = (length: number) =>
      dev.fuse((scope) => {
        void m.lenscale(out, scope.scratch(length));
      });
    try {
      await run(4);
      const outBuffer = residentState(out)!.gpu!.buffer as unknown as { record: MadeBuffer };
      const oldest = gpu.zeroed.find((b) => b !== outBuffer.record)!;
      await run(8);
      await kernelQueue.idle();
      expect(oldest.destroyed).toBe(true);
      expect(dev.statistics.pooledBytes).toBe(32);
      await run(4);
      await kernelQueue.idle();
      expect(dev.statistics.pooledBytes).toBe(16);
      expect(gpu.made.filter((b) => b.usage === RESIDENT_BUFFER)).toHaveLength(4);
    } finally {
      await dev.dispose();
    }
  });

  it('returns a lease after a failed plan, removes its waiting clear, and reuses it safely', async () => {
    const options: { bindGroup?: string } = {};
    const gpu = recording(options);
    const dev = await runtime.createDevice({ device: gpu.device, poolBytes: 64 });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    const failedOut = dev.array(4, 'f32');
    const run = (sink: Resident<unknown>) =>
      dev.fuse((scope) => {
        void m.pairsum(sink, scope.scratch(4));
      });
    try {
      await run(out);
      const held = dev.array(4, 'f32');
      const buffer = residentState(held)!.gpu!.buffer;
      dev.release(held);
      options.bindGroup = 'planted bind failure';
      await expect(run(failedOut)).rejects.toThrow('planted bind failure');
      expect(pendingClears.has(buffer)).toBe(false);
      expect(dev.statistics.pooledBytes).toBe(16);
      delete options.bindGroup;
      gpu.commands.length = 0;
      expect((await run(out)).webgpuScratch).toEqual({
        allocations: 0,
        allocatedBytes: 0,
        reuses: 1,
        reusedBytes: 16,
      });
      expect(
        gpu.commands.filter((c) => c === 'clear' || c.startsWith('dispatch') || c === 'submit'),
      ).toEqual(['clear', 'dispatch 1 1 1', 'submit']);
    } finally {
      await dev.dispose();
    }
  });

  it('finishes captured plans while dispose waits, then destroys their pooled buffer', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    const plan = dev.fuse((scope) => {
      void m.pairsum(out, scope.scratch(4));
    });
    const closed = dev.dispose();
    await expect(plan).resolves.toMatchObject({ dispatches: 1 });
    await closed;
    await kernelQueue.idle();
    expect(dev.statistics).toMatchObject({ live: 0, pooledBytes: 0 });
    const buffers = gpu.made.filter((b) => b.usage === RESIDENT_BUFFER);
    expect(buffers).toHaveLength(2);
    expect(buffers.every((b) => b.destroyed)).toBe(true);
    expect([...gpu.destroyCounts.values()]).toEqual([1, 1]);
  });

  it('keeps unused, contracted and body-failure scratch out of the pool', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const a = dev.array(floats(1, 2, 3, 4));
    const b = dev.array(floats(2, 3, 4, 5));
    const out = dev.array(4, 'f32');
    try {
      const unused = await dev.fuse((scope) => {
        scope.scratch(4);
      });
      expect(unused.webgpuScratch).toEqual({
        allocations: 0,
        allocatedBytes: 0,
        reuses: 0,
        reusedBytes: 0,
      });
      await expect(
        dev.fuse((scope) => {
          scope.scratch(4);
          throw new Error('body failed');
        }),
      ).rejects.toThrow('body failed');
      expect(gpu.made).toEqual([]);
      const report = await dev.fuse((scope) => {
        const t = scope.scratch(4);
        void m.add(t, a, b);
        void m.relu(out, t);
      });
      expect(report.groups[0]!.fused).toBe(true);
      expect(report.webgpuScratch).toEqual({
        allocations: 0,
        allocatedBytes: 0,
        reuses: 0,
        reusedBytes: 0,
      });
      expect(gpu.made.filter((b) => b.usage === RESIDENT_BUFFER)).toHaveLength(3);
      expect(dev.statistics).toMatchObject({ allocations: 3, reuses: 0, live: 3, pooledBytes: 0 });
    } finally {
      await dev.dispose();
    }
  });

  it("does not lend one owner's scratch to another owner on the same native device", async () => {
    const gpu = recording();
    const a = await runtime.createDevice({ device: gpu.device });
    const b = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const outA = a.array(4, 'f32');
    const outB = b.array(4, 'f32');
    try {
      await a.fuse((scope) => {
        void m.pairsum(outA, scope.scratch(4));
      });
      const first = gpu.made.filter((x) => x.usage === RESIDENT_BUFFER);
      await b.fuse((scope) => {
        void m.pairsum(outB, scope.scratch(4));
      });
      const all = gpu.made.filter((x) => x.usage === RESIDENT_BUFFER);
      expect(first).toHaveLength(2);
      expect(all).toHaveLength(4);
      expect(a.statistics.pooledBytes).toBe(16);
      expect(b.statistics.pooledBytes).toBe(16);
      await a.dispose();
      await kernelQueue.idle();
      expect(first.every((x) => x.destroyed)).toBe(true);
      expect(all.filter((x) => !first.includes(x)).every((x) => !x.destroyed)).toBe(true);
    } finally {
      await a.dispose();
      await b.dispose();
    }
  });

  it('keeps i32 and u32 scratch in distinct pools even when byte lengths match', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const ia = dev.array(new Int32Array(4));
    const ua = dev.array(new Uint32Array(4));
    const io = dev.array(4, 'i32');
    const uo = dev.array(4, 'u32');
    try {
      for (let i = 0; i < 2; i++) {
        const signed = await dev.fuse((scope) => {
          void m.iadd(io, scope.scratch(4, 'i32'), ia);
        });
        const unsigned = await dev.fuse((scope) => {
          void m.uadd(uo, scope.scratch(4, 'u32'), ua);
        });
        for (const report of [signed, unsigned])
          expect(report.webgpuScratch).toEqual(
            i === 0
              ? { allocations: 1, allocatedBytes: 16, reuses: 0, reusedBytes: 0 }
              : { allocations: 0, allocatedBytes: 0, reuses: 1, reusedBytes: 16 },
          );
      }
      expect(gpu.made.filter((x) => x.usage === RESIDENT_BUFFER)).toHaveLength(6);
      expect(gpu.commands.filter((x) => x === 'clear')).toHaveLength(2);
      expect(dev.statistics).toMatchObject({ allocations: 4, reuses: 0, pooledBytes: 32 });
    } finally {
      await dev.dispose();
    }
  });

  it('reuses vec4f storage at sixteen bytes per vector without reviving its scratch handle', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadVec4(generatedVec4Fused.code!);
    const out = dev.array(8, 'f32');
    try {
      for (let i = 0; i < 2; i++) {
        const report = await dev.fuse((scope) => {
          void m.vcount(out, scope.scratch(2, 'vec4f'));
        });
        expect(report.webgpuScratch).toEqual(
          i === 0
            ? { allocations: 1, allocatedBytes: 32, reuses: 0, reusedBytes: 0 }
            : { allocations: 0, allocatedBytes: 0, reuses: 1, reusedBytes: 32 },
        );
      }
      const buffers = gpu.made.filter((x) => x.usage === RESIDENT_BUFFER);
      expect(buffers.map((x) => x.size)).toEqual([32, 32]);
      expect(gpu.commands.filter((x) => x === 'clear')).toHaveLength(1);
      expect(dev.statistics.pooledBytes).toBe(32);
    } finally {
      await dev.dispose();
    }
  });

  it('skips a padded vec3 buffer with the same flattened pool key', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device, poolBytes: 128 });
    const v = await loadVec4(generatedVec4.code!);
    const m = await loadFused();
    const source = dev.array(new Float32Array(12));
    const vectors = dev.array(12, 'f32');
    const scalars = dev.array(4, 'f32');
    try {
      await dev.fuse(() => {
        void v.v3(vectors, source);
      });
      const padded = residentState(source)!.gpu!;
      expect(padded.size).toBe(64);
      dev.release(source);
      const report = await dev.fuse((scope) => {
        void m.lenscale(scalars, scope.scratch(12));
      });
      expect(report.webgpuScratch).toEqual({
        allocations: 1,
        allocatedBytes: 48,
        reuses: 0,
        reusedBytes: 0,
      });
      const buffers = gpu.made.filter((x) => x.usage === RESIDENT_BUFFER);
      expect(buffers.map((x) => x.size)).toEqual([64, 64, 16, 48]);
      expect(buffers.every((x) => !x.destroyed)).toBe(true);
      expect(dev.statistics.pooledBytes).toBe(96);
      const ordinary = dev.array(12, 'f32');
      expect(residentState(ordinary)!.gpu!.buffer).toBe(padded.buffer);
    } finally {
      await dev.dispose();
    }
  });

  it('resizes a zeroed ordinary lease when vec3 needs more bytes than the prior scratch', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const v = await loadVec4(generatedVec4.code!);
    const m = await loadFused();
    const scalars = dev.array(4, 'f32');
    const vectors = dev.array(12, 'f32');
    try {
      await dev.fuse((scope) => {
        void m.lenscale(scalars, scope.scratch(12));
      });
      const ordinary = dev.array(12, 'f32');
      const before = residentState(ordinary)!.gpu!;
      expect(before.size).toBe(48);
      await dev.fuse(() => {
        void v.v3(vectors, ordinary);
      });
      const after = residentState(ordinary)!.gpu!;
      expect(after.size).toBe(64);
      expect(after.buffer).not.toBe(before.buffer);
      expect((before.buffer as unknown as { record: MadeBuffer }).record.destroyed).toBe(true);
      expect((after.buffer as unknown as { record: MadeBuffer }).record.writes).toEqual([]);
      expect(pendingClears.has(before.buffer)).toBe(false);
    } finally {
      await dev.dispose();
    }
  });

  it.each([
    ['scalar', false],
    ['scalar', true],
    ['vector', false],
    ['vector', true],
  ] as const)(
    'keeps a bound zeroed buffer when %s comes first (writes: %s)',
    async (first, writes) => {
      const gpu = recording();
      const dev = await runtime.createDevice({ device: gpu.device });
      const v = await loadVec4(generatedVec4.code!);
      const m = await loadFused();
      const scalars = dev.array(4, 'f32');
      const vectors = dev.array(12, 'f32');
      try {
        await dev.fuse((scope) => {
          void m.lenscale(scalars, scope.scratch(12));
        });
        let ordinary = dev.array(12, 'f32');
        if (first === 'vector') {
          await dev.fuse(() => {
            void v.v3(vectors, ordinary);
          });
          dev.release(ordinary);
          ordinary = dev.array(12, 'f32');
        }
        const before = residentState(ordinary)!.gpu!;
        expect(before.size).toBe(first === 'scalar' ? 48 : 64);
        gpu.commands.length = 0;
        await dev.fuse(() => {
          if (first === 'scalar') {
            if (writes) void m.fillTo(ordinary, 9);
            else void m.pairsum(scalars, ordinary);
            void v.v3(vectors, ordinary);
          } else {
            if (writes) void v.v3(ordinary, vectors);
            else void v.v3(vectors, ordinary);
            void m.pairsum(scalars, ordinary);
          }
        });
        expect(residentState(ordinary)!.gpu!.buffer).toBe(before.buffer);
        expect(gpu.destroyCounts.get(before.buffer) ?? 0).toBe(0);
        expect(pendingClears.has(before.buffer)).toBe(false);
        expect(
          gpu.commands.filter((c) => c === 'clear' || c.startsWith('dispatch') || c === 'submit'),
        ).toEqual(['clear', 'dispatch 1 1 1', 'dispatch 1 1 1', 'submit']);
        dev.release(ordinary);
        ordinary = dev.array(12, 'f32');
        // A new lease prepares its first layout again, including the reverse 64-to-48 transition.
        await dev.fuse(() => {
          if (first === 'scalar') void v.v3(vectors, ordinary);
          else void m.pairsum(scalars, ordinary);
        });
        expect(residentState(ordinary)!.gpu!.size).toBe(first === 'scalar' ? 64 : 48);
        expect(gpu.destroyCounts.get(before.buffer)).toBe(1);
      } finally {
        await dev.dispose();
      }
    },
  );

  it('retries a zeroed first binding after its replacement allocation fails', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const v = await loadVec4(generatedVec4.code!);
    const m = await loadFused();
    const scalars = dev.array(4, 'f32');
    const vectors = dev.array(12, 'f32');
    try {
      await dev.fuse((scope) => {
        void m.lenscale(scalars, scope.scratch(12));
      });
      const ordinary = dev.array(12, 'f32');
      const before = residentState(ordinary)!.gpu!;
      // Allocate the output before refusing the input's replacement.
      const source = dev.array(new Float32Array(12));
      await dev.fuse(() => {
        void v.v3(vectors, source);
      });
      const create = gpu.device.createBuffer.bind(gpu.device);
      gpu.device.createBuffer = () => {
        throw new Error('replacement allocation failed');
      };
      const run = () =>
        dev.fuse(() => {
          void v.v3(vectors, ordinary);
        });
      await expect(run()).rejects.toThrow('replacement allocation failed');
      expect(residentState(ordinary)!.gpu).toBe(before);
      expect(pendingClears.has(before.buffer)).toBe(true);
      expect(gpu.destroyCounts.get(before.buffer) ?? 0).toBe(0);
      gpu.device.createBuffer = create;
      await run();
      expect(residentState(ordinary)!.gpu!.size).toBe(64);
      expect(gpu.destroyCounts.get(before.buffer)).toBe(1);
    } finally {
      await dev.dispose();
    }
  });

  it('keeps a CPU write after GPU use when a reused scratch returns to the GPU', async () => {
    // This instrument supplies the download, not shader arithmetic. prefix() then computes
    // [1, 3, 6, 10] on the real CPU path, which the next GPU call must receive as an upload.
    const gpu = recording({
      mapped: (size) =>
        size === 16 ? new Float32Array([1, 2, 3, 4]).buffer : new ArrayBuffer(size),
    });
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    try {
      await dev.fuse((scope) => {
        void m.pairsum(out, scope.scratch(4));
      });
      const held = dev.array(4, 'f32');
      const buffer = residentState(held)!.gpu!.buffer as unknown as { record: MadeBuffer };
      dev.release(held);
      const report = await dev.fuse((scope) => {
        const t = scope.scratch(4);
        void m.fillTo(t, 4);
        void m.prefix(t);
        void m.pairsum(out, t);
      });
      expect(report.groups.map((g) => g.tier)).toEqual(['webgpu', 'cpu', 'webgpu']);
      expect(report.webgpuScratch).toEqual({
        allocations: 0,
        allocatedBytes: 0,
        reuses: 1,
        reusedBytes: 16,
      });
      expect<unknown>(new Float32Array(buffer.record.contents!)).toEqual(floats(1, 3, 6, 10));
      expect(buffer.record.writes).toHaveLength(1);
      expect(dev.statistics.pooledBytes).toBe(16);
    } finally {
      await dev.dispose();
    }
  });

  it('keeps a zero-length scratch unallocated and retains its binding refusal', async () => {
    const gpu = recording();
    const dev = await runtime.createDevice({ device: gpu.device });
    const m = await loadFused();
    const out = dev.array(4, 'f32');
    try {
      await dev.fuse((scope) => {
        scope.scratch(0);
      });
      await expect(
        dev.fuse((scope) => {
          void m.pairsum(out, scope.scratch(0));
        }),
      ).rejects.toThrow('empty array');
      expect(gpu.made).toEqual([]);
      expect(dev.statistics).toMatchObject({ live: 1, allocations: 1, reuses: 0, pooledBytes: 0 });
    } finally {
      await dev.dispose();
    }
  });
});

describe('a fuse scope on WebGPU, on a recording device', () => {
  const dispatch = 'dispatch 1 1 1';

  it('puts the dispatches of all its calls in one submission, in the order of the calls', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    expect(gpu.flow).toEqual([dispatch, dispatch, dispatch, 'submit']);
    // A module built without `typeshade({ fuse: true })` has no facts to fuse by: each call is a
    // group of its own, and the report says why from the second group on.
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 3,
      submissions: 1,
      groups: [
        {
          calls: ['add'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
        {
          calls: ['mul'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
          why: 'add and mul run as two dispatches because mul was built without typeshade({ fuse: true })',
        },
        {
          calls: ['relu'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
          why: 'mul and relu run as two dispatches because relu was built without typeshade({ fuse: true })',
        },
      ],
    });
    // The report counts what the device was given: the scope made the one submission.
    expect(report.submissions).toBe(gpu.submits);
    // The error scope opened and closed once around the batch.
    expect(gpu.commands.filter((c) => c === 'push' || c === 'pop')).toEqual(['push', 'pop']);
  });

  it('creates a pipeline with createComputePipelineAsync when the device offers it, once per entry', async () => {
    // Chrome compiles a synchronous pipeline on its GPU process's main thread, which stops every
    // tab's painting for the compile; the asynchronous form compiles beside it.
    const gpu = fakeGpu({ asyncPipelines: true });
    const m = await load();
    const [t, u] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    await fuse(() => {
      void m.add(t, a, b);
      void m.add(u, t, b);
    });
    const pipelines = gpu.commands.filter((c) => c.startsWith('pipeline'));
    expect(pipelines).toEqual(['pipeline async']);
    // A device without the asynchronous form (a test double) gets the synchronous one.
    const plain = fakeGpu();
    const n = await load();
    await fuse(() => void n.add(t, a, b));
    expect(plain.commands.filter((c) => c.startsWith('pipeline'))).toEqual(['pipeline']);
  });

  it('makes a submission for each call outside a scope, as it always did', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    // Calls on Buffers are recorded (change 0138, R2), and each runs as a submission of its own.
    void m.add(t, a, b);
    void m.relu(out, t);
    await kernelQueue.idle();
    expect(gpu.flow).toEqual([dispatch, 'submit', dispatch, 'submit']);
  });

  it('counts the dispatches that were made: a loop with no iteration makes none', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const [x, y] = [live(1, 2, 3, 4), zeros(2)];
    // `fillTo` stops at 0: its loop has no iteration, and nothing is dispatched for it.
    const report = await fuse(() => {
      void m.bump(x);
      void m.fillTo(y, 0);
    });
    expect(report).toMatchObject({ dispatches: 1, submissions: 1 });
    expect(report.groups.map((g) => g.dispatches)).toEqual([1, 0]);
    expect(gpu.flow).toEqual([dispatch, 'submit']);
  });

  it('puts a reduction between two calls in the one submission, and copies its folded value there', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const [x, y, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const report = await fuse(() => {
      void m.add(out, x, y);
      void m.total(out);
      void m.bump(out);
    });
    expect(gpu.flow).toEqual([dispatch, dispatch, dispatch, 'submit']);
    expect(report).toMatchObject({ tier: 'webgpu', dispatches: 3, submissions: 1 });
    // The copy of the one partial the reduction made follows the last dispatch, in the same
    // submission, and nothing is read back before it.
    expect(gpu.commands.filter((c) => /^(dispatch|copy|submit)/.test(c))).toEqual([
      dispatch,
      dispatch,
      dispatch,
      'copy 4 at 0',
      'submit',
    ]);
  });

  it('submits what it holds before a call that runs on the CPU, and counts the read it needs', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const [t, out] = [live(1, 2, 3, 4), zeros(4)];
    const report = await fuse(() => {
      void m.bump(t);
      void m.prefix(t);
      void m.relu(out, t);
    });
    // The batch, then the read of `t` that `prefix` needs, then the batch of `relu`.
    expect(gpu.flow).toEqual([dispatch, 'submit', 'submit', dispatch, 'submit']);
    expect(report).toMatchObject({ tier: 'webgpu', dispatches: 2, submissions: 3 });
  });

  it('rejects with the validation error, naming the calls, and keeps it on what they write', async () => {
    const gpu = fakeGpu({ validation: 'boom' });
    const m = await load();
    const [x, y] = [live(1, 2), zeros(2)];
    await expect(
      fuse(() => {
        void m.bump(x);
        void m.relu(y, x);
      }),
    ).rejects.toThrow(new Error('bump(), relu(): WebGPU refused the calls: boom'));
    expect(gpu.submits).toBe(1);
    expect(kernelQueue.pending).toBe(0);
    await expect(x.read()).rejects.toThrow('WebGPU refused the calls: boom');
    await expect(y.read()).rejects.toThrow('WebGPU refused the calls: boom');
  });

  it('puts the error of a plan that fails part-way on every Resident its calls write', async () => {
    // The batch with `bump` is submitted before `prefix`, which runs on the CPU, and passes; the
    // batch of `relu` fails. `bump` ran, `relu` did not, and neither array can be trusted.
    const gpu = fakeGpu({ validation: 'boom', validationAt: 2 });
    const m = await load();
    const [x, y] = [live(1, 2), zeros(2)];
    let calls: Promise<unknown>[] = [];
    await expect(
      fuse(() => {
        calls = [m.bump(x), m.prefix(x), m.relu(y, x)];
      }),
    ).rejects.toThrow(new Error('relu(): WebGPU refused the call: boom'));
    // The batch of `bump`, the read `prefix` needs, and the batch of `relu`.
    expect(gpu.submits).toBe(3);
    await expect(x.read()).rejects.toThrow('relu(): WebGPU refused the call: boom');
    await expect(y.read()).rejects.toThrow('relu(): WebGPU refused the call: boom');
    // Every call of the plan rejects, the one that ran before the failure included.
    for (const call of calls) await expect(call).rejects.toThrow('boom');
    expect(kernelQueue.pending).toBe(0);
  });

  it('names one call as a call outside a scope does', async () => {
    fakeGpu({ validation: 'boom' });
    const m = await load();
    // A call on a Buffer is recorded: its failure is thrown at the next read() (change 0138, R2).
    const x = live(1);
    void m.bump(x);
    await expect(x.read()).rejects.toThrow('bump(): WebGPU refused the call: boom');
  });

  describe('destroys every buffer a failed batch made (issue 603)', () => {
    it('after a plan the device refuses', async () => {
      const gpu = fakeGpu({ validation: 'boom' });
      const m = await load();
      const [x, y] = [live(1, 2), zeros(2)];
      await expect(
        fuse(() => {
          void m.bump(x);
          void m.relu(y, x);
        }),
      ).rejects.toThrow('WebGPU refused the calls: boom');
      // The staging copies are made and destroyed. The uniform buffer is the device's own, kept for
      // the flushes after this one, so it is made once and not destroyed with the batch.
      expect(gpu.made.some((b) => b.usage === UNIFORM_RING)).toBe(true);
      expect(gpu.made.filter((b) => b.usage === UNIFORM_RING && b.destroyed)).toEqual([]);
      expect(batchMade(gpu).filter((b) => !b.destroyed)).toEqual([]);
    });

    it('after a call outside a scope the device refuses', async () => {
      const gpu = fakeGpu({ validation: 'boom' });
      const m = await load();
      const x = live(1);
      void m.bump(x);
      await expect(x.read()).rejects.toThrow('WebGPU refused the call: boom');
      expect(batchMade(gpu).filter((b) => !b.destroyed)).toEqual([]);
    });

    it('after a throw while the batch encodes', async () => {
      const gpu = fakeGpu({ bindGroup: 'no bind group' });
      const m = await load();
      const x = live(1);
      void m.bump(x);
      await expect(x.read()).rejects.toThrow('no bind group');
      expect(batchMade(gpu).filter((b) => !b.destroyed)).toEqual([]);
    });
  });

  it('submits nothing when a pipeline does not build, and frees the queue', async () => {
    const gpu = fakeGpu({ compile: 'nope' });
    const m = await load();
    const [x, y] = [live(1, 2), zeros(2)];
    await expect(
      fuse(() => {
        void m.bump(x);
        void m.relu(y, x);
      }),
    ).rejects.toThrow(/WebGPU refused the module's WGSL: line 1:2 nope/);
    expect(gpu.submits).toBe(0);
    expect(gpu.commands).not.toContain('push');
    expect(kernelQueue.pending).toBe(0);
    await expect(y.read()).rejects.toThrow(/WebGPU refused the module's WGSL/);
  });

  it('closes the error scope when the commands cannot be recorded, and submits nothing', async () => {
    const gpu = fakeGpu({ bindGroup: 'no bind group' });
    const m = await load();
    const [x, y] = [live(1, 2), zeros(2)];
    await expect(
      fuse(() => {
        void m.bump(x);
        void m.relu(y, x);
      }),
    ).rejects.toThrow('no bind group');
    expect(gpu.commands.filter((c) => c === 'push' || c === 'pop')).toEqual(['push', 'pop']);
    expect(gpu.submits).toBe(0);
    // A call outside a scope closes its scope the same way.
    const z = live(1, 2);
    void m.bump(z);
    await expect(z.read()).rejects.toThrow('no bind group');
    expect(gpu.commands.filter((c) => c === 'push' || c === 'pop')).toEqual([
      'push',
      'pop',
      'push',
      'pop',
    ]);
  });

  it('submits nothing for a resident that was destroyed, and says so', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const [x, y] = [live(1, 2), zeros(2)];
    void m.bump(x);
    await x.read();
    const submitted = gpu.submits;
    y.dispose();
    await expect(
      fuse(() => {
        void m.bump(x);
        void m.relu(y, x);
      }),
    ).rejects.toThrow('This Buffer was disposed; make a new one with array().');
    expect(gpu.submits).toBe(submitted);
  });

  it('keeps two scopes and a read between them in the order they were made', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const x = live(1, 2);
    const first = fuse(() => {
      void m.bump(x);
    });
    const between = x.read();
    const second = fuse(() => {
      void m.twice(x);
    });
    await Promise.all([first, between, second]);
    // One submission for each scope, and the read of the device, a submission too, between them.
    expect(gpu.flow).toEqual([dispatch, 'submit', 'submit', dispatch, 'submit']);
  });
});

// ─── WebGPU, a chain that fuses ────────────────────────────────────────────────────────────────

describe('a fuse scope that fuses, on a recording device', () => {
  const dispatch = 'dispatch 1 1 1';
  /** The line of `OPS` that `pairsum` reads `t[i ^ 1]` on, as the report words it. */
  const pairsumLine = OPS.split('\n').findIndex((l) => l.includes('t[i ^ 1]')) + 1;
  const read = `pairsum reads \`t[i ^ 1]\` (line ${pairsumLine})`;

  it('runs add, mul and relu as one dispatch in one submission', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    expect(gpu.flow).toEqual([dispatch, 'submit']);
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 1,
      submissions: 1,
      groups: [
        {
          calls: ['add', 'mul', 'relu'],
          fused: true,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
      ],
    });
    // The report counts what the device was given, and the group was one entry on it.
    expect(report.dispatches).toBe(gpu.flow.filter((c) => c.startsWith('dispatch')).length);
    expect(report.submissions).toBe(gpu.submits);
    expect(gpu.shaders).toHaveLength(1);
    expect(gpu.shaders[0]).toContain('fn fused_add_mul_relu(');
    expect(gpu.shaders[0]!.match(/@compute/g)).toHaveLength(1);
    // The merged uniform, and t, a, b, u, c and out: one bind group of seven resources.
    expect(gpu.binds).toEqual([7]);
    expect(gpu.commands.filter((c) => c === 'push' || c === 'pop')).toEqual(['push', 'pop']);
  });

  it('keeps the error scope and the submission of a scope, whatever the group', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    // One read of the device after the scope is the host's, and a submission the report does not count.
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.relu(out, t);
    });
    await out.read();
    expect(report).toMatchObject({ dispatches: 1, submissions: 1 });
    expect(gpu.flow).toEqual([dispatch, 'submit', 'submit']);
  });

  it('counts the dispatches of the plan: a refused pair is two, in one submission, with the reason', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.pairsum(out, t);
    });
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 2,
      submissions: 1,
      groups: [
        {
          calls: ['add'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
        {
          calls: ['pairsum'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
          why: `add and pairsum run as two dispatches because ${read}`,
        },
      ],
    });
    // Two entries, one for each call, as outside a scope.
    expect(gpu.shaders).toHaveLength(2);
  });

  it('words a read with a call in its index in the names of the source (#955)', async () => {
    // The module emits a class's function as `Voice_shift`. The reason is written at build time from
    // the loop's IR, and says `Voice.shift`, as the sentence of TS8070 and the source do.
    const SHIFTED = `"use typeshade";
class Voice {
  static shift(i: u32): u32 {
    return i ^ 1;
  }
}
export function add(out: array<f32>, a: array<f32>, b: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function gather(out: array<f32>, t: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = t[Voice.shift(i)];
  }
}
`;
    const built = hostFace(SHIFTED, {
      fileName: '/app/shifted.shade.ts',
      runtime: RUNTIME,
      fuse: true,
    });
    expect(built.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const gpu = fakeGpu();
    const m = (await loadCode(built.code!, 'shifted')) as unknown as Record<'add' | 'gather', Call>;
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.gather(out, t);
    });
    const line = SHIFTED.split('\n').findIndex((l) => l.includes('t[Voice.shift(i)]')) + 1;
    // The read keeps the two calls apart, and the reason names the function as it is written.
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
    expect(report.groups).toEqual([
      {
        calls: ['add'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['gather'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: `add and gather run as two dispatches because gather reads \`t[Voice.shift(i)]\` (line ${line})`,
      },
    ]);
  });

  it('words a read of a static field in the names of the source (#972)', async () => {
    // The module emits a static field that nothing writes as the constant `Voice_OFFSET`. The
    // reason is written at build time from the loop's IR, and says `Voice.OFFSET`, as the source does.
    const OFFSET = `"use typeshade";
class Voice {
  static OFFSET: u32 = 1;
}
export function add(out: array<f32>, a: array<f32>, b: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function gather(out: array<f32>, t: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = t[i + Voice.OFFSET];
  }
}
`;
    const built = hostFace(OFFSET, {
      fileName: '/app/offset.shade.ts',
      runtime: RUNTIME,
      fuse: true,
    });
    expect(built.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const gpu = fakeGpu();
    const m = (await loadCode(built.code!, 'offset')) as unknown as Record<'add' | 'gather', Call>;
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.gather(out, t);
    });
    const line = OFFSET.split('\n').findIndex((l) => l.includes('t[i + Voice.OFFSET]')) + 1;
    // The read keeps the two calls apart, and the reason names the field as it is written.
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
    expect(report.groups).toEqual([
      {
        calls: ['add'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['gather'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: `add and gather run as two dispatches because gather reads \`t[i + Voice.OFFSET]\` (line ${line})`,
      },
    ]);
  });

  it('words a read at a parameter named like the emitted name of a static field as the parameter (#988)', async () => {
    // The module emits a static field that nothing writes as the constant `Voice_OFFSET`, and a
    // parameter of that name is the parameter (Rule 3.2). The reason is written at build time from
    // the loop's IR, and says `Voice_OFFSET`, not `Voice.OFFSET`.
    const NAMED = `"use typeshade";
class Voice {
  static OFFSET: u32 = 1;
}
export function add(out: array<f32>, a: array<f32>, b: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function gather(out: array<f32>, t: array<f32>, Voice_OFFSET: u32) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = t[i + Voice_OFFSET];
  }
}
`;
    const built = hostFace(NAMED, {
      fileName: '/app/named.shade.ts',
      runtime: RUNTIME,
      fuse: true,
    });
    expect(built.diagnostics).toEqual([]);
    const gpu = fakeGpu();
    const m = (await loadCode(built.code!, 'named')) as unknown as Record<'add' | 'gather', Call>;
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.gather(out, t, 1);
    });
    const line = NAMED.split('\n').findIndex((l) => l.includes('t[i + Voice_OFFSET]')) + 1;
    // The read keeps the two calls apart, and the reason names the parameter as it is written.
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
    expect(report.groups).toEqual([
      {
        calls: ['add'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['gather'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: `add and gather run as two dispatches because gather reads \`t[i + Voice_OFFSET]\` (line ${line})`,
      },
    ]);
  });

  it.each([
    ['a namespace constant', 'namespace Ns {\n  export const K: u32 = 1;\n}\n', '', 't[i + Ns.K]'],
    ['an enum member', 'enum Mode {\n  A,\n  B,\n}\n', '', 't[u32(i32(i) + Mode.B)]'],
    [
      'a local function',
      '',
      '  function shift(i: u32): u32 {\n    return i ^ 1;\n  }\n',
      't[shift(i)]',
    ],
    [
      'a function a namespace declares as a constant (#1004)',
      'namespace Ns {\n  export const shift = (i: u32): u32 => i ^ 1;\n}\n',
      '',
      't[Ns.shift(i)]',
    ],
  ])(
    'words a read of %s in the names of the source (#987)',
    async (_what, declaration, local, read) => {
      // The module emits a namespace constant as `Ns_K`, an enum member as `Mode_B`, a local
      // function as `gather_shift` and a function a namespace declares as a constant as `Ns_shift`.
      // The reason is written at build time from the loop's IR, and says what the source says.
      const NAMED = `"use typeshade";
${declaration}export function add(out: array<f32>, a: array<f32>, b: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function gather(out: array<f32>, t: array<f32>) {
${local}  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = ${read};
  }
}
`;
      const built = hostFace(NAMED, {
        fileName: '/app/named.shade.ts',
        runtime: RUNTIME,
        fuse: true,
      });
      expect(built.diagnostics).toEqual([]);
      const gpu = fakeGpu();
      const m = (await loadCode(built.code!, 'named')) as unknown as Record<'add' | 'gather', Call>;
      const [t, out] = [zeros(4), zeros(4)];
      const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
      const report = await fuse(() => {
        void m.add(t, a, b);
        void m.gather(out, t);
      });
      const line = NAMED.split('\n').findIndex((l) => l.includes(`= ${read};`)) + 1;
      // The read keeps the two calls apart, and the reason names what it reads as it is written.
      expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
      expect(report.groups).toEqual([
        {
          calls: ['add'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
        {
          calls: ['gather'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
          why: `add and gather run as two dispatches because gather reads \`${read}\` (line ${line})`,
        },
      ]);
    },
  );

  it('fuses the calls on either side of a refusal into groups of their own', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, u, v, w, out] = [zeros(4), zeros(4), zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.pairsum(v, u);
      void m.relu(w, v);
      void m.relu(out, w);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'mul'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['pairsum', 'relu', 'relu'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: `mul and pairsum run as two dispatches because ${read}`,
      },
    ]);
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
  });

  it('splits a group at the storage buffers the device allows, and says what it counted', async () => {
    const gpu = fakeGpu({ storageBuffers: 5 });
    const m = await loadFused();
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'mul'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['relu'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: 'mul and relu run as two dispatches because one dispatch would bind 6 storage buffers, and the device allows 5',
      },
    ]);
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
  });

  it('takes 8 storage buffers for a device that reports no limit', async () => {
    fakeGpu();
    const m = await loadFused();
    // add: t1 a b (3). Each add after it binds two arrays more: 5, 7, and 9 for the fourth.
    const [t1, t2, t3, t4] = [zeros(4), zeros(4), zeros(4), zeros(4)];
    const [a, b, c, d, e] = [
      live(1, 2, 3, 4),
      live(1, 1, 1, 1),
      live(2, 2, 2, 2),
      live(3, 3, 3, 3),
      live(4, 4, 4, 4),
    ];
    const report = await fuse(() => {
      void m.add(t1, a, b);
      void m.add(t2, t1, c);
      void m.add(t3, t2, d);
      void m.add(t4, t3, e);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'add', 'add'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['add'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: 'add and add run as two dispatches because one dispatch would bind 9 storage buffers, and the device allows 8',
      },
    ]);
  });

  it('binds a host array a call reads, and an array two calls share once', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, u] = [zeros(4), zeros(4)];
    const a = live(1, 2, 3, 4);
    // t, a, the host array and u: four arrays and the uniform. `a` is a parameter of both calls.
    const report = await fuse(() => {
      void m.add(t, a, floats(1, 1, 1, 1));
      void m.mul(u, t, a);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'mul'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
    ]);
    expect(gpu.binds).toEqual([5]);
  });

  it('gives each call of a group the result it gives, from its tail', async () => {
    fakeGpu();
    const m = await loadFused();
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    let added: Promise<unknown> | undefined;
    let sized: Promise<unknown> | undefined;
    const report = await fuse(() => {
      added = m.add(t, a, b);
      sized = m.sized(out, t);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'sized'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
    ]);
    await expect(added).resolves.toBeUndefined();
    await expect(sized).resolves.toBe(4);
  });

  it('builds the entry of a shape once: a second scope makes no second shader module', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const chain = async (n: number): Promise<void> => {
      const [t, out] = [zeros(n), zeros(n)];
      const [a, b] = [live(...new Array<number>(n).fill(1)), live(...new Array<number>(n).fill(2))];
      await fuse(() => {
        void m.add(t, a, b);
        void m.relu(out, t);
      });
    };
    await chain(4);
    // Other arrays of another length: the same shape, so the same entry and the same pipeline.
    await chain(300);
    expect(gpu.shaders).toHaveLength(1);
    expect(gpu.flow).toEqual([dispatch, 'submit', 'dispatch 5 1 1', 'submit']);
  });

  it('rejects when WebGPU refuses the fused module, and keeps the error on what the group writes', async () => {
    const gpu = fakeGpu({ compile: 'nope' });
    const m = await loadFused();
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    await expect(
      fuse(() => {
        void m.add(t, a, b);
        void m.relu(out, t);
      }),
    ).rejects.toThrow(/^add\+relu: WebGPU refused the module's WGSL: line 1:2 nope$/);
    expect(gpu.submits).toBe(0);
    expect(kernelQueue.pending).toBe(0);
    await expect(out.read()).rejects.toThrow(/add\+relu: WebGPU refused/);
    await expect(t.read()).rejects.toThrow(/add\+relu: WebGPU refused/);
  });

  it('names the group in the error the device reports', async () => {
    fakeGpu({ validation: 'boom' });
    const m = await loadFused();
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    await expect(
      fuse(() => {
        void m.add(t, a, b);
        void m.relu(out, t);
      }),
    ).rejects.toThrow(new Error('add+relu(): WebGPU refused the call: boom'));
  });

  it('says a Resident was destroyed, and submits nothing', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, out] = [zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    out.dispose();
    await expect(
      fuse(() => {
        void m.add(t, a, b);
        void m.relu(out, t);
      }),
    ).rejects.toThrow('This Buffer was disposed; make a new one with array().');
    expect(gpu.submits).toBe(0);
  });

  it('runs the calls of the scope apart when the fused entry cannot be built, and says why', async () => {
    const gpu = fakeGpu();
    const source = (name: string, scale: number): string =>
      `"use typeshade";\nconst SCALE: f32 = ${scale}.;\nexport function ${name}(out: array<f32>, x: array<f32>): void {\n  for (let i: u32 = 0; i < out.length; i++) {\n    out[i] = x[i] * SCALE;\n  }\n}\n`;
    const [left, right] = await Promise.all(
      [
        ['scaled', 2, 'left'],
        ['scaledAgain', 3, 'right'],
      ].map(async ([name, scale, file]) => {
        const g = hostFace(source(name as string, scale as number), {
          fileName: `/app/${file as string}.shade.ts`,
          runtime: RUNTIME,
          fuse: true,
        });
        expect(g.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
        return (await loadCode(g.code!, file as string)) as unknown as Record<string, Call>;
      }),
    );
    const [t, out] = [zeros(4), zeros(4)];
    const x = live(1, 2, 3, 4);
    const report = await fuse(() => {
      void left!.scaled!(t, x);
      void right!.scaledAgain!(out, t);
    });
    // Both files declare SCALE, and differently: the group cannot be one entry.
    expect(report.groups).toEqual([
      {
        calls: ['scaled'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['scaledAgain'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: 'scaled and scaledAgain run as two dispatches because the fused entry could not be built: const "SCALE" is declared differently in /app/left.shade.ts and in /app/right.shade.ts',
      },
    ]);
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
  });

  it('fuses the calls before a reduction into it, and starts a group after it', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, out, v] = [zeros(4), zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.relu(out, t);
      void m.total(out);
      void m.bump(v);
    });
    // `total` reduces, so it is the last call of its group, and `bump` starts another.
    expect(report.groups).toEqual([
      {
        calls: ['add', 'relu', 'total'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[256, 1, 1]],
      },
      {
        calls: ['bump'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: 'total and bump run as two dispatches because total reduces',
      },
    ]);
    // The reduction's dispatch and `bump` are in the one batch the plan submits.
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
    expect(report).toMatchObject({ tier: 'webgpu', dispatches: 2, submissions: 1 });
  });
});

describe('a fuse scope that fuses a reduction, on a recording device', () => {
  const dispatch = 'dispatch 1 1 1';
  /** Resident arrays of `n` ones. */
  const ones = (n: number): Buffer<f32> => array(new Float32Array(n).fill(1));
  /** The dispatches, the copies and the submissions of a run, in order. */
  const steps = (gpu: { commands: string[] }): string[] =>
    gpu.commands.filter((c) => /^(dispatch|copy|submit)/.test(c));
  /** The bytes of one `f32`, which a staging buffer of 4 bytes holds when it is mapped. */
  const bytesOf = (x: number): ArrayBuffer => Float32Array.of(x).buffer;
  /** What the device maps: 1, 2, 3 ... in the staging buffers of 4 bytes, which are the copies of
   *  folded slots here, and zeros in any other. */
  const counting = (): ((size: number) => ArrayBuffer) => {
    let next = 0;
    return (size) => (size === 4 ? bytesOf(++next) : new ArrayBuffer(size));
  };

  /** `add(t, a, b); mul(u, t, c); total(u)` over `n` elements, `t` and `u` scratch arrays. */
  async function chain(m: Ops, n: number) {
    const [a, b, c] = [ones(n), ones(n), ones(n)];
    let sum: Promise<unknown> | undefined;
    const report = await fuse((scope) => {
      const [t, u] = [scope.scratch(n), scope.scratch(n)];
      void m.add(t, a, b);
      void m.mul(u, t, c);
      sum = m.total(u);
    });
    return { report, sum: sum! };
  }

  it('runs add, mul and total as one group: the loop, then a fold entry for the one level', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    // 1000 elements are 4 workgroups of 256, and 4 partials are folded by one more dispatch.
    const { report, sum } = await chain(m, 1000);
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 2,
      submissions: 1,
      groups: [
        {
          calls: ['add', 'mul', 'total'],
          fused: true,
          tier: 'webgpu',
          dispatches: 2,
          workgroupShapes: [[256, 1, 1]],
        },
      ],
    });
    // The partials are not read back between the levels: both dispatches are in the one
    // submission, and the copy of the folded slot follows them in it. The loop made 4 partials
    // and the fold the fifth, so the folded slot is at byte 16.
    expect(gpu.flow).toEqual(['dispatch 4 1 1', dispatch, 'submit']);
    expect(steps(gpu)).toEqual(['dispatch 4 1 1', dispatch, 'copy 4 at 16', 'submit']);
    // The report counts what the device was given.
    expect(report.dispatches).toBe(gpu.flow.filter((c) => c.startsWith('dispatch')).length);
    expect(report.submissions).toBe(gpu.submits);
    // One module for the group, which the loop entry and the fold entry share.
    expect(gpu.shaders).toHaveLength(1);
    const wgsl = gpu.shaders[0]!;
    expect(wgsl).toContain('fn fused_add_mul_total(');
    expect(wgsl).toContain('fn fused_add_mul_total_fold(');
    expect(wgsl).toContain(
      'fn fused_add_mul_total_iteration_into(_dst: ptr<function, total_loop0_Sums>, _k: u32, _live: bool) {',
    );
    expect(wgsl.match(/@compute @workgroup_size\(256\)/g)).toHaveLength(2);
    // The loop's bind group: the uniform, a, b and c, and the partials. The fold's: the uniform
    // and the partials. No binding is for t or u: both are locals of the helper.
    expect(gpu.binds).toEqual([5, 2]);
    expect(wgsl.match(/var<storage/g)).toHaveLength(4);
    expect(wgsl.match(/var _fs\d+: f32;/g)).toHaveLength(2);
    // The only buffer the device was given nothing to put in is the partials of the reduction,
    // 5 slots of 4 bytes, and the plan freed it.
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]).toMatchObject({ size: 20, destroyed: true });
    // The fake device reads zeros back; the result is what the tail makes of them.
    await expect(sum).resolves.toBe(0);
  });

  it('makes the partials once for the plan, shares them between the levels, and frees them after the read', async () => {
    let atSubmit: boolean[] = [];
    const gpu = fakeGpu({
      mapped: () => bytesOf(1.5),
      onSubmit: () => (atSubmit = gpu.zeroed.map((b) => b.destroyed)),
    });
    const m = await loadFused();
    const { report, sum } = await chain(m, 70000);
    // 274 partials of the loop, then 2 of the first level and 1 of the second: 277 slots, one
    // buffer for the three dispatches, and no host array of them.
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]).toMatchObject({ size: 277 * 4, written: false, destroyed: true });
    expect(gpu.binds).toEqual([5, 2, 2]);
    // The buffer was alive when the dispatches were submitted, and is freed after the read.
    expect(atSubmit).toEqual([false]);
    expect(report).toMatchObject({ dispatches: 3, submissions: 1 });
    // The folded slot is the first of the last level: after the 274 and the 2 slots before it.
    expect(steps(gpu)).toEqual([
      'dispatch 274 1 1',
      'dispatch 2 1 1',
      dispatch,
      `copy 4 at ${(274 + 2) * 4}`,
      'submit',
    ]);
    // What the copy holds is the result: the tail of `total` adds it to the sum's start.
    await expect(sum).resolves.toBe(1.5);
  });

  it('gives each level a uniform of its own: the count it folds, where they start, where it writes', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const x = ones(70000);
    let sum: Promise<unknown> | undefined;
    await fuse(() => {
      sum = m.total(x);
    });
    await sum;
    // The uniform of the unfused loop is `{ _start, _n, _in, _out }`, four `u32`s.
    const args = faceOf('total').gpu!.args.layout;
    expect(args.k === 'o' && args.f.map(([name]) => name)).toEqual(['_start', '_n', '_in', '_out']);
    // The three dispatches write three uniforms into the device's uniform buffer, each as it was
    // when the dispatch was taken in: a batch reads its values when it is flushed, so one object
    // changed between the levels would give all three the last level's.
    const writes = gpu.made.filter((b) => b.usage === UNIFORM_RING).flatMap((b) => b.writes);
    expect(writes.map((w) => [...new Uint32Array(w.bytes)])).toEqual([
      [0, 70000, 0, 0],
      [0, 274, 0, 274],
      [0, 2, 274, 276],
    ]);
    // Each dispatch binds the offset its uniform was written at, and no two share one.
    expect(gpu.dynamic).toEqual(writes.map((w) => [w.at]));
    expect(new Set(writes.map((w) => w.at)).size).toBe(3);
  });

  it('copies the folded slot of each variable in the one submission, and frees every partials buffer', async () => {
    const gpu = fakeGpu({ mapped: counting() });
    const m = await loadFused();
    const x = ones(1000);
    let both: Promise<unknown> | undefined;
    const report = await fuse(() => {
      both = m.spread(x);
    });
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    // The sum and the top are two bindings, so two buffers of 5 slots, and two copies.
    expect(steps(gpu)).toEqual([
      'dispatch 4 1 1',
      dispatch,
      'copy 4 at 16',
      'copy 4 at 16',
      'submit',
    ]);
    expect(gpu.zeroed.map((b) => [b.size, b.destroyed])).toEqual([
      [20, true],
      [20, true],
    ]);
    // The first copy is the sum's and the second the top's, in the order the function folds them.
    await expect(both).resolves.toEqual([1, 2]);
  });

  it('folds by as many levels as the length gives, each one dispatch, all in one submission', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    // 4 elements and 256 are one workgroup: the loop alone, with no partials to fold.
    expect((await chain(m, 4)).report).toMatchObject({ dispatches: 1, submissions: 1 });
    expect((await chain(m, 256)).report).toMatchObject({ dispatches: 1, submissions: 1 });
    expect(gpu.flow.slice(0, 4)).toEqual([dispatch, 'submit', dispatch, 'submit']);
    // 257 are two workgroups and one fold.
    const before = gpu.flow.length;
    expect((await chain(m, 257)).report).toMatchObject({ dispatches: 2, submissions: 1 });
    expect(gpu.flow.slice(before)).toEqual(['dispatch 2 1 1', dispatch, 'submit']);
    // 70,000 are 274 workgroups, then 2, then 1: the loop and two folds.
    const at = gpu.flow.length;
    const big = await chain(m, 70000);
    expect(big.report).toMatchObject({ dispatches: 3, submissions: 1 });
    expect(gpu.flow.slice(at)).toEqual(['dispatch 274 1 1', 'dispatch 2 1 1', dispatch, 'submit']);
    // Every scope's report is what the device was given, and one module served all of them.
    expect(gpu.shaders).toHaveLength(1);
  });

  it('makes the entry of a shape once: a scope of another length builds no second module', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    await chain(m, 300);
    await chain(m, 3000);
    expect(gpu.shaders).toHaveLength(1);
    expect(gpu.flow).toEqual([
      'dispatch 2 1 1',
      dispatch,
      'submit',
      'dispatch 12 1 1',
      dispatch,
      'submit',
    ]);
  });

  it('keeps a scratch array that the reduction and a later call share a buffer', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const report = await fuse((scope) => {
      const t = scope.scratch(4);
      void m.add(t, a, b);
      void m.total(t);
      void m.relu(out, t);
    });
    // `relu` names `t` in the group after the reduction, so `t` is a zeroed buffer, bound by both.
    expect(report.groups).toEqual([
      {
        calls: ['add', 'total'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[256, 1, 1]],
      },
      {
        calls: ['relu'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: 'total and relu run as two dispatches because total reduces',
      },
    ]);
    // `t` of 4 elements, and the partials of the reduction, one slot.
    expect(gpu.zeroed.map((b) => [b.size, b.destroyed])).toEqual([
      [16, true],
      [4, true],
    ]);
    expect(gpu.shaders[0]!.match(/var _fs/g)).toBeNull();
  });

  it('puts the reduction in the batch with the calls before it, which a later group shares', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, v, w, x] = [zeros(4), zeros(4), zeros(4), zeros(4)];
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.pairsum(v, t);
      void m.relu(w, v);
      void m.mul(x, w, a);
      void m.total(x);
    });
    // `add` is a group of its own; `pairsum` starts the group that the reduction ends.
    expect(report.groups.map((g) => g.calls)).toEqual([
      ['add'],
      ['pairsum', 'relu', 'mul', 'total'],
    ]);
    // The batch holds `add` and the reduction's loop, and the plan submits it once.
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
  });

  it('folds by the levels a reduction outside a scope folds by', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const n = 70000;
    // The reduction alone, outside a scope: the loop and two fold levels, one submission. On a
    // Buffer it is recorded and gives a Buffer (change 0138, Amendment A10, Q-C).
    void m.total(ones(n));
    await kernelQueue.idle();
    const apart = [...gpu.flow];
    expect(apart).toEqual(['dispatch 274 1 1', 'dispatch 2 1 1', dispatch, 'submit']);
    // The same reduction as the last call of a fused group: the same dispatches.
    const before = gpu.flow.length;
    await chain(m, n);
    expect(gpu.flow.slice(before)).toEqual(apart);
  });

  it('keeps a call outside a scope a submission of its own, and the levels of a reduction one', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const n = 70000;
    const out = zeros(n);
    void m.add(out, ones(n), ones(n));
    void m.total(out);
    await kernelQueue.idle();
    // `add` is 1,094 workgroups of 64. The reduction after it is its loop, two levels and the
    // copy of its folded slot in a submission, as it is inside a scope.
    expect(gpu.flow).toEqual([
      'dispatch 1094 1 1',
      'submit',
      'dispatch 274 1 1',
      'dispatch 2 1 1',
      dispatch,
      'submit',
    ]);
  });

  it('runs a reduction apart from the calls before it when the entry cannot be built, and says why', async () => {
    const gpu = fakeGpu();
    const source = (name: string, scale: number, loop: string): string =>
      `"use typeshade";\nconst SCALE: f32 = ${scale}.;\nexport function ${name}${loop}\n`;
    const files = [
      [
        'left',
        source(
          'scaled',
          2,
          '(out: array<f32>, x: array<f32>): void {\n  for (let i: u32 = 0; i < out.length; i++) {\n    out[i] = x[i] * SCALE;\n  }\n}',
        ),
      ],
      [
        'right',
        source(
          'sumscaled',
          3,
          '(xs: array<f32>): f32 {\n  let s = 0.;\n  for (let i: u32 = 0; i < xs.length; i++) {\n    s += xs[i] * SCALE;\n  }\n  return s;\n}',
        ),
      ],
    ] as const;
    const [left, right] = await Promise.all(
      files.map(async ([file, code]) => {
        const g = hostFace(code, {
          fileName: `/app/${file}.shade.ts`,
          runtime: RUNTIME,
          fuse: true,
        });
        expect(g.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
        return (await loadCode(g.code!, file)) as unknown as Record<string, Call>;
      }),
    );
    const [t, x] = [zeros(4), live(1, 2, 3, 4)];
    let sum: Promise<unknown> | undefined;
    const report = await fuse(() => {
      void left!.scaled!(t, x);
      sum = right!.sumscaled!(t);
    });
    // Both files declare SCALE, and differently: the group cannot be one entry.
    expect(report.groups).toEqual([
      {
        calls: ['scaled'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['sumscaled'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[256, 1, 1]],
        why: 'scaled and sumscaled run as two dispatches because the fused entry could not be built: const "SCALE" is declared differently in /app/left.shade.ts and in /app/right.shade.ts',
      },
    ]);
    // The batch holds `scaled` and the reduction, which runs as it does apart.
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
    await expect(sum).resolves.toBe(0);
  });

  it('binds a host array a call before the reduction reads, uploaded for the loop alone', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const n = 600;
    const [a, c] = [ones(n), ones(n)];
    const host = new Float32Array(n).fill(2);
    const report = await fuse((scope) => {
      const [t, u] = [scope.scratch(n), scope.scratch(n)];
      void m.add(t, a, host);
      void m.mul(u, t, c);
      void m.total(u);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'mul', 'total'],
        fused: true,
        tier: 'webgpu',
        dispatches: 2,
        workgroupShapes: [[256, 1, 1]],
      },
    ]);
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    // The loop binds the uniform, a, the host array, c and the partials; the fold, two.
    expect(gpu.binds).toEqual([5, 2]);
  });

  it('does not fuse a reduction alone', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const x = live(1, 2, 3, 4);
    let sum: Promise<unknown> | undefined;
    const report = await fuse(() => {
      sum = m.total(x);
    });
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 1,
      submissions: 1,
      groups: [
        {
          calls: ['total'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[256, 1, 1]],
        },
      ],
    });
    expect(gpu.flow).toEqual([dispatch, 'submit']);
    // Its own module: the loop's, as outside a scope.
    expect(gpu.shaders).toHaveLength(1);
    expect(gpu.shaders[0]).toContain('fn total_loop0(');
    await expect(sum).resolves.toBe(0);
  });

  it('splits a reduction from the calls before it where its partials make one binding too many', async () => {
    const gpu = fakeGpu({ storageBuffers: 3 });
    const m = await loadFused();
    const [t, a, b] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.total(t);
    });
    // t, a and b, and the partials: four bindings, and the device allows three.
    expect(report.groups).toEqual([
      {
        calls: ['add'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['total'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[256, 1, 1]],
        why: 'add and total run as two dispatches because one dispatch would bind 4 storage buffers, and the device allows 3',
      },
    ]);
    expect(gpu.flow).toEqual([dispatch, dispatch, 'submit']);
  });

  it('counts a scratch array as a local when the reduction joins: three bindings fit three', async () => {
    const gpu = fakeGpu({ storageBuffers: 3 });
    const m = await loadFused();
    const [a, b] = [live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const report = await fuse((scope) => {
      const t = scope.scratch(4);
      void m.add(t, a, b);
      void m.total(t);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'total'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[256, 1, 1]],
      },
    ]);
    // a, b and the partials, and the uniform.
    expect(gpu.binds).toEqual([4]);
  });

  it('reads the folded value after a call that ran on the CPU tier, which saw what the plan held', async () => {
    const gpu = fakeGpu({ mapped: counting() });
    const m = await loadFused();
    const [t, a, b] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1)];
    let sum: Promise<unknown> | undefined;
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.prefix(t);
      sum = m.total(t);
    });
    expect(report.groups.map((g) => g.calls)).toEqual([['add'], ['prefix'], ['total']]);
    // `add` is submitted, and `t` is read for `prefix`, which runs on the host; `total` then
    // takes the host copy to the device again, and its dispatch is the last submission, with
    // the copy of its folded slot.
    expect(steps(gpu)).toEqual([
      dispatch,
      'submit',
      'copy 16 at 0',
      'submit',
      dispatch,
      'copy 4 at 0',
      'submit',
    ]);
    expect(report).toMatchObject({ tier: 'webgpu', dispatches: 2, submissions: 3 });
    await expect(sum).resolves.toBe(1);
  });

  it('submits a reduction before a call on the CPU tier that follows it, and reads what the group wrote', async () => {
    const gpu = fakeGpu({ mapped: counting() });
    const m = await loadFused();
    const [t, a, b] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1)];
    let sum: Promise<unknown> | undefined;
    const report = await fuse(() => {
      void m.add(t, a, b);
      sum = m.total(t);
      void m.prefix(t);
    });
    // `add` and `total` are one group over the Resident `t`, which the loop writes. `prefix`
    // runs on the host: the plan submits the group first, with the copy of the folded slot in it,
    // and then reads `t`, so `prefix` sees what `add` wrote.
    expect(report.groups.map((g) => g.calls)).toEqual([['add', 'total'], ['prefix']]);
    expect(steps(gpu)).toEqual([dispatch, 'copy 4 at 0', 'submit', 'copy 16 at 0', 'submit']);
    expect(report).toMatchObject({ tier: 'webgpu', dispatches: 1, submissions: 2 });
    await expect(sum).resolves.toBe(1);
  });

  it('rejects when WebGPU refuses the module, names the group, and keeps the error on what it writes', async () => {
    const gpu = fakeGpu({ compile: 'nope' });
    const m = await loadFused();
    const [t, a, b] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1)];
    await expect(
      fuse(() => {
        void m.add(t, a, b);
        void m.total(t);
      }),
    ).rejects.toThrow(/^add\+total: WebGPU refused the module's WGSL: line 1:2 nope$/);
    expect(gpu.submits).toBe(0);
    expect(kernelQueue.pending).toBe(0);
    await expect(t.read()).rejects.toThrow(/add\+total: WebGPU refused/);
    // The partials were made before the pipeline failed, and are freed.
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]!.destroyed).toBe(true);
  });

  it('names the group in the error the device reports for the submission, and frees the partials', async () => {
    const gpu = fakeGpu({ validation: 'boom' });
    const m = await loadFused();
    const n = 1000;
    const [a, b, c] = [ones(n), ones(n), ones(n)];
    let sum: Promise<unknown> | undefined;
    await expect(
      fuse((scope) => {
        const t = scope.scratch(n);
        const u = scope.scratch(n);
        void m.add(t, a, b);
        void m.mul(u, t, c);
        sum = m.total(u);
      }),
    ).rejects.toThrow(new Error('add+mul+total(): WebGPU refused the calls: boom'));
    // The call that reduces rejects with it, and the copy of its folded slot is dropped.
    await expect(sum).rejects.toThrow('boom');
    expect(gpu.submits).toBe(1);
    expect(kernelQueue.pending).toBe(0);
    await new Promise((done) => setTimeout(done, 0));
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]!.destroyed).toBe(true);
  });
});

describe('the uniforms and bind groups a device keeps across scopes, on a recording device', () => {
  const dispatch = 'dispatch 1 1 1';

  it('makes no buffer and no bind group in a second scope over the same Residents, and writes its uniform again', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const run = () =>
      fuse(() => {
        void m.add(t, a, b);
        void m.mul(u, t, c);
        void m.relu(out, u);
      });
    const first = await run();
    const before = { made: gpu.made.length, binds: gpu.binds.length, writes: gpu.writes };
    const cacheBefore = bindCacheStats(gpu.device);
    const second = await run();
    // Every group of the second scope is a cache hit, and the cache did not clear.
    const cacheAfter = bindCacheStats(gpu.device);
    expect(cacheAfter.misses - cacheBefore.misses).toBe(0);
    expect(cacheAfter.hits - cacheBefore.hits).toBeGreaterThan(0);
    expect(cacheAfter.clears).toBe(cacheBefore.clears);
    // The second scope made nothing: the uniform buffer, the bind group and the Residents' buffers
    // are the first scope's, and the uniform is written into the same offset of the same buffer.
    expect(gpu.made.length - before.made).toBe(0);
    expect(gpu.binds.length - before.binds).toBe(0);
    expect(gpu.writes - before.writes).toBe(1);
    expect(gpu.dynamic.at(-1)).toEqual(gpu.dynamic[0]);
    expect(gpu.flow.slice(-2)).toEqual([dispatch, 'submit']);
    // The same dispatches and the same report: the cache changes what the host makes, not the run.
    expect(second).toEqual(first);
  });

  it('makes a bind group for a Resident that is another buffer, and reuses each one after', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, a2, b, c] = [live(1, 2, 3, 4), live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const run = (x: Buffer<f32>) =>
      fuse(() => {
        void m.add(t, x, b);
        void m.mul(u, t, c);
        void m.relu(out, u);
      });
    await run(a);
    const binds = gpu.binds.length;
    await run(a2);
    // The other Resident is another buffer, so the group over it is made once.
    expect(gpu.binds.length - binds).toBe(1);
    const again = gpu.binds.length;
    await run(a);
    await run(a2);
    expect(gpu.binds.length - again).toBe(0);
  });

  it('drops the bind groups over a destroyed Resident: a use after the destroy is refused, and a new Resident is a new buffer', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const run = (x: Buffer<f32>) =>
      fuse(() => {
        void m.add(t, x, b);
        void m.mul(u, t, c);
        void m.relu(out, u);
      });
    await run(a);
    const destroyed = gpu.made.filter((x) => x.usage === RESIDENT_BUFFER && x.destroyed).length;
    a.dispose();
    // The Resident's device buffer is destroyed with it, and nothing of it is bound again.
    expect(gpu.made.filter((x) => x.usage === RESIDENT_BUFFER && x.destroyed).length).toBe(
      destroyed + 1,
    );
    await expect(run(a)).rejects.toThrow(/disposed/);
    const same = live(1, 2, 3, 4);
    const binds = gpu.binds.length;
    await run(same);
    expect(gpu.binds.length - binds).toBe(1);
  });

  it('grows the uniform buffer inside one flush: every dispatch of it binds the new buffer, and the groups over the old one are dropped', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [x, y, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const small = () =>
      fuse(() => {
        void m.add(out, x, y);
      });
    // Twenty calls that each read the one before at another index: no two fuse, 20 uniforms.
    const big = () =>
      fuse(() => {
        for (let i = 0; i < 10; i++) {
          void m.pairsum(x, y);
          void m.pairsum(y, x);
        }
      });
    await small();
    const rings = () => gpu.made.filter((b) => b.usage === UNIFORM_RING);
    expect(rings()).toHaveLength(1);
    const old = rings()[0]!;
    const report = await big();
    expect(report.dispatches).toBe(20);
    expect(rings()).toHaveLength(2);
    const grown = rings()[1]!;
    // The first buffer is destroyed once, after its own single write; the 20 uniforms of the flush
    // are all in the second one, at distinct offsets that are multiples of 256, inside its size.
    expect(old.destroyed).toBe(true);
    expect(old.writes).toHaveLength(1);
    expect(grown.destroyed).toBe(false);
    expect(grown.writes).toHaveLength(20);
    const offsets = grown.writes.map((w) => w.at);
    expect(new Set(offsets).size).toBe(20);
    expect(offsets.every((at) => at % 256 === 0 && at + 16 <= grown.size)).toBe(true);
    expect(gpu.dynamic.slice(-20)).toEqual(offsets.map((at) => [at]));
    // The groups over the old buffer are gone: the small scope makes its group again.
    const misses = bindCacheStats(gpu.device).misses;
    await small();
    expect(bindCacheStats(gpu.device).misses - misses).toBe(1);
    expect(rings()).toHaveLength(2);
  });

  it('keeps the bind group of a zeroed Resident, and drops it when the Resident is destroyed or a write changes its length', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, c, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2), zeros(4)];
    const z = array(4, 'f32');
    const run = () =>
      fuse((scope) => {
        const t = scope.scratch(4);
        void m.add(t, a, b);
        void m.mul(z, t, c);
        void m.relu(out, z);
      });
    await run();
    const first = bindCacheStats(gpu.device);
    await run();
    // The zeroed Resident is kept like any other: the second scope hits the cache.
    const second = bindCacheStats(gpu.device);
    expect(second.misses).toBe(first.misses);
    expect(second.hits).toBeGreaterThan(first.hits);
    // A set that changes the length is another buffer: the group over the first is dropped and
    // the next scope makes one over the second. The plan wrote both: a read brings them back first
    // (Amendment A11, Q1).
    await z.read();
    await out.read();
    z.set(floats(1, 2, 3, 4, 5, 6));
    out.set(floats(1, 2, 3, 4, 5, 6));
    const before = bindCacheStats(gpu.device);
    await fuse(() => {
      void m.relu(out, z);
    });
    const after = bindCacheStats(gpu.device);
    expect(after.misses - before.misses).toBe(1);
    expect(after.groups).toBeLessThan(second.groups + 1);
    z.dispose();
    await kernelQueue.whenIdle(() => undefined);
    expect(bindCacheStats(gpu.device).groups).toBeLessThan(after.groups);
  });

  it('keeps no group or key for a scratch array once its scope ran: many scopes leave the cache as small as one', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, c, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2), zeros(4)];
    const u2 = zeros(4);
    // pairsum reads t at another index, so the scratch array stays a buffer.
    const run = () =>
      fuse((scope) => {
        const t = scope.scratch(4);
        void m.add(t, a, b);
        void m.pairsum(out, t);
        void m.mul(u2, out, c);
      });
    await run();
    const one = bindCacheStats(gpu.device);
    for (let i = 0; i < 40; i++) await run();
    const many = bindCacheStats(gpu.device);
    expect(many.groups).toBe(one.groups);
    expect(many.keys).toBe(one.keys);
    expect(many.clears).toBe(0);
  });

  it('uploads a write of the same length into the Resident buffer it has, and makes nothing', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const run = () =>
      fuse(() => {
        void m.add(t, a, b);
        void m.mul(u, t, c);
        void m.relu(out, u);
      });
    await run();
    // Replacing a Resident's contents with the same length uploads them into the same buffer.
    a.set(floats(4, 3, 2, 1));
    const made = gpu.made.length;
    await run();
    expect(gpu.made.length - made).toBe(0);
  });
});

describe('a dispatch batch that is asked to read', () => {
  /** `GPUBufferUsage.COPY_SRC`, which the specification fixes. */
  const COPY_SRC = 4;

  it('copies the bytes after its dispatches, in its one submission, and resolves to them', async () => {
    const gpu = fakeGpu({ mapped: () => Float32Array.of(2.5).buffer });
    const d = (await gpuDevice())!;
    const batch = new DispatchBatch(d);
    const read = batch.read(d.createBuffer({ size: 16, usage: STORAGE | COPY_SRC }), 8, 4);
    await batch.flush();
    // A read alone is still one submission, with the copy in it.
    expect(gpu.commands.filter((c) => c.startsWith('copy') || c === 'submit')).toEqual([
      'copy 4 at 8',
      'submit',
    ]);
    expect((await read).getFloat32(0, true)).toBe(2.5);
    // The staging buffer is freed once it is read.
    expect(gpu.made.filter((b) => b.size === 4).every((b) => b.destroyed)).toBe(true);
    // The batch can be filled again: the read is not made twice.
    await batch.flush();
    expect(gpu.submits).toBe(1);
  });

  it('fails the read of a batch that is discarded, and submits nothing', async () => {
    const gpu = fakeGpu();
    const d = (await gpuDevice())!;
    const batch = new DispatchBatch(d);
    const read = batch.read(d.createBuffer({ size: 16, usage: STORAGE | COPY_SRC }), 0, 4);
    batch.discard();
    await expect(read).rejects.toThrow('The batch was discarded.');
    await batch.flush();
    expect(gpu.submits).toBe(0);
  });

  it('fails the read of a submission the device refuses', async () => {
    const gpu = fakeGpu({ validation: 'boom' });
    const d = (await gpuDevice())!;
    const batch = new DispatchBatch(d);
    const read = batch.read(d.createBuffer({ size: 16, usage: STORAGE | COPY_SRC }), 0, 4);
    await expect(batch.flush()).rejects.toThrow('WebGPU refused');
    await expect(read).rejects.toThrow('boom');
    expect(gpu.submits).toBe(1);
  });
});

describe('a fuse scope that could fuse, with no WebGPU', () => {
  it('runs a reduction after the calls it could fuse with, and gives their sum', async () => {
    const m = await loadFused();
    const [a, b, c] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    let sum: Promise<unknown> | undefined;
    const report = await fuse((scope) => {
      const [t, u] = [scope.scratch(4), scope.scratch(4)];
      void m.add(t, a, b);
      void m.mul(u, t, c);
      sum = m.total(u);
    });
    // ((1 + 1) + (2 + 1) + (3 + 1) + (4 + 1)) * 2 = 28, summed in the tree order.
    await expect(sum).resolves.toBe(28);
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'cpu',
      dispatches: 0,
      submissions: 0,
      groups: [
        { calls: ['add'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['mul'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['total'], fused: false, tier: 'cpu', dispatches: 0 },
      ],
    });
  });

  it('runs the calls one after another on the CPU tier and says nothing of it', async () => {
    const m = await loadFused();
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, -2, 3, -4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    expect(await out.read()).toEqual(floats(4, 0, 8, 0));
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'cpu',
      dispatches: 0,
      submissions: 0,
      groups: [
        { calls: ['add'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['mul'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['relu'], fused: false, tier: 'cpu', dispatches: 0 },
      ],
    });
  });
});

// ─── scratch arrays ────────────────────────────────────────────────────────────────────────────

const ints = (...xs: number[]): Buffer<i32> => array(Int32Array.of(...xs));

describe('a scratch array on the CPU tier', () => {
  it('runs a chain over scratch arrays and gives the values of the same chain over residents', async () => {
    const m = await load();
    const [a, b, c, out] = [live(1, -2, 3, -4), live(1, 1, 1, 1), live(2, 2, 2, 2), zeros(4)];
    let t: Buffer<f32> | undefined;
    let u: Buffer<f32> | undefined;
    const report = await fuse((scope) => {
      t = scope.scratch(4);
      u = scope.scratch(4);
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    expect(await out.read()).toEqual(floats(4, 0, 8, 0));
    // Nothing is dispatched, and the three calls are three groups, as with residents.
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'cpu',
      dispatches: 0,
      submissions: 0,
      groups: [
        { calls: ['add'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['mul'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['relu'], fused: false, tier: 'cpu', dispatches: 0 },
      ],
    } satisfies FuseReport);
    // The plan has run: the arrays and their elements are gone.
    for (const x of [t, u]) {
      const state = residentState(x!) as ScratchState;
      expect(state).toBeInstanceOf(ScratchState);
      expect([state.phase, state.host, state.gpu]).toEqual(['done', undefined, undefined]);
    }
  });

  it('holds zeros when the plan starts, as a new buffer does', async () => {
    const m = await load();
    const [a, out, again] = [live(3, -1, 2, -5), zeros(4), zeros(4)];
    await fuse((scope) => {
      const t = scope.scratch(4);
      // a + 0, and then `bump` makes the zeros ones.
      void m.add(out, a, t);
      void m.bump(t);
      void m.relu(again, t);
    });
    expect(await out.read()).toEqual(floats(3, -1, 2, -5));
    expect(await again.read()).toEqual(floats(1, 1, 1, 1));
  });

  it('makes the elements of an array when the first call that runs on the host needs them', async () => {
    const m = await load();
    const out = zeros(3);
    let seen: unknown;
    await fuse((scope) => {
      const t = scope.scratch(3);
      void m.bump(t);
      void m.relu(out, t);
      seen = residentState(t) as ScratchState;
      // The body has recorded the calls and run none: the array holds nothing yet.
      expect((seen as ScratchState).host).toBeUndefined();
    });
    expect(await out.read()).toEqual(floats(1, 1, 1));
    expect((seen as ScratchState).host).toBeUndefined();
  });

  it('takes i32 and u32 scratch arrays through arrays of their type', async () => {
    const m = await load();
    const [ia, ib, iout] = [ints(1, -2, 3), ints(10, 10, 10), ints(0, 0, 0)];
    const [ua, ub] = [array(Uint32Array.of(1, 2, 3)), array(Uint32Array.of(4, 5, 6))];
    const uout = array(new Uint32Array(3));
    await fuse((scope) => {
      const t = scope.scratch(3, 'i32');
      void m.iadd(t, ia, ib);
      void m.iadd(iout, t, ib);
      const w = scope.scratch(3, 'u32');
      void m.uadd(w, ua, ub);
      void m.uadd(uout, w, ub);
    });
    expect(await iout.read()).toEqual(Int32Array.of(21, 18, 23));
    expect(await uout.read()).toEqual(Uint32Array.of(9, 12, 15));
  });
});

/** A canvas for Node, as `src/compiler/ts/host-draw.test.ts` has it: one `2d` context, whose
 *  pixels a test reads. A draw that is refused paints nothing. */
class FakeImageData {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(4 * width * height);
  }
}

class FakeCanvas {
  pixels: Uint8ClampedArray | undefined;
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext(kind: string): unknown {
    if (kind !== '2d') return null;
    return {
      createImageData: (w: number, h: number) => new FakeImageData(w, h),
      putImageData: (img: FakeImageData) => {
        this.pixels = img.data;
      },
    };
  }
}

/** Run `f` while `OffscreenCanvas` is the fake, which a draw looks for, and take it away after. */
async function withCanvas<T>(f: () => Promise<T>): Promise<T> {
  const g = globalThis as Record<string, unknown>;
  g['OffscreenCanvas'] = FakeCanvas;
  g['ImageData'] = FakeImageData;
  try {
    return await f();
  } finally {
    delete g['OffscreenCanvas'];
    delete g['ImageData'];
  }
}

/** The red channel of each pixel of a canvas that was painted. */
const reds = (c: FakeCanvas): number[] => [...c.pixels!].filter((_, i) => i % 4 === 0);

describe('what a scratch array refuses', () => {
  const noRead =
    'read(): this is a scratch array, which the host never reads. Make it with array() to read it after the scope.';
  const noWrite =
    'set(): this is a scratch array, which the host never reads or writes. Make it with array() to use it after the scope.';

  it('rejects read() at any time, inside the body, after it and after the plan', async () => {
    const m = await load();
    const out = zeros(2);
    let t: Buffer<f32> | undefined;
    let inside: Promise<unknown> | undefined;
    const done = fuse((scope) => {
      t = scope.scratch(2);
      void m.bump(t);
      void m.relu(out, t);
      inside = t.read();
    });
    // The body returned: the plan has not run yet.
    await expect(t!.read()).rejects.toThrow(new TypeError(noRead));
    await expect(inside).rejects.toThrow(new TypeError(noRead));
    await done;
    await expect(t!.read()).rejects.toThrow(new TypeError(noRead));
    expect(await out.read()).toEqual(floats(1, 1));
  });

  it('throws on set(), and does nothing on dispose()', async () => {
    const m = await load();
    let t: Buffer<f32> | undefined;
    await fuse((scope) => {
      t = scope.scratch(2);
      expect(() => t!.set(floats(1, 2))).toThrow(new TypeError(noWrite));
      // The plan owns the array: destroying the handle is allowed, and changes nothing.
      expect(() => t!.dispose()).not.toThrow();
      void m.bump(t);
    });
    expect(() => t!.set(floats(1, 2))).toThrow(new TypeError(noWrite));
    expect(() => t!.dispose()).not.toThrow();
    expect(kernelQueue.pending).toBe(0);
  });

  it('refuses a call that takes it after the plan has run', async () => {
    const m = await load();
    const out = zeros(2);
    let t: Buffer<f32> | undefined;
    await fuse((scope) => {
      t = scope.scratch(2);
      void m.bump(t);
    });
    const after =
      'relu(): parameter "x" is a scratch array of a fuse() scope whose plan has run. A scratch array lives only until its plan has run.';
    // Outside a scope: the call is refused at the call, and leaves what it writes as it was.
    expect(() => m.relu(out, t!)).toThrow(new TypeError(after));
    expect(await out.read()).toEqual(floats(0, 0));
    // Inside another scope the call is refused as it is made.
    await expect(
      fuse(() => {
        void m.relu(zeros(2), t!);
      }),
    ).rejects.toThrow(new TypeError(after));
    // Writing it is refused the same way.
    await expect(attempt(() => m.bump(t!))).rejects.toThrow(
      'bump(): parameter "xs" is a scratch array of a fuse() scope whose plan has run.',
    );
  });

  it('refuses a call that takes it outside the scope that made it', async () => {
    const m = await load();
    const [out, other] = [zeros(2), zeros(2)];
    let t: Buffer<f32> | undefined;
    // A second scope's body runs while the first scope's plan has not: the array is still its own.
    const first = fuse((scope) => {
      t = scope.scratch(2);
      void m.bump(t);
    });
    await expect(
      fuse(() => {
        void m.relu(other, t!);
      }),
    ).rejects.toThrow(
      new TypeError(
        'relu(): parameter "x" is a scratch array. Only the kernel calls in the body of the fuse() scope that made it may take it.',
      ),
    );
    await first;
    // And a call outside any scope after the plan ran finds it done.
    await expect(attempt(() => m.relu(out, t!))).rejects.toThrow(/whose plan has run/);
  });

  it('refuses a scope view used after the body returned', async () => {
    let view: FuseScope | undefined;
    await fuse((scope) => {
      view = scope;
    });
    expect(() => view!.scratch(2)).toThrow(
      new TypeError(
        'scratch(): the body of this fuse() scope has returned. Make a scratch array while the body runs, and use it there.',
      ),
    );
  });

  it('refuses a length that is not a whole number from 0 to 4294967295', async () => {
    const message = (got: string) =>
      new TypeError(
        `scratch(): takes a length that is a whole number from 0 to 4294967295; got ${got}.`,
      );
    await fuse((scope) => {
      expect(() => scope.scratch(1.5)).toThrow(message('number 1.5'));
      expect(() => scope.scratch(-1)).toThrow(message('number -1'));
      expect(() => scope.scratch(Number.NaN)).toThrow(message('number NaN'));
      expect(() => scope.scratch(Infinity)).toThrow(message('number Infinity'));
      expect(() => scope.scratch(2 ** 32)).toThrow(message('number 4294967296'));
      expect(() => scope.scratch('3' as never)).toThrow(message('the string "3"'));
      expect(() => scope.scratch(undefined as never)).toThrow(message('undefined undefined'));
      // The limits are in.
      expect(() => scope.scratch(0)).not.toThrow();
      expect(() => scope.scratch(2 ** 32 - 1)).not.toThrow();
    });
  });

  it("refuses an element that is not f32, i32, u32 or vec4f (change 0068 adds 'vec4f')", async () => {
    await fuse((scope) => {
      for (const bad of ['f64', 'vec2', 'vec2f', 'vec3f', '', 'toString'])
        expect(() => scope.scratch(2, bad as never)).toThrow(
          new TypeError(
            `scratch(): the element is 'f32', 'i32', 'u32' or 'vec4f'; got the string "${bad}".`,
          ),
        );
      expect(() => scope.scratch(2, 7 as never)).toThrow(/got number 7/);
      // Left out is f32, and vec4f is an element of its own.
      expect(() => scope.scratch(2, undefined)).not.toThrow();
      expect(() => scope.scratch(2, 'vec4f')).not.toThrow();
    });
  });

  it('refuses an empty scratch array where a call takes it, as an empty resident is refused', async () => {
    const m = await load();
    const out = zeros(2);
    await expect(
      fuse((scope) => {
        void m.relu(out, scope.scratch(0));
      }),
    ).rejects.toThrow(
      new TypeError(
        'relu(): parameter "x" (array<f32>): got an empty array, which WebGPU cannot bind.',
      ),
    );
    await expect(attempt(() => m.relu(out, array(new Float32Array(0))))).rejects.toThrow(
      new TypeError(
        'relu(): parameter "x" (array<f32>): got an empty array, which WebGPU cannot bind.',
      ),
    );
  });

  it('refuses a scratch array of one element type where a parameter takes another', async () => {
    const m = await load();
    await expect(
      fuse((scope) => {
        void m.iadd(ints(0, 0), scope.scratch(2), ints(1, 1));
      }),
    ).rejects.toThrow(
      new TypeError(
        'iadd(): parameter "a" (array<i32>): got a scratch array of f32 numbers, which only an array<f32> takes.',
      ),
    );
    await expect(
      fuse((scope) => {
        void m.relu(zeros(2), scope.scratch(2, 'u32') as never);
      }),
    ).rejects.toThrow(/got a scratch array of u32 numbers, which only an array<u32> takes/);
  });

  it('leaves the arrays of a body that threw freed, and refuses them after', async () => {
    const m = await load();
    let t: Buffer<f32> | undefined;
    await expect(
      fuse((scope) => {
        t = scope.scratch(2);
        throw new Error('the body failed');
      }),
    ).rejects.toThrow('the body failed');
    expect((residentState(t!) as ScratchState).phase).toBe('done');
    await expect(attempt(() => m.bump(t!))).rejects.toThrow(/whose plan has run/);
  });

  it('refuses one scratch array as two parameters of one call, as it refuses a resident', async () => {
    const m = await load();
    await expect(
      fuse((scope) => {
        const t = scope.scratch(2);
        void m.add(zeros(2), t, t);
      }),
    ).rejects.toThrow(new TypeError('add(): parameter "b" is the same Buffer as parameter "a".'));
  });

  it('refuses an entry call in the body that takes a scratch array: only a kernel call may take one', async () => {
    const m = await load();
    await expect(
      fuse((scope) => {
        void m.fill({ sink: scope.scratch(2) }, 1);
      }),
    ).rejects.toThrow(
      new TypeError(
        'fill(): binding "sink" is a scratch array. Only the kernel calls in the body of the fuse() scope that made it may take it.',
      ),
    );
  });

  it('gives an entry call in the body that takes a scratch array of a finished scope the words of that scope', async () => {
    const m = await load();
    // The array of a scope that has run, taken in the body of another: the words of a finished plan.
    let t: Buffer<f32> | undefined;
    await fuse((scope) => {
      t = scope.scratch(2);
      void m.bump(t);
    });
    await expect(
      fuse(() => {
        void m.fill({ sink: t! }, 1);
      }),
    ).rejects.toThrow(
      new TypeError(
        'fill(): binding "sink" is a scratch array of a fuse() scope whose plan has run. A scratch array lives only until its plan has run.',
      ),
    );
  });

  it('refuses an entry call that takes it after the plan has run, with the words of a kernel call', async () => {
    const m = await load();
    let t: Buffer<f32> | undefined;
    await fuse((scope) => {
      t = scope.scratch(2);
      void m.bump(t);
    });
    const after =
      ' is a scratch array of a fuse() scope whose plan has run. A scratch array lives only until its plan has run.';
    // The words after the name of what takes the array are one sentence for both calls.
    await expect(attempt(() => m.bump(t!))).rejects.toThrow(
      new TypeError(`bump(): parameter "xs"${after}`),
    );
    await expect(attempt(() => m.fill({ sink: t! }, 1))).rejects.toThrow(
      new TypeError(`fill(): binding "sink"${after}`),
    );
    // The refused call leaves the entry callable: a `array()` binding still runs.
    const sink = zeros(2);
    await m.fill({ sink }, 1);
    expect(await sink.read()).toEqual(floats(1, 1));
  });

  it('refuses an entry call made outside any scope before the plan ran, at the call', async () => {
    const m = await load();
    let t: Buffer<f32> | undefined;
    const first = fuse((scope) => {
      t = scope.scratch(2);
      void m.bump(t);
    });
    // The body returned and the plan has not run. A call on a Buffer is checked at the call.
    expect(() => m.fill({ sink: t! }, 1)).toThrow(
      new TypeError(
        'fill(): binding "sink" is a scratch array. Only the kernel calls in the body of the fuse() scope that made it may take it.',
      ),
    );
    await first;
  });

  it('refuses an entry call that takes it before the device is asked for anything', async () => {
    const gpu = fakeGpu();
    const m = await load();
    let t: Buffer<f32> | undefined;
    await fuse((scope) => {
      t = scope.scratch(2);
      void m.bump(t);
    });
    const [made, commands] = [gpu.made.length, gpu.commands.length];
    await expect(attempt(() => m.fill({ sink: t! }, 1))).rejects.toThrow(
      new TypeError(
        'fill(): binding "sink" is a scratch array of a fuse() scope whose plan has run. A scratch array lives only until its plan has run.',
      ),
    );
    expect([gpu.made.length, gpu.commands.length]).toEqual([made, commands]);
    // A call that is not refused reaches the device, so the counts above show the refusal first.
    const sink = zeros(2);
    void m.fill({ sink }, 1);
    await sink.read();
    expect(gpu.commands.length).toBeGreaterThan(commands);
  });

  it('gives a draw in the body the refusal of the body, before it looks at a scratch array', async () => {
    const m = await load();
    const inBody =
      'show(): a draw cannot run inside fuse(), which records kernel calls only. Call it outside fuse().';
    await withCanvas(async () => {
      await expect(
        fuse((scope) => {
          void m.show(new FakeCanvas(4, 1), { data: scope.scratch(4) });
        }),
      ).rejects.toThrow(new TypeError(inBody));
      // The array of a scope that has run, taken in the body of another: the same refusal.
      let t: Buffer<f32> | undefined;
      await fuse((scope) => {
        t = scope.scratch(4);
        void m.bump(t);
      });
      await expect(
        fuse(() => {
          void m.show(new FakeCanvas(4, 1), { data: t! });
        }),
      ).rejects.toThrow(new TypeError(inBody));
    });
  });

  it('refuses a draw that takes it after the plan has run, with the words of a kernel call', async () => {
    const m = await load();
    let t: Buffer<f32> | undefined;
    await fuse((scope) => {
      t = scope.scratch(4);
      void m.bump(t);
    });
    const after =
      ' is a scratch array of a fuse() scope whose plan has run. A scratch array lives only until its plan has run.';
    await withCanvas(async () => {
      const canvas = new FakeCanvas(4, 1);
      // The words after the name of what takes the array are the kernel call's, as the entry's are.
      expect(() => m.bump(t!)).toThrow(new TypeError(`bump(): parameter "xs"${after}`));
      await expect(m.show(canvas, { data: t! })).rejects.toThrow(
        new TypeError(`show(): binding "data"${after}`),
      );
      // The refused draw painted nothing, and a draw is still a draw: a `array()` paints.
      expect(canvas.pixels).toBeUndefined();
      await m.show(canvas, { data: live(0.25, 0.5, 0.75, 1) });
      expect(reds(canvas)).toEqual([64, 128, 191, 255]);
    });
  });

  it('refuses a draw made before the plan ran, which checks its bindings as it is called', async () => {
    const m = await load();
    let t: Buffer<f32> | undefined;
    const first = fuse((scope) => {
      t = scope.scratch(4);
      void m.bump(t);
    });
    await withCanvas(async () => {
      // The body returned and the plan has not run: the array is still its scope's, and a draw
      // does not wait for the queue to check what it is given, as an entry call does.
      await expect(m.show(new FakeCanvas(4, 1), { data: t! })).rejects.toThrow(
        new TypeError(
          'show(): binding "data" is a scratch array. Only the kernel calls in the body of the fuse() scope that made it may take it.',
        ),
      );
    });
    await first;
  });
});

describe('a scratch array on a recording device', () => {
  const dispatch = 'dispatch 1 1 1';
  /** The line of `OPS` that `pairsum` reads `t[i ^ 1]` on, as the report words it. */
  const pairsumLine = OPS.split('\n').findIndex((l) => l.includes('t[i ^ 1]')) + 1;
  const read = `pairsum reads \`t[i ^ 1]\` (line ${pairsumLine})`;

  it('holds two scratch arrays as locals: one dispatch, no binding, no buffer and no host array', async () => {
    let t: Buffer<f32> | undefined;
    let u: Buffer<f32> | undefined;
    /** What each scratch array held when the dispatch was submitted. */
    let held: { host: unknown; gpu: unknown }[] = [];
    const gpu = fakeGpu({
      onSubmit: () => {
        held = [t, u].map((x) => {
          const s = residentState(x!)!;
          return { host: s.host, gpu: s.gpu };
        });
      },
    });
    const m = await loadFused();
    const [a, b, c, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2), zeros(4)];
    const report = await fuse((scope) => {
      t = scope.scratch(4);
      u = scope.scratch(4);
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 1,
      submissions: 1,
      groups: [
        {
          calls: ['add', 'mul', 'relu'],
          fused: true,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
      ],
    });
    expect(gpu.flow).toEqual([dispatch, 'submit']);
    // One shader module. The uniform and a, b, c and out: five resources in one bind group.
    expect(gpu.shaders).toHaveLength(1);
    expect(gpu.binds).toEqual([5]);
    // The WGSL declares four storage bindings, none for t or u, and a var local for each of them.
    const wgsl = gpu.shaders[0]!;
    expect(wgsl.match(/var<storage/g)).toHaveLength(4);
    expect(wgsl.match(/var _fs\d+: f32;/g)).toHaveLength(2);
    // Nothing was made for them: no host array, no device buffer, and no zeroed buffer at all.
    expect(held).toEqual([
      { host: undefined, gpu: undefined },
      { host: undefined, gpu: undefined },
    ]);
    expect(gpu.zeroed).toEqual([]);
    // The four residents are the only buffers of the size of an array, and the uniform's is
    // the other: no buffer is made for t or u.
    expect(gpu.made.filter((x) => x.size === 16).length).toBe(4);
    expect(batchMade(gpu).map((x) => x.size)).toEqual([]);
    // The uniform is 32 bytes, written at the start of the device's uniform buffer.
    expect(
      gpu.made
        .filter((x) => x.usage === UNIFORM_RING)
        .flatMap((x) => x.writes.map((w) => [w.at, w.bytes.byteLength])),
    ).toEqual([[0, 32]]);
  });

  it('makes the same entry for the same chain over residents: only the buffers and the locals differ', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, c, out, t, u] = [
      live(1, 2, 3, 4),
      live(1, 1, 1, 1),
      live(2, 2, 2, 2),
      zeros(4),
      zeros(4),
      zeros(4),
    ];
    await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    // t and u are residents: bound, and written.
    expect(gpu.binds).toEqual([7]);
    expect(gpu.shaders[0]!.match(/var<storage/g)).toHaveLength(6);
    expect(gpu.shaders[0]).not.toMatch(/var _fs/);
  });

  it('keeps a scratch array a later group uses a buffer: a zeroed buffer, destroyed after the plan', async () => {
    let t: Buffer<f32> | undefined;
    /** What the buffers looked like at the one submission. */
    let atSubmit: boolean[] = [];
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, out, v] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4), zeros(4)];
    const report = await fuse((scope) => {
      t = scope.scratch(4);
      void m.add(t, a, b);
      void m.relu(out, t);
      void m.pairsum(v, t);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'relu'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['pairsum'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: `add and pairsum run as two dispatches because ${read}`,
      },
    ]);
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    // The first group binds t, a, b and out and the uniform; pairsum binds v, t and its uniform.
    expect(gpu.binds).toEqual([5, 3]);
    expect(gpu.shaders[0]!.match(/var<storage/g)).toHaveLength(4);
    expect(gpu.shaders[0]).not.toMatch(/var _fs/);
    // One zeroed buffer of the array's size was made for the scope, and destroyed when the plan
    // had run. The same buffer is bound by both groups: one scratch array, one buffer.
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]).toMatchObject({ size: 16, written: false, destroyed: true });
    atSubmit = gpu.made.map((x) => x.destroyed);
    expect(atSubmit.filter(Boolean)).toContain(true);
    // The handle holds nothing after the plan.
    const state = residentState(t!) as ScratchState;
    expect([state.phase, state.host, state.gpu]).toEqual(['done', undefined, undefined]);
  });

  it('destroys the buffer after the dispatch is submitted, and not before', async () => {
    let alive: boolean | undefined;
    const gpu = fakeGpu({ onSubmit: () => (alive = gpu.zeroed.every((x) => !x.destroyed)) });
    const m = await loadFused();
    const [a, b, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    await fuse((scope) => {
      const t = scope.scratch(4);
      void m.add(t, a, b);
      void m.pairsum(out, t);
    });
    expect(gpu.zeroed).toHaveLength(1);
    expect(alive).toBe(true);
    expect(gpu.zeroed[0]!.destroyed).toBe(true);
  });

  it('keeps a scratch array a call measures a buffer, and still fuses the calls', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const report = await fuse((scope) => {
      const t = scope.scratch(4);
      void m.add(t, a, b);
      void m.lenscale(out, t);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'lenscale'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
    ]);
    expect(report).toMatchObject({ dispatches: 1, submissions: 1 });
    // t is bound: the uniform, t, a, b and out. The entry measures it with arrayLength.
    expect(gpu.binds).toEqual([5]);
    expect(gpu.shaders[0]).toMatch(/arrayLength\(&_fr0\)/);
    expect(gpu.shaders[0]).not.toMatch(/var _fs/);
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]).toMatchObject({ size: 16, destroyed: true });
  });

  it('shows a scratch array that stays a buffer at a refusal: two dispatches, and it binds', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const report = await fuse((scope) => {
      const t = scope.scratch(4);
      void m.add(t, a, b);
      void m.pairsum(out, t);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['pairsum'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: `add and pairsum run as two dispatches because ${read}`,
      },
    ]);
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    // add: the uniform, t, a and b. pairsum: the uniform, out and t.
    expect(gpu.binds).toEqual([4, 3]);
    expect(gpu.shaders).toHaveLength(2);
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]).toMatchObject({ size: 16, destroyed: true });
  });

  it('fuses the calls on either side of the refusal and holds the private scratch array as a local', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, c, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2), zeros(4)];
    const report = await fuse((scope) => {
      const [t, u, v] = [scope.scratch(4), scope.scratch(4), scope.scratch(4)];
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.pairsum(v, u);
      void m.relu(out, v);
    });
    // t is private to the first group and v to the second: locals. u is used by both: a buffer.
    expect(report.groups).toEqual([
      {
        calls: ['add', 'mul'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
      {
        calls: ['pairsum', 'relu'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
        why: `mul and pairsum run as two dispatches because pairsum reads \`t[i ^ 1]\` (line ${pairsumLine})`,
      },
    ]);
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    // add+mul: the uniform, a, b, u and c. pairsum+relu: the uniform, out and u.
    expect(gpu.binds).toEqual([5, 3]);
    expect(gpu.shaders.map((w) => w.match(/var _fs\d+: f32;/g)?.length)).toEqual([1, 1]);
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]).toMatchObject({ destroyed: true });
  });

  it('counts the buffers a dispatch binds and not the locals: the limit holds six arrays in four', async () => {
    fakeGpu({ storageBuffers: 4 });
    const m = await loadFused();
    const [a, b, c, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2), zeros(4)];
    const report = await fuse((scope) => {
      const [t, u] = [scope.scratch(4), scope.scratch(4)];
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'mul', 'relu'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
    ]);
    // The same chain over residents does not fit the limit of 4.
    const [t2, u2, out2] = [zeros(4), zeros(4), zeros(4)];
    const apart = await fuse(() => {
      void m.add(t2, a, b);
      void m.mul(u2, t2, c);
      void m.relu(out2, u2);
    });
    expect(apart.groups.length).toBeGreaterThan(1);
    expect(apart.groups[1]!.why).toMatch(/would bind \d storage buffers, and the device allows 4/);
  });

  it('frees the buffers of a plan that fails, and keeps the error on what the plan writes', async () => {
    const gpu = fakeGpu({ validation: 'boom' });
    const m = await loadFused();
    const [a, b, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    let t: Buffer<f32> | undefined;
    await expect(
      fuse((scope) => {
        t = scope.scratch(4);
        void m.add(t, a, b);
        void m.pairsum(out, t);
      }),
    ).rejects.toThrow(/WebGPU refused the calls: boom/);
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]).toMatchObject({ size: 16, destroyed: true });
    await expect(out.read()).rejects.toThrow(/boom/);
    const state = residentState(t!) as ScratchState;
    expect([state.phase, state.gpu]).toEqual(['done', undefined]);
    expect(kernelQueue.pending).toBe(0);
  });

  it('frees the buffers when a call fails its check before anything runs', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, short] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(2)];
    let t: Buffer<f32> | undefined;
    await expect(
      fuse((scope) => {
        t = scope.scratch(4);
        void m.add(t, a, b);
        // `fillTo` writes 4 elements of `short`, which holds 2.
        void m.fillTo(short, 4);
      }),
    ).rejects.toThrow(/fillTo\(\): parameter "out" holds 2 elements/);
    expect(gpu.made.filter((x) => (x.usage & STORAGE) !== 0 && !x.written)).toEqual([]);
    expect((residentState(t!) as ScratchState).phase).toBe('done');
    expect(gpu.submits).toBe(0);
  });

  it('frees the buffers when WebGPU refuses the module, and when the entry cannot be built', async () => {
    const gpu = fakeGpu({ compile: 'nope' });
    const m = await loadFused();
    const [a, b, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    await expect(
      fuse((scope) => {
        const t = scope.scratch(4);
        void m.add(t, a, b);
        void m.pairsum(out, t);
      }),
    ).rejects.toThrow(/WebGPU refused the module's WGSL/);
    expect(gpu.zeroed.every((x) => x.destroyed)).toBe(true);
    expect(kernelQueue.pending).toBe(0);
  });

  it('runs a call that must run on the CPU between calls on the device, and gives it the elements', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    let t: Buffer<f32> | undefined;
    const report = await fuse((scope) => {
      t = scope.scratch(4);
      void m.add(t, a, b);
      // `prefix` runs on the CPU tier: it reads what the device wrote, so the array gets elements.
      void m.prefix(t);
      void m.relu(out, t);
    });
    expect(report.groups.map((g) => g.calls)).toEqual([['add'], ['prefix'], ['relu']]);
    // add, the read of t that prefix needs, and relu.
    expect(report).toMatchObject({ dispatches: 2, submissions: 3 });
    // The device made one buffer for t, which `add` bound: a new one. `relu` uploaded the elements
    // `prefix` left in it. The plan destroyed it, and the residents' buffers live on.
    const freed = gpu.made.filter((x) => x.destroyed && (x.usage & STORAGE) !== 0);
    expect(freed).toHaveLength(1);
    expect(freed[0]).toMatchObject({ size: 16 });
    const state = residentState(t!) as ScratchState;
    expect([state.phase, state.host, state.gpu]).toEqual(['done', undefined, undefined]);
  });

  it('shares the scratch array across two scopes only as separate arrays: each scope frees its own', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const scope = () =>
      fuse((s) => {
        const t = s.scratch(4);
        void m.add(t, a, b);
        void m.pairsum(out, t);
      });
    await Promise.all([scope(), scope()]);
    expect(gpu.zeroed).toHaveLength(2);
    expect(gpu.zeroed.every((x) => x.destroyed)).toBe(true);
  });

  it('keeps a Resident from array() a buffer with its write, whatever the group', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [a, b, t, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4), zeros(4)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.relu(out, t);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'relu'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
    ]);
    expect(gpu.binds).toEqual([5]);
    expect(gpu.zeroed).toEqual([]);
    expect(gpu.shaders[0]).not.toMatch(/var _fs/);
    // t is still on the device after the scope, and the host may read it.
    expect(residentState(t)!.gpu).toBeDefined();
    expect(await t.read()).toEqual(floats(0, 0, 0, 0));
  });
});

/** A stand-in for a WebGL2 context. It accepts every call, compiles every program and draws
 *  nothing, so a kernel call that runs on the WebGL2 tier finishes and leaves its arrays as they
 *  were. Its constants are numbers and its errors are none; the results of the real tier are held
 *  to the CPU oracle by `gate:compile`. */
function stubGl(): WebGL2RenderingContext {
  const constants = new Map<string, number>();
  const constant = (name: string): number => {
    if (!constants.has(name)) constants.set(name, name === 'NO_ERROR' ? 0 : constants.size + 1);
    return constants.get(name)!;
  };
  const calls: Record<string, (...a: unknown[]) => unknown> = {
    checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
    getError: () => constant('NO_ERROR'),
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getUniformLocation: () => null,
  };
  return new Proxy({} as object, {
    get(_, name: string) {
      if (name in calls) return calls[name];
      if (/^[A-Z0-9_]+$/.test(name)) return constant(name);
      return () => ({});
    },
  }) as WebGL2RenderingContext;
}

describe('the workgroup shapes of a report: one for each dispatch (proposal 0067, decision D9)', () => {
  it('reports a lone map-then-reduce function one shape for each of its loops', async () => {
    fakeGpu();
    const m = await loadFused();
    const [out, xs] = [zeros(4), live(1, 2, 3, 4)];
    const report = await fuse(() => {
      void m.doubleTotal(out, xs);
    });
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 2,
      submissions: 1,
      groups: [
        {
          calls: ['doubleTotal'],
          fused: false,
          tier: 'webgpu',
          dispatches: 2,
          workgroupShapes: [
            [64, 1, 1],
            [256, 1, 1],
          ],
        },
      ],
    });
  });

  it('reports a fused group as one shape, at the size its declared call sets', async () => {
    fakeGpu();
    const m = await loadFused();
    const [t, a, b, out] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.triple128(out, t);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'triple128'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[128, 1, 1]],
      },
    ]);
  });

  it('reports a lone call that declares 128 at 128', async () => {
    fakeGpu();
    const m = await loadFused();
    const [out, x] = [zeros(4), live(1, 2, 3, 4)];
    const report = await fuse(() => {
      void m.triple128(out, x);
    });
    expect(report.groups).toEqual([
      {
        calls: ['triple128'],
        fused: false,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[128, 1, 1]],
      },
    ]);
  });

  it('reports no workgroup shape on the CPU tier, which has no workgroup', async () => {
    const m = await load();
    const [out, xs] = [zeros(4), live(1, 2, 3, 4)];
    const report = await fuse(() => {
      void m.doubleTotal(out, xs);
    });
    expect(report.tier).toBe('cpu');
    expect(report.groups).toHaveLength(1);
    expect(report.groups[0]).not.toHaveProperty('workgroupShapes');
  });

  it('reports no workgroup shape on the WebGL2 tier, which has no workgroup', async () => {
    const m = await loadFused();
    const [t, a, b, out] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    webgl.context = stubGl();
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const report = await fuse(() => {
        void m.add(t, a, b);
        void m.triple128(out, t);
      });
      // The WebGL2 tier draws each loop; it fuses nothing and has no workgroup to name.
      expect(report).toEqual({
        webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
        tier: 'webgl2',
        dispatches: 2,
        submissions: 0,
        groups: [
          { calls: ['add'], fused: false, tier: 'webgl2', dispatches: 1 },
          {
            calls: ['triple128'],
            fused: false,
            tier: 'webgl2',
            dispatches: 1,
            why: 'WebGL2 runs the calls apart',
          },
        ],
      });
      for (const g of report.groups) expect(g).not.toHaveProperty('workgroupShapes');
    } finally {
      webgl.context = null;
      configure({});
    }
  });

  it('reports a shape for the WebGPU calls of a plan and none for a call that runs on the CPU', async () => {
    fakeGpu();
    const m = await loadFused();
    const [t, a, b, out] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.prefix(t);
      void m.triple128(out, t);
    });
    expect(report.groups.map((g) => [g.calls, g.workgroupShapes])).toEqual([
      [['add'], [[64, 1, 1]]],
      [['prefix'], undefined],
      [['triple128'], [[128, 1, 1]]],
    ]);
  });
});

/** A stand-in for a WebGL2 context, as {@link stubGl}, whose driver links the first program it is
 *  given and refuses each one after it, with `log` as the program's info log. */
function refusingGl(log: string): WebGL2RenderingContext {
  const gl = stubGl();
  let links = 0;
  return new Proxy(gl, {
    get(target, name: string) {
      if (name === 'linkProgram') return () => void links++;
      if (name === 'getProgramParameter') return () => links <= 1;
      if (name === 'getProgramInfoLog') return () => log;
      return (target as unknown as Record<string, unknown>)[name];
    },
  });
}

describe('the tier of each group, and why a group ran on a later tier than its plan (change 0118)', () => {
  /** The reason the call layer gives `tier` in the `Error` of a call that no tier can run: the
   *  words after `tier: ` (Rule 11.8). */
  const reasonIn = (error: unknown, tier: string): string => {
    // A recorded call's error names the line of the call, and keeps the call's own as its cause.
    const cause = (error as Error).cause;
    const own = cause instanceof Error ? cause : (error as Error);
    const m = new RegExp(`\\(${tier}: (.*)\\)\\.$`).exec(String(own.message));
    if (m === null) throw new Error(`the error names no reason of ${tier}: ${String(error)}`);
    return m[1]!;
  };

  it('gives a reduction that ran on the CPU in a plan on WebGL2 its tier, and the reason of WebGL2 in the words of the Error (D3)', async () => {
    const m = await loadFused();
    const [t, a, b] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1)];
    webgl.context = stubGl();
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const report = await fuse(() => {
        void m.add(t, a, b);
        void m.total(t);
      });
      // The same call outside a scope, on WebGL2 alone: the Error names the reason of WebGL2.
      configure({ prefer: ['webgl2'] });
      // A call on a Buffer is recorded: its failure is thrown at the next read() (change 0138, R2).
      const sum = m.total(t) as unknown as { read(): Promise<unknown> };
      const reason = reasonIn(await sum.read().catch((e: unknown) => e), 'webgl2');
      expect(reason).toBe(
        'it runs on the CPU, loop 1 reduces, which the WebGL2 tier does not support yet (Rule 11.8)',
      );
      // `add` draws on WebGL2. `total` reduces, which the WebGL2 tier does not support yet
      // (Rule 11.8), so the CPU tier runs it, and its group says so with that reason.
      expect(report).toEqual({
        webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
        tier: 'webgl2',
        dispatches: 1,
        submissions: 0,
        groups: [
          { calls: ['add'], fused: false, tier: 'webgl2', dispatches: 1 },
          {
            calls: ['total'],
            fused: false,
            tier: 'cpu',
            dispatches: 0,
            why: `total runs on the CPU, ${reason}`,
          },
        ],
      } satisfies FuseReport);
    } finally {
      webgl.context = null;
      configure({});
    }
  });

  it("joins the reasons of two tiers with '; ', in the order of the owner's tiers, and says them of a first group too", async () => {
    const m = await loadFused();
    const [xs, a, out] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    // The default tiers, WebGPU first: Node has no WebGPU device.
    webgl.context = stubGl();
    try {
      let sum: Promise<unknown> | undefined;
      const report = await fuse(() => {
        sum = m.total(xs);
        void m.add(out, xs, a);
      });
      await expect(sum).resolves.toBe(10);
      expect(report).toEqual({
        webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
        tier: 'webgl2',
        dispatches: 1,
        submissions: 0,
        groups: [
          {
            calls: ['total'],
            fused: false,
            tier: 'cpu',
            dispatches: 0,
            why: 'total runs on the CPU, there is no WebGPU device; it runs on the CPU, loop 1 reduces, which the WebGL2 tier does not support yet (Rule 11.8)',
          },
          {
            calls: ['add'],
            fused: false,
            tier: 'webgl2',
            dispatches: 1,
            why: 'WebGL2 runs the calls apart',
          },
        ],
      } satisfies FuseReport);
    } finally {
      webgl.context = null;
    }
  });

  it('gives every group of a plan on one tier that tier, and no new sentence', async () => {
    const m = await loadFused();
    const [t, u, a, b] = [zeros(4), zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const body = (): void => {
      void m.add(t, a, b);
      void m.mul(u, t, a);
    };
    // The CPU tier: Node has no WebGPU device and no WebGL2 context.
    expect(await fuse(body)).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'cpu',
      dispatches: 0,
      submissions: 0,
      groups: [
        { calls: ['add'], fused: false, tier: 'cpu', dispatches: 0 },
        { calls: ['mul'], fused: false, tier: 'cpu', dispatches: 0 },
      ],
    } satisfies FuseReport);
    webgl.context = stubGl();
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      expect(await fuse(body)).toEqual({
        webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
        tier: 'webgl2',
        dispatches: 2,
        submissions: 0,
        groups: [
          { calls: ['add'], fused: false, tier: 'webgl2', dispatches: 1 },
          {
            calls: ['mul'],
            fused: false,
            tier: 'webgl2',
            dispatches: 1,
            why: 'WebGL2 runs the calls apart',
          },
        ],
      } satisfies FuseReport);
    } finally {
      webgl.context = null;
      configure({});
    }
  });

  it('reports a call whose WebGL2 program the driver refuses on the tier the refusal moved it to: the plan sees the refusal when it is settled', async () => {
    // A module of its own, so that no earlier test compiled its programs.
    const m = await loadFused();
    const [t, u, a, b] = [zeros(4), zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1)];
    // The driver links the program of `add`, the first the plan compiles, and refuses that of `mul`.
    webgl.context = refusingGl('the driver refuses it');
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const report = await fuse(() => {
        void m.add(t, a, b);
        void m.mul(u, t, a);
      });
      configure({ prefer: ['webgl2'] });
      void m.mul(u, t, a);
      const reason = reasonIn(await u.read().catch((e: unknown) => e), 'webgl2');
      expect(reason).toBe('WebGL2 refused the program: the driver refuses it');
      expect(report).toEqual({
        webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
        tier: 'webgl2',
        dispatches: 1,
        submissions: 0,
        groups: [
          { calls: ['add'], fused: false, tier: 'webgl2', dispatches: 1 },
          {
            calls: ['mul'],
            fused: false,
            tier: 'cpu',
            dispatches: 0,
            why: `mul runs on the CPU, ${reason}`,
          },
        ],
      } satisfies FuseReport);
    } finally {
      webgl.context = null;
      configure({});
    }
  });

  it("says nothing of a group below its plan's tier that ran on the first tier of the owner's tiers", async () => {
    fakeGpu();
    const m = await loadFused();
    const [t, a, b, out] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    webgl.context = stubGl();
    // WebGL2 first: `add` draws there, and `doubleTotal`, which reduces, runs on WebGPU.
    configure({ prefer: ['webgl2', 'webgpu', 'cpu'] });
    try {
      const report = await fuse(() => {
        void m.add(t, a, b);
        void m.doubleTotal(out, t);
      });
      expect(report.tier).toBe('webgpu');
      // No tier before WebGL2 had a reason against `add`, so its group says nothing.
      expect(report.groups).toEqual([
        { calls: ['add'], fused: false, tier: 'webgl2', dispatches: 1 },
        {
          calls: ['doubleTotal'],
          fused: false,
          tier: 'webgpu',
          dispatches: 2,
          why: 'doubleTotal runs apart from add, which runs on WebGL2',
          workgroupShapes: [
            [64, 1, 1],
            [256, 1, 1],
          ],
        },
      ]);
    } finally {
      webgl.context = null;
      configure({});
    }
  });

  it('gives each group of a plan on WebGPU the tier webgpu, on a recording device', async () => {
    fakeGpu();
    const m = await loadFused();
    const [t, u, v, w, out] = [zeros(4), zeros(4), zeros(4), zeros(4), zeros(4)];
    const [a, b, sink] = [live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, a);
      void m.pairsum(v, u);
      void m.relu(w, v);
      void m.fill({ sink }, 1);
      void m.total(out);
    });
    expect(report.tier).toBe('webgpu');
    expect(report.groups.map((g) => [g.calls, g.tier])).toEqual([
      [['add', 'mul'], 'webgpu'],
      [['pairsum', 'relu'], 'webgpu'],
      [['fill'], 'webgpu'],
      [['total'], 'webgpu'],
    ]);
  });

  it('keeps the sentence of a function that runs on the CPU on every tier, and gives its group the tier cpu, on a recording device', async () => {
    fakeGpu();
    const m = await loadFused();
    const [t, a, b, out] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const noGpu = faceOf('prefix').noGpu!;
    expect(noGpu).toBe('a loop of it runs on the CPU (TS8070)');
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.prefix(t);
      void m.relu(out, t);
    });
    expect(report.tier).toBe('webgpu');
    // The sentences the report had before change 0118 keep their words.
    expect(report.groups.map((g) => [g.calls, g.tier, g.why])).toEqual([
      [['add'], 'webgpu', undefined],
      [['prefix'], 'cpu', `prefix runs on the CPU, ${noGpu}`],
      [['relu'], 'webgpu', 'relu runs apart from prefix, which runs on the CPU'],
    ]);
    // As the first group it has no reason of the facts, so it says the reason the call layer gives
    // each tier before the CPU tier, WebGPU and then WebGL2: neither has a program for it.
    const first = await fuse(() => {
      void m.prefix(t);
      void m.relu(out, t);
    });
    expect(first.groups[0]).toEqual({
      calls: ['prefix'],
      fused: false,
      tier: 'cpu',
      dispatches: 0,
      why: `prefix runs on the CPU, it runs on the CPU, ${noGpu}; it runs on the CPU, ${noGpu}`,
    });
  });

  it('keeps the tier of each group in a merged report, and the best tier of the reports', async () => {
    const m = await loadFused();
    const onCpu = await fuse(() => {
      void m.add(zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1));
    });
    fakeGpu();
    const [t, a, b] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1)];
    const onGpu = await fuse(() => {
      void m.add(t, a, b);
      void m.mul(zeros(4), t, a);
    });
    const merged = runtime.mergeReports([onCpu, onGpu]);
    expect(merged.tier).toBe('webgpu');
    expect(merged.groups.map((g) => [g.calls, g.tier])).toEqual([
      [['add'], 'cpu'],
      [['add', 'mul'], 'webgpu'],
    ]);
    expect(merged.groups[0]).toBe(onCpu.groups[0]);
  });
});

describe('a zeroed Resident on WebGPU, on a recording device (Rule 11.8, surface §65)', () => {
  it('makes no buffer and no host copy at creation, and a call writes no byte to a zeroed array', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const out = array(1_000_000, 'f32');
    expect(gpu.made).toEqual([]);
    expect(residentState(out)!.host).toBeUndefined();
    void m.add(out, array(1_000_000, 'f32'), array(1_000_000, 'f32'));
    // read() waits for the call; the call wrote no byte, and the device copy is read back once.
    expect((await out.read()).every((v) => v === 0)).toBe(true);
    expect(gpu.made.filter((b) => (b.usage & STORAGE) !== 0 && b.written)).toEqual([]);
  });

  it('reads zeros, with no device copy, when no call has written it; a call after the read writes no byte', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const z = array(8, 'i32');
    expect(await z.read()).toEqual(new Int32Array(8));
    expect(gpu.made).toEqual([]);
    expect(residentState(z)!.host).toBeUndefined();
    const [out, a] = [array(4, 'f32'), array(4, 'f32')];
    await a.read();
    void m.add(out, a, array(4, 'f32'));
    expect(await out.read()).toEqual(floats(0, 0, 0, 0));
    expect(gpu.made.filter((b) => (b.usage & STORAGE) !== 0 && b.written)).toEqual([]);
  });

  it('uploads what a write put in it, once a call takes it', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const x = array(4, 'f32');
    x.set(floats(1, 2, 3, 4));
    const out = array(4, 'f32');
    void m.add(out, x, array(4, 'f32'));
    await out.read();
    // The kernel's own uniform is written too; the array is the storage buffer of 16 bytes.
    const uploaded = gpu.made.filter((b) => (b.usage & STORAGE) !== 0 && b.written);
    expect(uploaded).toHaveLength(1);
    expect<unknown>(new Float32Array(uploaded[0]!.contents!)).toEqual(floats(1, 2, 3, 4));
  });

  it('replaces the zeroed buffer when write() changes the length, and frees it on destroy()', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const [out, a, b] = [array(4, 'f32'), array(4, 'f32'), array(4, 'f32')];
    void m.add(out, a, b);
    await out.read();
    const first = gpu.made.filter((x) => (x.usage & STORAGE) !== 0 && x.size === 16);
    expect(first.length).toBeGreaterThan(0);
    // A write of 8 numbers: the next call checks the new host copy, and binds a buffer of 32 bytes.
    out.set(floats(1, 2, 3, 4, 5, 6, 7, 8));
    a.set(floats(1, 2, 3, 4, 5, 6, 7, 8));
    b.set(floats(1, 2, 3, 4, 5, 6, 7, 8));
    void m.add(out, a, b);
    expect((await out.read()).length).toBe(8);
    expect(first.some((x) => x.destroyed)).toBe(true);
    // A use after destroy() is a TypeError, and the device buffer is freed.
    const freed = () => gpu.made.filter((x) => (x.usage & STORAGE) !== 0 && x.destroyed).length;
    const before = freed();
    out.dispose();
    await kernelQueue.idle();
    expect(freed()).toBe(before + 1);
    await expect(out.read()).rejects.toThrow('This Buffer was disposed');
    expect(() => out.set(floats(1))).toThrow('This Buffer was disposed');
  });

  it('makes the zeroed buffer the size of the layout, as the buffer of the same typed array is', async () => {
    const gpu = fakeGpu();
    const g = hostFace(
      `"use typeshade";
export function lift3(out: array<vec3>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = vec3(f32(i), 1., 2.);
  }
}
`,
      { fileName: '/app/vec.shade.ts', runtime: RUNTIME },
    );
    expect(g.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const m = (await loadCode(g.code!, 'vec')) as unknown as Record<'lift3', Call>;
    // Two vec3 elements: 6 numbers, and 32 bytes with each element padded to 16.
    const z = array(6, 'f32');
    void m.lift3(z);
    await z.read();
    const sizes = gpu.made
      .filter((b) => (b.usage & STORAGE) !== 0 && !b.written)
      .map((b) => b.size);
    expect(sizes).toContain(32);
    expect(sizes).not.toContain(24);
  });
});

// ─── a Resident of instances, on a recording device (change 0109, Amendment 1) ──────────────

/** A class a kernel function runs over: each voice moves one frame on, one lane per voice. */
const VOICES = `"use typeshade";
export class Voice {
  phase: f32 = 0.;
  step: f32;
  constructor(step: f32) {
    this.step = step;
  }
  tick(): f32 {
    this.phase = fract(this.phase + this.step);
    return this.phase;
  }
}
export function render(out: array<f32>, voices: array<Voice>) {
  for (let i: u32 = 0; i < voices.length; i++) {
    out[i] = voices[i].tick();
  }
}
`;
const voicesGenerated = hostFace(VOICES, { fileName: '/app/voices.shade.ts', runtime: RUNTIME });
expect(voicesGenerated.diagnostics.filter((d) => d.category === 'error')).toEqual([]);

/** A voice as the host sees it. */
type Osc = { phase: number; step: number; tick(): number };

/** The generated module of `VOICES`, loaded. */
const loadVoices = async () =>
  (await loadCode(voicesGenerated.code!, 'voices')) as unknown as {
    readonly Voice: new (step: number) => Osc;
    readonly render: Call;
  };

/** A recording device on which a staging buffer of the size of `bytes` maps to `bytes`: what the
 *  device holds after a call, as a read downloads it. */
const deviceHolding = (bytes: Float32Array) =>
  fakeGpu({
    mapped: (size) => (size === bytes.byteLength ? bytes.slice().buffer : new ArrayBuffer(size)),
  });

describe('a Buffer of a class on WebGPU, on a recording device (Rule 11.8, change 0109 Amendment 1; change 0138, Amendment A11, Q4)', () => {
  it('runs on the device, uploads the fields, and read() returns instances of the class', async () => {
    // What the device holds once the call has run: each voice one frame on, its phase and step.
    const gpu = deviceHolding(Float32Array.of(0.25, 0.25, 0.5, 0.5));
    const { Voice, render } = await loadVoices();
    const bank = array(Voice as unknown as abstract new () => Osc, [
      new Voice(0.25),
      new Voice(0.5),
    ]);
    void render(array(new Float32Array(2)), bank);
    const back = await bank.read();
    // The call ran on the device, and the bank's buffer holds the fields: no class is in it.
    expect(gpu.flow).toContain('dispatch 1 1 1');
    expect(
      gpu.made.some(
        (b) =>
          b.size === 16 &&
          b.contents !== undefined &&
          new Float32Array(b.contents).join() === '0,0.25,0,0.5',
      ),
    ).toBe(true);
    // read() returns a new copy, each element an instance with the device's fields, and a method
    // runs on it on the CPU tier.
    for (const v of back) expect(v).toBeInstanceOf(Voice);
    expect<unknown>(back.map((v) => ({ ...v }))).toEqual([
      { phase: 0.25, step: 0.25 },
      { phase: 0.5, step: 0.5 },
    ]);
    expect(back[0]!.tick()).toBe(0.5);
    expect(back[1]!.tick()).toBe(0);
  });

  it('uploads what set() gave it as its fields, and refuses an array of plain objects in array()', async () => {
    const gpu = deviceHolding(Float32Array.of(0.75, 0.125));
    const { Voice, render } = await loadVoices();
    const bank = array(Voice as unknown as abstract new () => Osc, [new Voice(0.25)]);
    bank.set([new Voice(0.125)]);
    void render(array(new Float32Array(1)), bank);
    const back = await bank.read();
    expect(
      gpu.made.some(
        (b) =>
          b.size === 8 &&
          b.contents !== undefined &&
          new Float32Array(b.contents).join() === '0,0.125',
      ),
    ).toBe(true);
    expect(back[0]).toBeInstanceOf(Voice);
    expect<unknown>({ ...back[0]! }).toEqual({ phase: 0.75, step: 0.125 });
    expect(back[0]!.tick()).toBe(0.875);
    // An array of plain objects is plain data, and no Buffer (Amendment A11, Q4).
    expect(() => array([{ phase: 0, step: 0.125 }] as never)).toThrow(
      /^array\(\): takes an array of numbers, a Float32Array/,
    );
  });
});

// ─── gpuTime, on a device with timestamp queries (change 0066) ──────────────────────────────

describe('a fuse report gives gpuTime to each WebGPU group, when the device measures it', () => {
  /** The three-call chain of the WebGPU tests above, fused into one group. */
  async function chain(m: Ops) {
    const [t, u, out] = [zeros(4), zeros(4), zeros(4)];
    const [a, b, c] = [live(1, 2, 3, 4), live(1, 1, 1, 1), live(2, 2, 2, 2)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.mul(u, t, c);
      void m.relu(out, u);
    });
    return { report, out };
  }

  it('gives the one group of a fused chain its GPU time, with one pass of 100 ns', async () => {
    const gpu = fakeGpu({ timestamps: true });
    const m = await loadFused();
    const { report } = await chain(m);
    // Each pass writes its beginning and its end; the one pass of the group is 0 and 1.
    expect(gpu.stamped).toEqual([[0, 1]]);
    expect(gpu.commands).toContain('resolve 2');
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 1,
      submissions: 1,
      groups: [
        {
          calls: ['add', 'mul', 'relu'],
          fused: true,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
          gpuTime: 100,
        },
      ],
    });
    // The sum of the groups is the total of the passes the device measured.
    expect(report.groups.reduce((sum, g) => sum + (g.gpuTime ?? 0), 0)).toBe(100);
    expect(gpu.submits).toBe(1);
  });

  it('leaves gpuTime out, and not 0, when the device has no timestamp queries', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const { report } = await chain(m);
    expect(gpu.stamped).toEqual([]);
    expect(gpu.commands.some((c) => c.startsWith('resolve'))).toBe(false);
    expect('gpuTime' in report.groups[0]!).toBe(false);
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 1,
      submissions: 1,
      groups: [
        {
          calls: ['add', 'mul', 'relu'],
          fused: true,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
      ],
    });
  });

  it('keeps the counts and the results the same with and without the feature', async () => {
    const without = fakeGpu();
    const plain = await chain(await loadFused());
    const withStamps = fakeGpu({ timestamps: true });
    const timed = await chain(await loadFused());
    expect(timed.report.dispatches).toBe(plain.report.dispatches);
    expect(timed.report.submissions).toBe(plain.report.submissions);
    expect(withStamps.submits).toBe(without.submits);
    expect(await timed.out.read()).toEqual(await plain.out.read());
  });

  it('leaves gpuTime out and keeps the results when the query set cannot be made', async () => {
    const gpu = fakeGpu({ timestamps: true, noQuerySet: true });
    const m = await loadFused();
    const { report } = await chain(m);
    expect('gpuTime' in report.groups[0]!).toBe(false);
    expect(report.submissions).toBe(1);
    expect(gpu.submits).toBe(1);
  });

  it('leaves gpuTime out and keeps the results when mapping the timestamps rejects', async () => {
    const gpu = fakeGpu({ timestamps: true, stampMapFails: true });
    const m = await loadFused();
    const { report } = await chain(m);
    expect('gpuTime' in report.groups[0]!).toBe(false);
    expect(report.submissions).toBe(1);
    expect(gpu.submits).toBe(1);
  });

  it('gives no gpuTime to a group on the CPU tier, and gives it to the WebGPU groups around it', async () => {
    const gpu = fakeGpu({ timestamps: true });
    const m = await loadFused();
    const [t, a, b, out] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    const report = await fuse(() => {
      void m.add(t, a, b);
      void m.prefix(t);
      void m.triple128(out, t);
    });
    expect(report.groups.map((g) => [g.calls, g.gpuTime])).toEqual([
      [['add'], 100],
      [['prefix'], undefined],
      [['triple128'], 100],
    ]);
    expect(report.groups[1]).not.toHaveProperty('gpuTime');
    // Only the two WebGPU passes write timestamps. The call on the CPU tier splits the batch in
    // two flushes, and each flush counts its queries from 0 in a query set of its own.
    expect(gpu.stamped).toEqual([
      [0, 1],
      [0, 1],
    ]);
    expect(gpu.querySets).toHaveLength(2);
  });

  it('gives no gpuTime to a group on WebGL2, on a device that has timestamp queries', async () => {
    const gpu = fakeGpu({ timestamps: true });
    const m = await loadFused();
    const [t, a, b, out] = [zeros(4), live(1, 2, 3, 4), live(1, 1, 1, 1), zeros(4)];
    webgl.context = stubGl();
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const report = await fuse(() => {
        void m.add(t, a, b);
        void m.triple128(out, t);
      });
      expect(report.tier).toBe('webgl2');
      for (const g of report.groups) expect(g).not.toHaveProperty('gpuTime');
      expect(gpu.stamped).toEqual([]);
    } finally {
      webgl.context = null;
      configure({});
    }
  });

  it('sums the loop pass and the fold passes of a reduction group', async () => {
    const gpu = fakeGpu({ timestamps: true });
    const m = await loadFused();
    // 70,000 elements are 274 workgroups, then 2, then 1: the loop and two fold levels.
    const n = 70_000;
    const [a, b, c] = [1, 2, 3].map(() => array(new Float32Array(n).fill(1)));
    const report = await fuse((scope) => {
      const [t, u] = [scope.scratch(n), scope.scratch(n)];
      void m.add(t, a!, b!);
      void m.mul(u, t, c!);
      void m.total(u);
    });
    expect(report.dispatches).toBe(3);
    expect(gpu.stamped).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
    expect(report.groups).toHaveLength(1);
    expect(report.groups[0]!.gpuTime).toBe(300);
  });

  it('frees the query set of each flush, one for each flush', async () => {
    const gpu = fakeGpu({ timestamps: true });
    const m = await loadFused();
    await chain(m);
    await chain(m);
    expect(gpu.querySets).toEqual([
      { count: 2, destroyed: true },
      { count: 2, destroyed: true },
    ]);
  });

  it('makes no query set, and no gpuTime, for a flush of more passes than a query set holds', async () => {
    const gpu = fakeGpu({ timestamps: true });
    const m = await loadFused();
    const x = live(1, 2);
    // 2,049 passes need 4,098 queries, and a query set holds 4,096.
    const report = await fuse(() => {
      for (let i = 0; i < 2049; i++) void m.bump(x);
    });
    expect(report.dispatches).toBe(2049);
    expect(gpu.querySets).toEqual([]);
    for (const g of report.groups) expect(g).not.toHaveProperty('gpuTime');
  });
});

// ─── proposal 0069: an entry call in a scope ────────────────────────────────────────────────
// A tiled entry: each 16 by 16 workgroup stages a tile of `a` and of `b` in workgroup memory and
// sums each tile in the order of `k`, as the naive kernel `naive` sums its products in order.
// It reaches `workgroupBarrier()`: the CPU tier does not support it yet (Rule 11.8).
const TILED = `"use typeshade";
declare const a: storage<array<f32>>;
declare const b: storage<array<f32>>;
declare const c: storage<array<f32>, "read_write">;
declare const n: uniform<u32>;
let ta: workgroup<array<f32, 256>>;
let tb: workgroup<array<f32, 256>>;
@compute([16, 16, 1]) export function tiled(
  gid: builtin<"global_invocation_id">,
  lid: builtin<"local_invocation_id">,
): void {
  let acc: f32 = 0.;
  for (let t: u32 = 0; t < n / 16; t++) {
    ta[lid.y * 16 + lid.x] = a[gid.y * n + (t * 16 + lid.x)];
    tb[lid.y * 16 + lid.x] = b[(t * 16 + lid.y) * n + gid.x];
    workgroupBarrier();
    for (let kk: u32 = 0; kk < 16; kk++) {
      acc = acc + ta[lid.y * 16 + kk] * tb[kk * 16 + lid.x];
    }
    workgroupBarrier();
  }
  c[gid.y * n + gid.x] = acc;
}
`;

describe('an entry call in a fuse scope (proposal 0069)', () => {
  const dispatch = 'dispatch 1 1 1';
  it('runs the entry in the order the body made it, and gives it a group of its own', async () => {
    const m = await load();
    const x = live(1, 2);
    const sink = zeros(2);
    const report = await fuse(() => {
      void m.bump(x);
      void m.fill({ sink }, 1);
      void m.twice(x);
    });
    expect(await x.read()).toEqual(floats(4, 6));
    expect(await sink.read()).toEqual(floats(1, 1));
    expect(report.groups.map((g) => g.calls)).toEqual([['bump'], ['fill'], ['twice']]);
    expect(report.groups.map((g) => g.fused)).toEqual([false, false, false]);
    expect(report.groups[1]!.why).toBe(
      'bump and fill run as two dispatches because fill is an entry call, which forms a group of its own',
    );
    expect(report.groups[2]!.why).toBe(
      'fill and twice run as two dispatches because fill is an entry call, which forms a group of its own',
    );
  });

  it('gives the entry group of a plan its GPU time, with the other groups, on a device with timestamp queries', async () => {
    const gpu = fakeGpu({ timestamps: true });
    const m = await load();
    const x = live(1, 2);
    const sink = zeros(2);
    const report = await fuse(() => {
      void m.bump(x);
      void m.fill({ sink }, 1);
      void m.twice(x);
    });
    // Each of the three groups is one pass, and each pass is 100 ns (see the fake device).
    expect(gpu.stamped).toHaveLength(report.dispatches);
    expect(report.groups.map((g) => g.gpuTime)).toEqual([100, 100, 100]);
    expect(report.submissions).toBe(gpu.submits);
  });

  it('refuses an entry call in the body that takes a host array, naming the binding', async () => {
    const m = await load();
    await expect(
      fuse(() => {
        void m.fill({ sink: new Float32Array(2) }, 1);
      }),
    ).rejects.toThrow(
      new TypeError(
        'fill(): binding "sink" is a Float32Array, and a call inside fuse() takes a storage array with no size only as a Buffer. Pass array(...), or call fill() outside fuse().',
      ),
    );
  });

  it('refuses a tiled entry, which reaches a barrier, on the CPU tier in the body and outside it', async () => {
    const generated = hostFace(TILED, { fileName: '/app/tiled.shade.ts', runtime: RUNTIME });
    expect(generated.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const t = (await loadCode(generated.code!, 'tiled')) as Record<string, Call>;
    const bindings = () => ({ a: zeros(256), b: zeros(256), c: zeros(256), n: 16 });
    await expect(
      fuse(() => {
        void t.tiled(bindings(), [1, 1]);
      }),
    ).rejects.toThrow(/tiled\(\) has no tier: .*not supported yet on the CPU tier \(Rule 8\.24\)/);
    // Outside a scope a call on a Buffer is recorded, and its failure is thrown at the next read()
    // (change 0138, R2).
    const outside = bindings();
    void t.tiled(outside, [1, 1]);
    await expect(outside.c.read()).rejects.toThrow(
      /tiled\(\) has no tier: .*not supported yet on the CPU tier \(Rule 8\.24\)/,
    );
  });

  it('binds the entry through the bind-group cache of the device, as the other calls do', async () => {
    fakeGpu();
    const m = await load();
    const sink = zeros(2);
    await fuse(() => {
      void m.fill({ sink }, 1);
    });
    const d = (await gpuDevice())!;
    const before = bindCacheStats(d).hits;
    await fuse(() => {
      void m.fill({ sink }, 1);
    });
    expect(bindCacheStats(d).hits).toBeGreaterThan(before);
  });

  it('joins the entry to the batch of the plan on WebGPU: one submission for the three calls', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const x = live(1, 2);
    const sink = zeros(2);
    const report = await fuse(() => {
      void m.bump(x);
      void m.fill({ sink }, 1);
      void m.twice(x);
    });
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 3,
      submissions: 1,
      groups: [
        {
          calls: ['bump'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
        {
          calls: ['fill'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          why: 'bump and fill run as two dispatches because fill is an entry call, which forms a group of its own',
          workgroupShapes: [[64, 1, 1]],
        },
        {
          calls: ['twice'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          why: 'fill and twice run as two dispatches because fill is an entry call, which forms a group of its own',
          workgroupShapes: [[64, 1, 1]],
        },
      ],
    });
    expect(gpu.flow).toEqual([dispatch, dispatch, dispatch, 'submit']);
  });

  it('runs a kernel call on what an entry wrote, and an entry on what a kernel wrote, in the order of the body (CPU tier)', async () => {
    const m = await load();
    const [sink, out, x, d, back] = [zeros(2), zeros(2), live(10, 20), live(1, 2), zeros(2)];
    const report = await fuse(() => {
      void m.fill({ sink }, 1); // writes sink
      void m.add(out, sink, x); // reads sink: after the entry
      void m.bump(d); // writes d
      void m.copyData({ data: d, sink: back }, 1); // reads d: after the kernel
      void m.twice(back); // reads back: after the second entry
    });
    expect(await out.read()).toEqual(floats(11, 21));
    expect(await back.read()).toEqual(floats(6, 8));
    expect(report.groups.map((g) => g.calls)).toEqual([
      ['fill'],
      ['add'],
      ['bump'],
      ['copyData'],
      ['twice'],
    ]);
  });

  it('records the Residents an entry reads and writes in the plan, with the dependencies they give', () => {
    const [sink, data] = [zeros(2), live(1, 2)];
    const exp = generated.exports!.find((x) => x.name === 'copyData');
    if (exp?.kind !== 'compute') throw new Error('copyData is not an entry');
    const e = exp.entry as unknown as ComputeEntry;
    const by = (name: string): EntryBinding =>
      e.bindings.find((b) => b.name === name) as EntryBinding;
    const plan = buildPlan([
      { k: faceOf('bump'), args: [data] },
      {
        e,
        states: new Map([
          [by('data'), residentState(data)!],
          [by('sink'), residentState(sink)!],
        ]),
      },
    ]);
    expect(plan.calls).toEqual([
      { name: 'bump', loops: ['bump_loop0'], reads: [], writes: [0] },
      { name: 'copyData', loops: [e.fn], reads: [0], writes: [1] },
    ]);
    expect(plan.dependencies).toEqual([{ from: 0, to: 1, resident: 0, kind: 'read-after-write' }]);
  });

  it('keeps the order of a Resident written by an entry and read by a kernel in one submission (WebGPU)', async () => {
    const gpu = fakeGpu();
    const m = await load();
    const [sink, out, x, d, back] = [zeros(2), zeros(2), live(10, 20), live(1, 2), zeros(2)];
    const report = await fuse(() => {
      void m.fill({ sink }, 1);
      void m.add(out, sink, x);
      void m.bump(d);
      void m.copyData({ data: d, sink: back }, 1);
      void m.twice(back);
    });
    expect(report.submissions).toBe(1);
    expect(report.dispatches).toBe(5);
    expect(gpu.flow).toEqual([...Array<string>(5).fill('dispatch 1 1 1'), 'submit']);
  });

  it('gives each entry call the uniform of its own in the plan: two tiled calls, two offsets', async () => {
    const gpu = fakeGpu();
    const generatedTiled = hostFace(TILED, { fileName: '/app/tiled.shade.ts', runtime: RUNTIME });
    const t = (await loadCode(generatedTiled.code!, 'tiled2')) as Record<string, Call>;
    const [a, b, c] = [zeros(1024), zeros(1024), zeros(1024)];
    const report = await fuse(() => {
      void t.tiled({ a, b, c, n: 16 }, [1, 1]);
      void t.tiled({ a, b, c, n: 32 }, [2, 2]);
    });
    expect(report.groups.map((g) => g.calls)).toEqual([['tiled'], ['tiled']]);
    expect(report.submissions).toBe(1);
    const writes = gpu.made.filter((x) => x.usage === UNIFORM_RING).flatMap((x) => x.writes);
    expect(writes.map((w) => new Uint32Array(w.bytes)[0])).toEqual([16, 32]);
    expect(gpu.dynamic).toEqual(writes.map((w) => [w.at]));
    expect(new Set(gpu.dynamic.map((o) => o[0])).size).toBe(2);
    expect(gpu.flow).toEqual(['dispatch 1 1 1', 'dispatch 2 2 1', 'submit']);
  });

  it('fails the whole plan when an entry is refused: every call rejects, every Resident it writes holds the error, and nothing is submitted (WebGPU)', async () => {
    const gpu = fakeGpu({ validation: 'boom' });
    const m = await load();
    const [sink, x] = [zeros(2), live(1, 2)];
    const fused = fuse(() => {
      void m.bump(x);
      void m.fill({ sink }, 1);
    });
    await expect(fused).rejects.toThrow(/boom/);
    await expect(sink.read()).rejects.toThrow(/boom/);
    await expect(x.read()).rejects.toThrow(/boom/);
    expect(gpu.flow.filter((c) => c === 'submit')).toEqual(['submit']);
  });

  it('fails the plan when the entry is not supported yet on the CPU tier (Rule 11.8): every Resident of the plan holds the error, and a later scope clears it', async () => {
    const generatedTiled = hostFace(TILED, { fileName: '/app/tiled.shade.ts', runtime: RUNTIME });
    const t = (await loadCode(generatedTiled.code!, 'tiled3')) as Record<string, Call>;
    const m = await load();
    const [x, c] = [live(1, 2), zeros(256)];
    await expect(
      fuse(() => {
        void m.bump(x);
        void t.tiled({ a: zeros(256), b: zeros(256), c, n: 16 }, [1, 1]);
      }),
    ).rejects.toThrow(/tiled\(\) has no tier/);
    await expect(c.read()).rejects.toThrow(/tiled\(\) has no tier/);
    // The kernel call's array holds the error too: a failed plan trusts none of its arrays.
    await expect(x.read()).rejects.toThrow(/tiled\(\) has no tier/);
    // A read/write call cannot recover failed contents (0129).
    await expect(
      fuse(() => {
        void m.bump(x);
      }),
    ).rejects.toThrow(/tiled\(\) has no tier/);
    // A later write-only entry recovers the handle; a subsequent reader can run.
    await fuse(() => {
      void m.fill({ sink: x }, 1);
      void m.bump(x);
    });
    expect(await x.read()).toEqual(floats(2, 2));
  });

  it('throws from the body for a bad entry call and leaves the scope with nothing to run', async () => {
    const m = await load();
    const [x, sink] = [live(1, 2), zeros(2)];
    await expect(
      fuse(() => {
        void m.bump(x);
        void m.fill({ sink }, 1, {}, 2);
      }),
    ).rejects.toThrow(
      new TypeError('fill() takes 2 or 3 arguments, (bindings, workgroups, options?); got 4.'),
    );
    // The recorded kernel call was dropped with the scope.
    expect(await x.read()).toEqual(floats(1, 2));
    expect(await sink.read()).toEqual(floats(0, 0));
  });

  it('counts the read of the device as a submission when an entry on WebGL2 follows a call on WebGPU', async () => {
    const gpu = fakeGpu();
    const m = await loadFused();
    const [out, xs, sink] = [zeros(4), live(1, 2, 3, 4), zeros(4)];
    webgl.context = stubGl();
    glCompute.run = async () => ({ passes: 1 });
    // `doubleTotal` reduces, which the WebGL2 tier does not support yet (Rule 11.8): it runs on
    // WebGPU. The entry runs on WebGL2, so the batch is submitted and `out` is read back before it.
    configure({ prefer: ['webgl2', 'webgpu', 'cpu'] });
    try {
      const report = await fuse(() => {
        void m.doubleTotal(out, xs);
        void m.copyData({ data: out, sink }, 1);
      });
      expect(report.dispatches).toBe(3);
      expect(report.submissions).toBe(2);
      expect(gpu.submits).toBe(2);
    } finally {
      glCompute.run = null;
      webgl.context = null;
      configure({});
    }
  });

  it('runs an entry on the WebGL2 tier in a scope, apart, and counts its passes', async () => {
    const m = await load();
    const [sink, x] = [zeros(2), live(1, 2)];
    webgl.context = stubGl();
    glCompute.run = async () => ({ passes: 3 });
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const report = await fuse(() => {
        void m.bump(x);
        void m.fill({ sink }, 1);
      });
      expect(report.tier).toBe('webgl2');
      expect(report.groups.map((g) => g.calls)).toEqual([['bump'], ['fill']]);
      // The kernel call draws one loop, and the entry runs its three passes apart.
      expect(report.dispatches).toBe(4);
      expect(report.submissions).toBe(0);
    } finally {
      glCompute.run = null;
      webgl.context = null;
      configure({});
    }
  });
});

describe('a fuse scope on the call layer device with the limit configure asks for (proposal 0051, F5)', () => {
  // The call layer keeps its device for the worker (`isolate: false`): release it and restore the
  // request, so the files after this one start from the defaults.
  let releaseLost: () => void = () => undefined;
  afterAll(async () => {
    vi.unstubAllGlobals();
    releaseLost();
    await new Promise((r) => setTimeout(r, 0));
    configure({ limits: {}, features: [] });
    configure({});
  });

  it('fuses ten distinct arrays into one group when configure({ limits }) asks for 12 storage buffers', async () => {
    let gpu: ReturnType<typeof fakeGpu> | undefined;
    // The adapter allows 12. Its device is the recording device; the call layer keeps it.
    vi.stubGlobal('navigator', {
      gpu: {
        requestAdapter: async () => ({
          limits: { maxStorageBuffersPerShaderStage: 12 },
          requestDevice: async (d?: {
            requiredLimits?: { maxStorageBuffersPerShaderStage?: number };
          }) => {
            gpu = fakeGpu({
              storageBuffers: d?.requiredLimits?.maxStorageBuffersPerShaderStage ?? 8,
            });
            configure({ runtime: null });
            Object.assign(gpu.device, { lost: new Promise<void>((r) => (releaseLost = r)) });
            return gpu.device;
          },
        }),
      },
    });
    configure({ limits: { maxStorageBuffersPerShaderStage: 12 } });
    const m = await loadFused();
    // add: t1 a b (3); each add after it binds two more arrays: 5, 7, 9; relu(out, t4) makes 10.
    const [t1, t2, t3, t4, out] = [zeros(4), zeros(4), zeros(4), zeros(4), zeros(4)];
    const [a, b, c, d, e] = [
      live(1, 2, 3, 4),
      live(1, 1, 1, 1),
      live(2, 2, 2, 2),
      live(3, 3, 3, 3),
      live(4, 4, 4, 4),
    ];
    const report = await fuse(() => {
      void m.add(t1, a, b);
      void m.add(t2, t1, c);
      void m.add(t3, t2, d);
      void m.add(t4, t3, e);
      void m.relu(out, t4);
    });
    expect(report.groups).toEqual([
      {
        calls: ['add', 'add', 'add', 'add', 'relu'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
    ]);
    expect(report).toMatchObject({ dispatches: 1, submissions: 1 });
    // Ten arrays and the uniform: one bind group of eleven resources.
    expect(gpu?.binds).toEqual([11]);
    expect(gpu?.flow).toEqual(['dispatch 1 1 1', 'submit']);
  });
});

// A scratch array of `vec4f` (change 0068): a chain of `array<vec4f>` maps whose intermediate is a
// scratch array of four-number elements. The planner holds it as a local of `vec4<f32>` when the
// group fuses, and makes a zeroed buffer of 16 bytes an element otherwise.
const VEC4 = `"use typeshade";
export function vadd(out: array<vec4f>, a: array<vec4f>, b: array<vec4f>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function vdouble(out: array<vec4f>, x: array<vec4f>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = x[i] * 2.;
  }
}
export function vcount(out: array<vec4f>, x: array<vec4f>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = x[i] * f32(x.length);
  }
}
export function relu4(out: array<f32>, x: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = max(x[i], 0.);
  }
}
export function ivec(out: array<vec4i>, x: array<vec4i>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = x[i];
  }
}
export function v3(out: array<vec3f>, x: array<vec3f>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = x[i];
  }
}
export function vsum(xs: array<vec4f>): f32 {
  let s = 0.;
  for (const v of xs) {
    s += v.x + v.y + v.z + v.w;
  }
  return s;
}
export function vlanes(xs: array<vec4f>): vec4f {
  let s = vec4(0.);
  for (let i: u32 = 0; i < xs.length; i++) {
    s += xs[i];
  }
  return s;
}
declare const sink: storage<array<f32>, "read_write">;
@compute([64]) export function fill(gid: builtin<"global_invocation_id">) {
  if (gid.x >= sink.length) {
    return;
  }
  sink[gid.x] = 1.;
}
`;
type Vec4Ops = {
  vadd: (...a: unknown[]) => Promise<void>;
  vdouble: (...a: unknown[]) => Promise<void>;
  vcount: (...a: unknown[]) => Promise<void>;
  relu4: (...a: unknown[]) => Promise<void>;
  ivec: (...a: unknown[]) => Promise<void>;
  v3: (...a: unknown[]) => Promise<void>;
  vsum: (...a: unknown[]) => Promise<number>;
  vlanes: (...a: unknown[]) => Promise<number[]>;
  fill: (...a: unknown[]) => Promise<void>;
};
const generatedVec4 = hostFace(VEC4, {
  fileName: '/app/vec4.shade.ts',
  runtime: RUNTIME,
  fuse: false,
});
expect(generatedVec4.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
const generatedVec4Fused = hostFace(VEC4, {
  fileName: '/app/vec4.shade.ts',
  runtime: RUNTIME,
  fuse: true,
});
expect(generatedVec4Fused.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
const loadVec4 = async (code: string): Promise<Vec4Ops> =>
  (await loadCode(code, 'vec4')) as unknown as Vec4Ops;

describe('a vec4f scratch array (proposal 0068)', () => {
  /** Two vectors: eight numbers. */
  const A = Float32Array.of(1, 2, 3, 4, 5, 6, 7, 8);
  const B = Float32Array.of(1, 1, 1, 1, 2, 2, 2, 2);
  /** `B` added to `A`, then doubled by `vdouble`. */
  const DOUBLED = Float32Array.of(4, 6, 8, 10, 14, 16, 18, 20);

  it('takes the element vec4f and holds 4 × length numbers, zeroed, on the CPU tier', async () => {
    const m = await loadVec4(generatedVec4.code!);
    const out = array(new Float32Array(8));
    let t: Buffer<vec4f> | undefined;
    const report = await fuse((scope) => {
      t = scope.scratch(2, 'vec4f');
      void m.vadd(t, array(A), array(B));
      void m.vdouble(out, t);
    });
    expect(Array.from((await out.read()) as Float32Array)).toEqual(Array.from(DOUBLED));
    expect(report.tier).toBe('cpu');
    expect(report.groups).toEqual([
      { calls: ['vadd'], fused: false, tier: 'cpu', dispatches: 0 },
      { calls: ['vdouble'], fused: false, tier: 'cpu', dispatches: 0 },
    ]);
    const state = residentState(t!) as ScratchState;
    expect(state).toBeInstanceOf(ScratchState);
    expect([state.phase, state.length, state.host, state.gpu]).toEqual([
      'done',
      8,
      undefined,
      undefined,
    ]);
  });

  it('holds zeros of 4 × length numbers when the plan starts', async () => {
    const m = await loadVec4(generatedVec4.code!);
    const out = array(new Float32Array(8));
    await fuse((scope) => {
      const t = scope.scratch(2, 'vec4f');
      void m.vdouble(out, t);
    });
    expect(Array.from((await out.read()) as Float32Array)).toEqual(new Array(8).fill(0));
  });

  it('refuses an element of the other vector widths, and a vec4f array for an f32 parameter', async () => {
    const m = await loadVec4(generatedVec4.code!);
    const out = array(new Float32Array(8));
    await expect(
      fuse((scope) => {
        scope.scratch(2, 'vec2f' as 'f32');
      }),
    ).rejects.toThrow(
      new TypeError(
        "scratch(): the element is 'f32', 'i32', 'u32' or 'vec4f'; got the string \"vec2f\".",
      ),
    );
    await expect(
      fuse((scope) => {
        const t = scope.scratch(2, 'vec4f');
        void m.relu4(out, t);
      }),
    ).rejects.toThrow(
      new TypeError(
        'relu4(): parameter "x" (array<f32>): got a scratch array of vec4f, which only an array<vec4f> takes.',
      ),
    );
  });

  it('fuses the two maps and holds the vec4f scratch array as a local of vec4<f32>', async () => {
    const dispatch = 'dispatch 1 1 1';
    let t: Buffer<vec4f> | undefined;
    let held: unknown[] = [];
    const gpu = fakeGpu({
      onSubmit: () => {
        const s = residentState(t!)!;
        held = [s.host, s.gpu];
      },
    });
    const m = await loadVec4(generatedVec4Fused.code!);
    const [a, b] = [array(A), array(B)];
    const out = array(new Float32Array(8));
    const report = await fuse((scope) => {
      t = scope.scratch(2, 'vec4f');
      void m.vadd(t, a, b);
      void m.vdouble(out, t);
    });
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 1,
      submissions: 1,
      groups: [
        {
          calls: ['vadd', 'vdouble'],
          fused: true,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
      ],
    });
    expect(gpu.flow).toEqual([dispatch, 'submit']);
    // One shader module with three storage bindings (a, b and out) and one local for t.
    expect(gpu.shaders).toHaveLength(1);
    const wgsl = gpu.shaders[0]!;
    expect(wgsl.match(/var<storage/g)).toHaveLength(3);
    expect(wgsl).toMatch(/var _fs\d+: vec4<f32>;/);
    // Nothing was made for t: no host array and no zeroed buffer.
    expect(held).toEqual([undefined, undefined]);
    expect(gpu.zeroed).toEqual([]);
    expect(gpu.made.filter((x) => x.size === 32)).toHaveLength(3);
  });

  it('keeps a vec4f scratch array a buffer of 16 bytes an element when a call names its length', async () => {
    const gpu = fakeGpu();
    const m = await loadVec4(generatedVec4Fused.code!);
    const out = array(new Float32Array(8));
    const report = await fuse((scope) => {
      const t = scope.scratch(2, 'vec4f');
      void m.vadd(t, array(A), array(B));
      void m.vcount(out, t);
    });
    expect(report.tier).toBe('webgpu');
    expect(report.groups).toEqual([
      {
        calls: ['vadd', 'vcount'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
    ]);
    // t names its length, so it stays a buffer of 16 bytes an element: a zeroed one of 32 bytes.
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]).toMatchObject({ size: 32, destroyed: true });
  });

  it('runs a vec4f chain on the CPU tier when WebGL2 is first: a loop over vec4f is not a WebGL2 loop', async () => {
    const m = await loadVec4(generatedVec4.code!);
    const out = array(new Float32Array(8));
    webgl.context = stubGl();
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const report = await fuse((scope) => {
        const t = scope.scratch(2, 'vec4f');
        void m.vadd(t, array(A), array(B));
        void m.vdouble(out, t);
      });
      expect(report.tier).toBe('cpu');
      expect(Array.from((await out.read()) as Float32Array)).toEqual(Array.from(DOUBLED));
    } finally {
      webgl.context = null;
      configure({});
    }
  });

  it('refuses a vec4f scratch array for a parameter of another vector element or width', async () => {
    const m = await loadVec4(generatedVec4.code!);
    const ints = array(new Int32Array(12));
    const floats3 = array(new Float32Array(9));
    for (const [call, out] of [
      [m.ivec, ints],
      [m.v3, floats3],
    ] as const)
      await expect(
        fuse((scope) => {
          const t = scope.scratch(3, 'vec4f');
          void call(out, t);
        }),
      ).rejects.toThrow(/got a scratch array of vec4f, which only an array<vec4f> takes\.$/);
  });

  it('counts vectors for .length of a vec4f scratch array on the CPU tier (Rule 8.23)', async () => {
    const m = await loadVec4(generatedVec4.code!);
    const out = array(new Float32Array(8));
    const report = await fuse((scope) => {
      const t = scope.scratch(2, 'vec4f');
      void m.vadd(t, array(A), array(B));
      void m.vcount(out, t);
    });
    expect(report.tier).toBe('cpu');
    // The scale is f32(t.length), which is 2 vectors and not 8 numbers.
    expect(Array.from((await out.read()) as Float32Array)).toEqual(Array.from(DOUBLED));
  });

  it('holds a vec4f scratch array in the helper of a group that ends in a reduction (F6)', async () => {
    const gpu = fakeGpu();
    const m = await loadVec4(generatedVec4Fused.code!);
    let sum: Promise<number> | undefined;
    const report = await fuse((scope) => {
      const t = scope.scratch(2, 'vec4f');
      void m.vadd(t, array(A), array(B));
      sum = m.vsum(t);
    });
    expect(report.groups).toEqual([
      {
        calls: ['vadd', 'vsum'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[256, 1, 1]],
      },
    ]);
    const wgsl = gpu.shaders[0]!;
    // The local is in the helper that runs the iterations, beside the other calls' prologue.
    expect(wgsl).toMatch(
      /fn fused_vadd_vsum_iteration_into\(_dst: ptr<function, vsum_loop0_Sums>, _k: u32, _live: bool\) \{\n  var _fs\d+: vec4<f32>;/,
    );
    // The bindings are a, b and the partials: none is for t.
    expect(wgsl.match(/var<storage/g)).toHaveLength(3);
    await expect(sum).resolves.toBe(0);
  });

  it('adds the vec4f sum of a reduction on the CPU tier', async () => {
    const m = await loadVec4(generatedVec4.code!);
    let sum: Promise<number> | undefined;
    await fuse((scope) => {
      const t = scope.scratch(2, 'vec4f');
      void m.vadd(t, array(A), array(B));
      sum = m.vsum(t);
    });
    // (1 + 2 + ... + 8) + (4 × 1 + 4 × 2) = 36 + 12.
    await expect(sum).resolves.toBe(48);
  });

  it('holds two vec4f scratch arrays as two locals of one group', async () => {
    const gpu = fakeGpu();
    const m = await loadVec4(generatedVec4Fused.code!);
    const out = array(new Float32Array(8));
    const report = await fuse((scope) => {
      const t = scope.scratch(2, 'vec4f');
      const u = scope.scratch(2, 'vec4f');
      void m.vadd(t, array(A), array(B));
      void m.vdouble(u, t);
      void m.vadd(out, u, t);
    });
    expect(report.groups).toEqual([
      {
        calls: ['vadd', 'vdouble', 'vadd'],
        fused: true,
        tier: 'webgpu',
        dispatches: 1,
        workgroupShapes: [[64, 1, 1]],
      },
    ]);
    const wgsl = gpu.shaders[0]!;
    expect(wgsl.match(/var _fs\d+: vec4<f32>;/g)).toHaveLength(2);
    expect(wgsl.match(/var<storage/g)).toHaveLength(3);
    expect(gpu.zeroed).toEqual([]);
  });

  it('keeps a vec4f scratch array a buffer when an entry call stands between its two calls', async () => {
    const gpu = fakeGpu();
    const m = await loadVec4(generatedVec4Fused.code!);
    const [out, sink] = [array(new Float32Array(8)), array(new Float32Array(8))];
    const report = await fuse((scope) => {
      const t = scope.scratch(2, 'vec4f');
      void m.vadd(t, array(A), array(B));
      void m.fill({ sink }, 1);
      void m.vdouble(out, t);
    });
    expect(report.dispatches).toBe(3);
    expect(report.groups.map((g) => g.calls)).toEqual([['vadd'], ['fill'], ['vdouble']]);
    // One zeroed buffer of 16 bytes for each of its two vectors, freed when the plan has run.
    expect(gpu.zeroed).toHaveLength(1);
    expect(gpu.zeroed[0]).toMatchObject({ size: 32, destroyed: true });
  });
});

// ─── change 0075: an entry call whose workgroup count a Resident holds ───────────────────────
// `entry(bindings, { indirect, offset? })`: on WebGPU the call records `dispatchWorkgroupsIndirect`
// with the array's device buffer at `4 × offset`, and reads nothing back; on the CPU tier and on
// WebGL2 the call reads the three counts from the host copy when it runs. `mark` writes the
// workgroup count it ran with into each element its invocations reach.
const COUNTED = `"use typeshade";
declare const marks: storage<array<u32>, "read_write">;
declare const words: storage<array<u32>>;
declare const table: storage<array<u32>, "read_write">;
@compute([2]) export function mark(
  gid: builtin<"global_invocation_id">,
  nw: builtin<"num_workgroups">,
) {
  if (gid.x < marks.length) {
    marks[gid.x] = nw.x + words[0];
  }
}
@compute([1]) export function peek(gid: builtin<"global_invocation_id">) {
  marks[gid.x] = table[gid.x];
}
`;
const generatedCounted = hostFace(COUNTED, { fileName: '/app/counted.shade.ts', runtime: RUNTIME });
expect(generatedCounted.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
const loadCounted = async (): Promise<Record<'mark' | 'peek', Call>> =>
  (await loadCode(generatedCounted.code!, 'counted')) as unknown as Record<'mark' | 'peek', Call>;
const words = (...xs: number[]): Uint32Array => Uint32Array.of(...xs);
/** The buffer the recording device made for a Resident, as it recorded it. */
const bufferOf = (r: object): MadeBuffer =>
  (residentState(r)!.gpu!.buffer as unknown as { record: MadeBuffer }).record;

describe('an indirect workgroup count, on a recording device (change 0075)', () => {
  it('counts an encoded zero-grid indirect command once without reading it (change 0121)', async () => {
    const gpu = fakeGpu();
    const c = await loadCounted();
    const counts = array(words(1, 0, 1));
    const report = await fuse(() => {
      void c.mark(
        { marks: array(new Uint32Array(4)), words: array(words(0)) },
        { indirect: counts },
      );
    });
    expect(gpu.flow).toEqual(['dispatchIndirect at 0', 'submit']);
    expect(gpu.commands.filter((c) => c.startsWith('copy'))).toEqual([]);
    expect(report.dispatches).toBe(1);
    expect(report.groups.map((g) => g.dispatches)).toEqual([1]);
  });
  it('records dispatchWorkgroupsIndirect with the array’s buffer at 4 × offset, and no dispatchWorkgroups', async () => {
    const gpu = fakeGpu();
    const c = await loadCounted();
    const counts = array(words(9, 9, 9, 2, 1, 1));
    const marks = array(new Uint32Array(8));
    await done(c.mark({ marks, words: words(5) }, { indirect: counts, offset: 3 }));
    const buffer = bufferOf(counts);
    expect(gpu.flow).toEqual(['dispatchIndirect at 12', 'submit']);
    expect(gpu.indirect).toEqual([{ record: buffer, offset: 12 }]);
    // The array is uploaded as a Resident binding is: its six words, once.
    expect<unknown>(new Uint32Array(buffer.contents!)).toEqual(words(9, 9, 9, 2, 1, 1));
    expect(buffer.writes).toHaveLength(1);
  });

  it('gives every Resident buffer the usage INDIRECT, 0x0100, a zeroed one among them (D3)', async () => {
    const gpu = fakeGpu();
    const c = await loadCounted();
    const counts = array(3, 'u32');
    const marks = array(new Uint32Array(8));
    await done(c.mark({ marks, words: words(5) }, { indirect: counts }));
    expect(bufferOf(counts).usage & 0x0100).toBe(0x0100);
    expect(bufferOf(counts).usage).toBe(RESIDENT_BUFFER);
    expect(bufferOf(marks).usage).toBe(RESIDENT_BUFFER);
    // A zeroed array is made zeroed, and nothing is uploaded to it.
    expect(bufferOf(counts).written).toBe(false);
    expect(gpu.flow).toEqual(['dispatchIndirect at 0', 'submit']);
  });

  it('uploads a newer host copy of the counts, and keeps a device copy as it is', async () => {
    fakeGpu();
    const c = await loadCounted();
    const counts = array(words(1, 1, 1));
    const marks = array(new Uint32Array(8));
    const call = () => c.mark({ marks, words: words(0) }, { indirect: counts });
    await done(call());
    await done(call());
    expect(bufferOf(counts).writes).toHaveLength(1);
    counts.set(words(2, 1, 1));
    await done(call());
    expect(bufferOf(counts).writes).toHaveLength(2);
    expect<unknown>(new Uint32Array(bufferOf(counts).contents!)).toEqual(words(2, 1, 1));
  });

  it('runs an indirect call in a scope as a group of its own, after the call that writes its counts, in one submission', async () => {
    const gpu = fakeGpu();
    const [m, c] = [await load(), await loadCounted()];
    const counts = array(new Uint32Array(3));
    const [marks, ws] = [array(new Uint32Array(8)), array(words(0))];
    const report = await fuse(() => {
      void m.uadd(counts, array(words(1, 1, 1)), array(words(1, 0, 0)));
      void c.mark({ marks, words: ws }, { indirect: counts });
    });
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 2,
      submissions: 1,
      groups: [
        {
          calls: ['uadd'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
        {
          calls: ['mark'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          why: 'uadd and mark run as two dispatches because mark is an entry call, which forms a group of its own',
          workgroupShapes: [[2, 1, 1]],
          indirect: true,
        },
      ],
    });
    expect(gpu.flow).toEqual(['dispatch 1 1 1', 'dispatchIndirect at 0', 'submit']);
    expect(gpu.indirect.map((d) => d.record)).toEqual([bufferOf(counts)]);
  });

  it('clears a pooled array of counts before the pass that reads them, in the plan’s submission', async () => {
    const gpu = fakeGpu();
    const c = await loadCounted();
    const counts = array(3, 'u32');
    const marks = array(new Uint32Array(8));
    await done(c.mark({ marks, words: words(0) }, { indirect: counts }));
    // What a `Device` does when it gives the array out again as zeros (change 0071).
    const state = residentState(counts)!;
    state.clearPending = true;
    pendingClears.set(state.gpu!.buffer, state);
    gpu.commands.length = 0;
    await done(c.mark({ marks, words: words(0) }, { indirect: counts }));
    // The recording encoder has no clearBuffer: the batch writes zeros to the buffer instead.
    expect<unknown>(bufferOf(counts).writes.map((w) => new Uint32Array(w.bytes))).toEqual([
      words(0, 0, 0),
    ]);
    expect(state.clearPending).toBe(false);
    expect(gpu.flow).toEqual(['dispatchIndirect at 0', 'submit']);
  });
});

describe('an indirect workgroup count on the CPU tier (change 0075)', () => {
  it('reads the counts that an earlier call of the same plan wrote, and runs that grid', async () => {
    const [m, c] = [await load(), await loadCounted()];
    const counts = array(new Uint32Array(3));
    const [marks, ws] = [array(new Uint32Array(8)), array(words(10))];
    const report = await fuse(() => {
      void m.uadd(counts, array(words(1, 1, 1)), array(words(1, 0, 0)));
      void c.mark({ marks, words: ws }, { indirect: counts });
    });
    // Two workgroups of two invocations: four elements, each holding 2 + 10.
    expect(await marks.read()).toEqual(words(12, 12, 12, 12, 0, 0, 0, 0));
    expect(report.tier).toBe('cpu');
    expect(report.dispatches).toBe(0);
    expect(report.groups[1]).toMatchObject({ calls: ['mark'], indirect: true });
    expect(report.groups[0]).not.toHaveProperty('indirect');
  });

  it('runs nothing for a count with a 0 in it, and does not throw', async () => {
    const [m, c] = [await load(), await loadCounted()];
    const counts = array(new Uint32Array(3));
    const [marks, ws] = [array(new Uint32Array(4)), array(words(10))];
    await fuse(() => {
      void m.uadd(counts, array(words(0, 1, 1)), array(words(0, 0, 0)));
      void c.mark({ marks, words: ws }, { indirect: counts });
    });
    expect(await marks.read()).toEqual(words(0, 0, 0, 0));
  });

  it('runs nothing for a count past the maxComputeWorkgroupsPerDimension of the configured device (D5)', async () => {
    const c = await loadCounted();
    configure({ runtime: { device: { limits: { maxComputeWorkgroupsPerDimension: 2 } } } });
    configure({ prefer: ['cpu'] });
    try {
      const counts = array(words(3, 1, 1));
      const marks = array(new Uint32Array(8));
      await done(c.mark({ marks, words: words(0) }, { indirect: counts }));
      expect(await marks.read()).toEqual(new Uint32Array(8));
      counts.set(words(2, 1, 1));
      await done(c.mark({ marks, words: words(0) }, { indirect: counts }));
      expect(await marks.read()).toEqual(words(2, 2, 2, 2, 0, 0, 0, 0));
    } finally {
      configure({});
    }
  });

  it('takes a counts array that the entry only reads as a binding', async () => {
    const c = await loadCounted();
    const counts = array(words(1, 1, 1));
    const marks = array(new Uint32Array(4));
    await done(c.mark({ marks, words: counts }, { indirect: counts }));
    expect(await marks.read()).toEqual(words(2, 2, 0, 0));
  });
});

describe('an indirect workgroup count on WebGL2 (change 0075, D4)', () => {
  it('reports zero group commands when the indirect grid contains zero (change 0121)', async () => {
    const c = await loadCounted();
    const grids: unknown[] = [];
    webgl.context = stubGl();
    glCompute.run = async (...args: unknown[]) => {
      grids.push(args);
      return { passes: 1 };
    };
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const counts = array(words(1, 0, 1));
      const report = await fuse(() => {
        void c.mark(
          { marks: array(new Uint32Array(4)), words: array(words(0)) },
          { indirect: counts },
        );
      });
      expect(grids).toEqual([]);
      expect(report.dispatches).toBe(0);
      expect(report.groups.map((g) => g.dispatches)).toEqual([0]);
    } finally {
      glCompute.run = null;
      webgl.context = null;
      configure({});
    }
  });
  it('runs the grid that the host copy holds, and nothing for a count with a 0 in it', async () => {
    const c = await loadCounted();
    const grids: unknown[] = [];
    webgl.context = stubGl();
    glCompute.run = async (...a: unknown[]) => {
      grids.push((a[2] as { workgroups: unknown }).workgroups);
      return { passes: 1 };
    };
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const counts = array(words(7, 3, 2, 1, 0, 1));
      const marks = array(new Uint32Array(4));
      const report = await fuse(() => {
        void c.mark({ marks, words: array(words(0)) }, { indirect: counts });
      });
      expect(report).toMatchObject({ tier: 'webgl2', dispatches: 1, submissions: 0 });
      expect(report.groups[0]!.indirect).toBe(true);
      await done(c.mark({ marks, words: words(0) }, { indirect: counts, offset: 3 }));
      // The second grid has a 0 in it, so the pass program never ran for it.
      expect(grids).toEqual([[7, 3, 2]]);
    } finally {
      glCompute.run = null;
      webgl.context = null;
      configure({});
    }
  });
});

describe('what an indirect workgroup count refuses (change 0075, item 9)', () => {
  const marks = () => array(new Uint32Array(4));

  it('refuses an array that is not a Buffer<u32>, naming workgroups.indirect', async () => {
    const c = await loadCounted();
    const at = 'mark(): "workgroups.indirect"';
    await expect(
      attempt(() => c.mark({ marks: marks(), words: words(0) }, { indirect: new Uint32Array(3) })),
    ).rejects.toThrow(
      new TypeError(`${at} is a Buffer<u32> that holds the workgroup counts; got a Uint32Array.`),
    );
    await expect(
      attempt(() =>
        c.mark({ marks: marks(), words: words(0) }, { indirect: array(new Float32Array(3)) }),
      ),
    ).rejects.toThrow(new TypeError(`${at} is a Buffer<u32>; got a Buffer of a Float32Array.`));
    // A zeroed array of another element is refused by the zeros it would hold.
    await expect(
      attempt(() => c.mark({ marks: marks(), words: words(0) }, { indirect: array(3, 'i32') })),
    ).rejects.toThrow(new TypeError(`${at} is a Buffer<u32>; got a Buffer of a Int32Array.`));
  });

  it('refuses an offset that is not a whole number from 0, and three counts past the array, with both numbers', async () => {
    const c = await loadCounted();
    const call = (indirect: unknown, offset?: unknown) =>
      c.mark(
        { marks: marks(), words: words(0) },
        offset === undefined ? { indirect } : { indirect, offset },
      );
    await expect(attempt(() => call(array(words(1, 1))))).rejects.toThrow(
      new TypeError(
        'mark(): "workgroups.offset" is 0, and the three counts from it need 3 elements; the array holds 2.',
      ),
    );
    await expect(attempt(() => call(array(words(1, 1, 1)), 1))).rejects.toThrow(
      new TypeError(
        'mark(): "workgroups.offset" is 1, and the three counts from it need 4 elements; the array holds 3.',
      ),
    );
    for (const [offset, got] of [
      [1.5, 'number 1.5'],
      [-1, 'number -1'],
      ['3', 'the string "3"'],
    ] as const)
      await expect(attempt(() => call(array(words(1, 1, 1, 1)), offset))).rejects.toThrow(
        new TypeError(
          `mark(): "workgroups.offset" counts elements of the indirect array, so it is a whole number from 0; got ${got}.`,
        ),
      );
  });

  it('refuses an object with another key, or with no indirect, as it refuses a wrong count', async () => {
    const c = await loadCounted();
    const wrong = new TypeError(
      'mark(): "workgroups" is a number, [x, y?, z?] of workgroups, or { indirect, offset? }; got an object.',
    );
    const counts = array(words(1, 1, 1));
    await expect(
      attempt(() => c.mark({ marks: marks(), words: words(0) }, { indirect: counts, count: 1 })),
    ).rejects.toThrow(wrong);
    await expect(
      attempt(() => c.mark({ marks: marks(), words: words(0) }, { offset: 0 })),
    ).rejects.toThrow(wrong);
  });

  it('refuses a counts array that the entry also writes, or binds read_write, and takes one it only reads', async () => {
    const c = await loadCounted();
    const counts = array(words(1, 1, 1, 0));
    await expect(
      attempt(() => c.mark({ marks: counts, words: words(0) }, { indirect: counts })),
    ).rejects.toThrow(
      new TypeError(
        'mark(): "workgroups.indirect" is also binding "marks", which the entry writes. WebGPU cannot read the counts from a buffer that the same dispatch writes, so pass another Buffer.',
      ),
    );
    await expect(
      attempt(() => c.peek({ marks: marks(), table: counts }, { indirect: counts })),
    ).rejects.toThrow(
      new TypeError(
        'peek(): "workgroups.indirect" is also binding "table", which the entry binds read_write. WebGPU cannot read the counts from a buffer that the same dispatch writes, so pass another Buffer.',
      ),
    );
    const out = marks();
    // A refused call leaves counts as it was; a fresh one is the independent valid case.
    const healthy = array(words(1, 1, 1, 0));
    await c.mark({ marks: out, words: healthy }, { indirect: healthy });
    expect(await out.read()).toEqual(words(2, 2, 0, 0));
  });

  it('refuses a disposed Buffer, with the words of a disposed one', async () => {
    const c = await loadCounted();
    const counts = array(words(1, 1, 1));
    counts.dispose();
    await expect(
      attempt(() => c.mark({ marks: marks(), words: words(0) }, { indirect: counts })),
    ).rejects.toThrow(
      new TypeError(
        'mark(): "workgroups.indirect": this Buffer was disposed; make a new one with array().',
      ),
    );
  });

  it('refuses a scratch array of a scope, which only a kernel call takes, from the body', async () => {
    const c = await loadCounted();
    await expect(
      fuse((scope) => {
        void c.mark(
          { marks: marks(), words: array(words(0)) },
          { indirect: scope.scratch(3, 'u32') },
        );
      }),
    ).rejects.toThrow(
      new TypeError(
        'mark(): "workgroups.indirect" is a scratch array. Only the kernel calls in the body of the fuse() scope that made it may take it.',
      ),
    );
  });

  it('runs none of a plan whose indirect call is refused', async () => {
    const [m, c] = [await load(), await loadCounted()];
    const x = live(1, 2);
    await expect(
      fuse(() => {
        void m.bump(x);
        void c.mark({ marks: marks(), words: array(words(0)) }, { indirect: array(words(1)) });
      }),
    ).rejects.toThrow(
      'mark(): "workgroups.offset" is 0, and the three counts from it need 3 elements; the array holds 1.',
    );
    await expect(x.read()).rejects.toThrow(/workgroups\.offset/);
  });
});

describe('the plan record of an indirect entry call (change 0075)', () => {
  it('reads the counts array, and depends on the call that wrote it last', () => {
    const exp = generatedCounted.exports!.find((x) => x.name === 'mark');
    if (exp?.kind !== 'compute') throw new Error('mark is not an entry');
    const e = exp.entry as unknown as ComputeEntry;
    const by = (name: string): EntryBinding =>
      e.bindings.find((b) => b.name === name) as EntryBinding;
    const [counts, marksR, ws] = [
      array(new Uint32Array(3)),
      array(new Uint32Array(4)),
      array(words(0)),
    ];
    const plan = buildPlan([
      { k: faceOf('uadd'), args: [counts, words(1, 1, 1), words(0, 0, 0)] },
      {
        e,
        states: new Map([
          [by('marks'), residentState(marksR)!],
          [by('words'), residentState(ws)!],
        ]),
        indirect: residentState(counts)!,
      },
    ]);
    expect(plan.calls).toEqual([
      { name: 'uadd', loops: ['uadd_loop0'], reads: [], writes: [0] },
      { name: 'mark', loops: [e.fn], reads: [2, 0], writes: [1], indirect: true },
    ]);
    expect(plan.dependencies).toEqual([{ from: 0, to: 1, resident: 0, kind: 'read-after-write' }]);
    // The array read as a binding too is one read.
    const twice = buildPlan([
      {
        e,
        states: new Map([[by('words'), residentState(ws)!]]),
        indirect: residentState(ws)!,
      },
    ]);
    expect(twice.calls[0]!.reads).toEqual([0]);
  });
});

// ─── stores after the loops (change 0094) ─────────────────────────────────────────────────────

const STORE_OPS = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = xs[i] * 2.;
  }
}
export function sumInto(xs: array<f32>, sums: array<f32>) {
  let s = 0.;
  for (let i: u32 = 0; i < xs.length; i++) {
    s += xs[i];
  }
  sums[0] = s;
}
export function sumBoth(xs: array<f32>, sums: array<f32>): f32 {
  let s = 0.;
  for (let i: u32 = 0; i < xs.length; i++) {
    s += xs[i];
  }
  sums[0] = s;
  return s;
}
export function plan(count: array<u32>, wg: array<u32>) {
  wg[0] = (count[0] + 63) / 64;
}
export function mark(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = xs[i] + 1.;
  }
  out[0] = 9.;
}
`;
const storesGenerated = hostFace(STORE_OPS, {
  fileName: '/app/stores.shade.ts',
  runtime: RUNTIME,
  fuse: true,
});
expect(storesGenerated.diagnostics.filter((d) => d.category === 'error')).toEqual([]);

describe('stores after the loops in a fuse scope (change 0094, Rule 11.13)', () => {
  const loadStores = async (): Promise<Record<string, Call>> =>
    (await loadCode(storesGenerated.code!, 'stores')) as unknown as Record<string, Call>;
  const copies = (gpu: ReturnType<typeof fakeGpu>): string[] =>
    gpu.commands.filter((c) => c.startsWith('copy'));

  it('dispatches the entry that stores after the loop and its fold, in the one submission, and reads nothing back', async () => {
    const gpu = fakeGpu();
    const m = await loadStores();
    const xs = live(...Array.from({ length: 300 }, (_, i) => i % 7));
    const ys = zeros(300);
    const sums = zeros(1);
    const report = await fuse(() => {
      void m.scale!(ys, xs);
      void m.sumInto!(ys, sums);
      void m.scale!(ys, xs);
    });
    // scale: 5 workgroups of 64; sumInto: 2 workgroups of 256, one fold level, then its stores.
    expect(gpu.flow).toEqual([
      'dispatch 5 1 1',
      'dispatch 2 1 1',
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'dispatch 5 1 1',
      'submit',
    ]);
    // A function that stores its sum and returns nothing reads nothing back.
    expect(copies(gpu)).toEqual([]);
    expect(report).toMatchObject({ tier: 'webgpu', dispatches: 5, submissions: 1 });
    expect(report.groups.map((g) => g.dispatches)).toEqual([1, 3, 1]);
    expect(report.groups.reduce((n, g) => n + g.dispatches, 0)).toBe(report.dispatches);
    expect(report.groups.map((g) => g.why)).toEqual([
      undefined,
      'scale and sumInto run as two dispatches because sumInto stores into an array after its loops',
      'sumInto and scale run as two dispatches because sumInto stores into an array after its loops',
    ]);
    // The partials the entry that stores read are freed once the plan has run.
    expect(batchMade(gpu).every((b) => b.destroyed)).toBe(true);
  });

  it('reads the folded value back once for a function that also returns it', async () => {
    const gpu = fakeGpu();
    const m = await loadStores();
    const [xs, sums] = [live(1, 2, 3, 4), zeros(1)];
    await fuse(() => void m.sumBoth!(xs, sums));
    // One workgroup and no fold level, then the stores; the folded slot is copied for the result.
    expect(gpu.flow).toEqual(['dispatch 1 1 1', 'dispatch 1 1 1', 'submit']);
    expect(copies(gpu)).toEqual(['copy 4 at 0']);
  });

  it('runs a function with no loop as one dispatch of one invocation (decision D7)', async () => {
    const gpu = fakeGpu();
    const m = await loadStores();
    const count = array(new Uint32Array([130]));
    const wg = array(new Uint32Array(1));
    const report = await fuse(() => void m.plan!(count, wg));
    expect(gpu.flow).toEqual(['dispatch 1 1 1', 'submit']);
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 1,
      submissions: 1,
      groups: [
        { calls: ['plan'], fused: false, tier: 'webgpu', dispatches: 1, workgroupShapes: [] },
      ],
    });
  });

  it('submits the stores after the loops outside a scope, and frees what they read', async () => {
    const gpu = fakeGpu();
    const m = await loadStores();
    const [xs, sums] = [live(1, 2, 3, 4), zeros(1)];
    void m.sumInto!(xs, sums);
    await kernelQueue.idle();
    // The loop is a submission of its own outside a scope, as it always was; then the stores.
    expect(gpu.flow).toEqual(['dispatch 1 1 1', 'submit', 'dispatch 1 1 1', 'submit']);
    expect(copies(gpu)).toEqual([]);
    expect(batchMade(gpu).every((b) => b.destroyed)).toBe(true);
  });

  it('draws the loop on WebGL2 and runs the stores on the CPU tier over the host copy after it', async () => {
    const m = await loadStores();
    const [out, xs] = [live(-1, -1, -1, -1), live(1, 2, 3, 4)];
    // The stand-in context draws nothing: what changes is what the stores after the loop wrote.
    webgl.context = stubGl();
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const report = await fuse(() => void m.mark!(out, xs));
      expect(report).toEqual({
        webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
        tier: 'webgl2',
        dispatches: 1,
        submissions: 0,
        groups: [{ calls: ['mark'], fused: false, tier: 'webgl2', dispatches: 1 }],
      });
      expect([...((await out.read()) as Float32Array)]).toEqual([9, -1, -1, -1]);
    } finally {
      webgl.context = null;
      configure({});
    }
  });

  it('runs the stores on the next tier when their entry binds more storage buffers than the device allows', async () => {
    fakeGpu({ storageBuffers: 2 });
    const m = await loadStores();
    // sumInto's entry that stores binds xs, sums and the loop's partials: three.
    const [xs, sums] = [live(1, 2, 3, 4), zeros(1)];
    const report = await fuse(() => void m.sumInto!(xs, sums));
    expect(report.tier).toBe('cpu');
    expect([...((await sums.read()) as Float32Array)]).toEqual([10]);
    configure({ prefer: ['webgpu'] });
    try {
      void m.sumInto!(xs, sums);
      await expect(sums.read()).rejects.toThrow(
        'sumInto(): no tier it may use can run it (webgpu: its stores after the loops bind 3 storage buffers, and the device allows 2).',
      );
    } finally {
      configure({});
    }
  });

  it('reports the call that WebGPU refuses for its stores on the CPU tier it ran on, with no workgroup and the reason of each tier before it (change 0118)', async () => {
    fakeGpu({ storageBuffers: 2 });
    const m = await loadStores();
    const [xs, ys, sums] = [live(1, 2, 3, 4), zeros(4), zeros(1)];
    const report = await fuse(() => {
      void m.scale!(ys, xs);
      void m.sumInto!(ys, sums);
    });
    // The plan settles the tier `runChecked` runs the call on: the stores bind three storage
    // buffers on a device that allows two, a loop that reduces is not supported yet on the WebGL2
    // tier (Rule 11.8), and the CPU tier runs it.
    expect(report).toEqual({
      webgpuScratch: { allocations: 0, allocatedBytes: 0, reuses: 0, reusedBytes: 0 },
      tier: 'webgpu',
      dispatches: 1,
      submissions: 2,
      groups: [
        {
          calls: ['scale'],
          fused: false,
          tier: 'webgpu',
          dispatches: 1,
          workgroupShapes: [[64, 1, 1]],
        },
        {
          calls: ['sumInto'],
          fused: false,
          tier: 'cpu',
          dispatches: 0,
          why: 'sumInto runs on the CPU, its stores after the loops bind 3 storage buffers, and the device allows 2; it runs on the CPU, loop 1 reduces, which the WebGL2 tier does not support yet (Rule 11.8)',
        },
      ],
    } satisfies FuseReport);
  });

  it('stores on the CPU tier what the function stores, where there is no WebGPU', async () => {
    const m = await loadStores();
    const [xs, sums] = [live(1, 2, 3, 4), zeros(1)];
    const report = await fuse(() => void m.sumInto!(xs, sums));
    expect(report.tier).toBe('cpu');
    expect([...((await sums.read()) as Float32Array)]).toEqual([10]);
    const count = array(new Uint32Array([130]));
    const wg = array(new Uint32Array(1));
    await fuse(() => void m.plan!(count, wg));
    expect([...((await wg.read()) as Uint32Array)]).toEqual([3]);
  });
});

// ─── a push after a held length (change 0094, stage 2) ────────────────────────────────────────

const HELD_OPS = `"use typeshade";
export function scale(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = xs[i] * 2.;
  }
}
export function keepAbove(xs: array<f32>, t: f32, list: array<u32>): void {
  for (let i: u32 = 0; i < xs.length; i++) {
    if (xs[i] > t) {
      list.push(i);
    }
  }
}
export function keepFirst(xs: array<f32>, n: u32, list: array<u32>): u32 {
  for (let i: u32 = 0; i < n; i++) {
    if (xs[i] > 0.) {
      list.push(i);
    }
  }
  return list.length;
}
export function fromCount(count: array<u32>, out: array<u32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = count[0] + i;
  }
}
export function both(xs: array<u32>, out: array<u32>): u32 {
  for (let i: u32 = 0; i < xs.length; i++) {
    out.push(xs[i]);
  }
  for (let i: u32 = 0; i < xs.length; i++) {
    out.push(i);
  }
  return out.length;
}
export function keepMark(xs: array<f32>, list: array<u32>, done: array<u32>) {
  for (let i: u32 = 0; i < xs.length; i++) {
    if (xs[i] > 0.) {
      list.push(i);
    }
  }
  done[0] = 1;
}
`;
const heldGenerated = hostFace(HELD_OPS, {
  fileName: '/app/held.shade.ts',
  runtime: RUNTIME,
  fuse: true,
});
expect(heldGenerated.diagnostics.filter((d) => d.category === 'error')).toEqual([]);

describe('a push after a held length in a fuse scope (change 0094, Rule 11.13)', () => {
  const loadHeld = async (): Promise<Record<string, Call>> =>
    (await loadCode(heldGenerated.code!, 'held')) as unknown as Record<string, Call>;
  const copies = (gpu: ReturnType<typeof fakeGpu>): string[] =>
    gpu.commands.filter((c) => c.startsWith('copy'));
  const heldFace = (name: string): KernelFace => {
    const e = heldGenerated.exports!.find((x) => x.name === name);
    if (e?.kind !== 'kernel') throw new Error(`${name} is ${e?.kind}`);
    return e.face;
  };

  it('runs the call in a group of its own in the one submission, reads nothing back, and the reader of the word after it', async () => {
    const gpu = fakeGpu();
    const m = await loadHeld();
    const xs = live(...Array.from({ length: 300 }, (_, i) => i % 3));
    const ys = zeros(300);
    const list = array(new Uint32Array(400));
    const count = array(words(5));
    const out = array(new Uint32Array(300));
    const report = await fuse(() => {
      void m.scale!(ys, xs);
      void m.keepAbove!(ys, 0.5, { array: list, length: count });
      void m.fromCount!(count, out);
    });
    // scale; keepAbove's count, scan and store; fromCount, which reads the new length.
    expect(gpu.flow).toEqual([
      'dispatch 5 1 1',
      'dispatch 5 1 1',
      'dispatch 1 1 1',
      'dispatch 5 1 1',
      'dispatch 5 1 1',
      'submit',
    ]);
    // A call that returns nothing reads nothing back: the new length stays in the word.
    expect(copies(gpu)).toEqual([]);
    expect(report).toMatchObject({ tier: 'webgpu', dispatches: 5, submissions: 1 });
    expect(report.groups.map((g) => g.dispatches)).toEqual([1, 3, 1]);
    expect(report.groups.reduce((n, g) => n + g.dispatches, 0)).toBe(report.dispatches);
    expect(report.groups.map((g) => g.why)).toEqual([
      undefined,
      'scale and keepAbove run as two dispatches because keepAbove pushes after a held length',
      'keepAbove and fromCount run as two dispatches because keepAbove pushes after a held length',
    ]);
    // The call ran the second WGSL text, whose scan reads and writes the word.
    expect(
      gpu.shaders.some((w) => w.includes('keepAbove_len0[keepAbove_args._off0] = _acc;')),
    ).toBe(true);
    // The slots of the push are freed once the plan has run.
    expect(batchMade(gpu).every((b) => b.destroyed)).toBe(true);
  });

  it('records the held length as a read and a write of the call (decisions D3 and D4)', () => {
    const [ys, list, count, out] = [
      zeros(3),
      array(new Uint32Array(4)),
      array(words(0)),
      array(new Uint32Array(3)),
    ];
    const plan = buildPlan([
      { k: heldFace('keepAbove'), args: [ys, 0.5, { array: list, length: count }] },
      { k: heldFace('fromCount'), args: [count, out] },
    ]);
    expect(plan.calls).toEqual([
      { name: 'keepAbove', loops: ['keepAbove_loop0'], reads: [0], writes: [1, 2] },
      { name: 'fromCount', loops: ['fromCount_loop0'], reads: [2], writes: [3] },
    ]);
    expect(plan.dependencies).toEqual([{ from: 0, to: 1, resident: 2, kind: 'read-after-write' }]);
  });

  it('reads the new length back for a call that returns it, and runs the scan alone for a loop of no iteration', async () => {
    const gpu = fakeGpu();
    const m = await loadHeld();
    const xs = live(1, 2, 3, 4);
    const list = array(new Uint32Array(4));
    const count = array(words(2));
    await fuse(() => {
      void m.keepFirst!(xs, 4, { array: list, length: count });
      void m.keepFirst!(xs, 0, { array: list, length: count });
    });
    // Four iterations: count, scan, store, and the total read back; none: the scan alone, and
    // slot 0, the held length, read back.
    expect(gpu.flow).toEqual([
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'submit',
    ]);
    expect(copies(gpu)).toEqual(['copy 4 at 16', 'copy 4 at 0']);
    expect(batchMade(gpu).every((b) => b.destroyed)).toBe(true);
  });

  it('runs two loops that push onto one array from one word, a zeroed word of the call when it holds none', async () => {
    const gpu = fakeGpu();
    const m = await loadHeld();
    const xs = array(words(7, 8, 9));
    const out = array(new Uint32Array(8));
    await fuse(() => void m.both!(xs, out));
    expect(gpu.flow).toEqual([
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'submit',
    ]);
    // The word the call made, one u32 of zeros, is freed with the slots once the plan has run.
    expect(batchMade(gpu).filter((b) => b.size === 4)).not.toHaveLength(0);
    expect(batchMade(gpu).every((b) => b.destroyed)).toBe(true);
  });

  it('runs the stores after the loop from the second WGSL text, as the loop runs', async () => {
    const gpu = fakeGpu();
    const m = await loadHeld();
    const [xs, list, count, done] = [
      live(1, 0, 3),
      array(new Uint32Array(4)),
      array(words(1)),
      array(new Uint32Array(1)),
    ];
    await fuse(() => void m.keepMark!(xs, { array: list, length: count }, done));
    // The count, scan and store of the push, then the entry that stores, in one submission.
    expect(gpu.flow).toEqual([
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'dispatch 1 1 1',
      'submit',
    ]);
    // The first text has no length word, so every module the call made is the second text's.
    const held = heldFace('keepMark').gpu!.held!.wgsl;
    expect(heldFace('keepMark').gpu!.words).toBeUndefined();
    expect(gpu.shaders.length).toBeGreaterThan(0);
    expect(gpu.shaders.every((w) => w === held)).toBe(true);
  });
});

const RANGE_OPS = `"use typeshade";
export function keepAbove(xs: array<f32>, t: f32, list: array<u32>): void {
  for (let i: u32 = 0; i < xs.length; i++) {
    if (xs[i] > t) {
      list.push(i);
    }
  }
}
export function gather(count: array<u32>, list: array<u32>, xs: array<f32>, out: array<f32>): void {
  const n: u32 = count[0];
  for (let j: u32 = 0; j < n; j++) {
    out[j] = xs[list[j]];
  }
}
export function twice(count: array<u32>, out: array<u32>, more: array<u32>): void {
  for (let j: u32 = 0; j < count[0]; j++) {
    out[j] = j;
  }
  for (let j: u32 = 0; j < out[0] + 3; j++) {
    more[j] = j * 2;
  }
}
export function sumTo(count: array<u32>, xs: array<f32>): f32 {
  let s = 0.;
  for (let j: u32 = 0; j < count[0]; j++) {
    s += xs[j];
  }
  return s;
}
export function sevenFrom(xs: array<f32>, out: array<f32>, more: array<f32>, b: array<f32>, c: array<f32>, d: array<f32>, e: array<f32>, count: array<u32>) {
  for (let j: u32 = 0; j < count[0]; j++) {
    out[j] = xs[j] + more[j] + b[j] + c[j] + d[j] + e[j];
  }
}
`;
const rangeGenerated = hostFace(RANGE_OPS, {
  fileName: '/app/range.shade.ts',
  runtime: RUNTIME,
  fuse: true,
});
expect(rangeGenerated.diagnostics.filter((d) => d.category === 'error')).toEqual([]);

describe('a trip count the device holds, on a recording device (change 0094, Rules 11.8 and 11.13)', () => {
  const loadRange = async (): Promise<Record<string, Call>> =>
    (await loadCode(rangeGenerated.code!, 'range')) as unknown as Record<string, Call>;
  const copies = (gpu: ReturnType<typeof fakeGpu>): string[] =>
    gpu.commands.filter((c) => c.startsWith('copy'));
  const rangeFace = (name: string): KernelFace => {
    const e = rangeGenerated.exports!.find((x) => x.name === name);
    if (e?.kind !== 'kernel') throw new Error(`${name} is ${e?.kind}`);
    return e.face;
  };

  it('runs the range entry, then the loop from the counts it wrote, in the one submission, and reads nothing back', async () => {
    const gpu = fakeGpu();
    const m = await loadRange();
    const xs = live(...Array.from({ length: 300 }, (_, i) => i % 3));
    const list = array(new Uint32Array(400));
    const count = array(words(0));
    const out = zeros(400);
    const report = await fuse(() => {
      void m.keepAbove!(xs, 0.5, { array: list, length: count });
      void m.gather!(count, list, xs, out);
    });
    // keepAbove's count, scan and store; gather's range entry, then its loop, indirectly.
    expect(gpu.flow).toEqual([
      'dispatch 5 1 1',
      'dispatch 1 1 1',
      'dispatch 5 1 1',
      'dispatch 1 1 1',
      'dispatchIndirect at 8',
      'submit',
    ]);
    expect(copies(gpu)).toEqual([]);
    // The range entry and the indirect dispatch count once each (decision D3).
    expect(report).toMatchObject({ tier: 'webgpu', dispatches: 5, submissions: 1 });
    expect(report.groups.map((g) => g.why)).toEqual([
      undefined,
      'keepAbove and gather run as two dispatches because gather reads its trip count from an array',
    ]);
    // The report's indirect field is an entry call's, and is not set for a kernel group (D4).
    expect(report.groups.every((g) => g.indirect === undefined)).toBe(true);
    // The trip buffer: STORAGE and INDIRECT, 8 words, and freed once the plan has run.
    const trips = gpu.made.filter((b) => b.size === 32 && (b.usage & 0x0100) !== 0);
    expect(trips).toHaveLength(1);
    expect(trips[0]!.usage & STORAGE).toBe(STORAGE);
    expect(trips[0]!.written).toBe(false);
    expect(gpu.indirect.map((d) => d.record)).toEqual([trips[0]]);
    expect(trips[0]!.destroyed).toBe(true);
  });

  it('keeps such a call a group of its own, with its reason (F1)', async () => {
    fakeGpu();
    const m = await loadRange();
    const count = array(words(3));
    const [a, b, c] = [
      array(new Uint32Array(4)),
      array(new Uint32Array(4)),
      array(new Uint32Array(4)),
    ];
    const report = await fuse(() => {
      void m.twice!(count, a, b);
      void m.twice!(count, c, b);
    });
    expect(report.groups.map((g) => g.why)).toEqual([
      undefined,
      'twice and twice run as two dispatches because twice reads its trip count from an array',
    ]);
    expect(rangeFace('twice').fuse).toBeUndefined();
  });

  it('runs the range entry of a second loop after the first loop, each from its own counts', async () => {
    const gpu = fakeGpu();
    const m = await loadRange();
    const count = array(words(3));
    const [out, more] = [array(new Uint32Array(4)), array(new Uint32Array(8))];
    await fuse(() => void m.twice!(count, out, more));
    expect(gpu.flow).toEqual([
      'dispatch 1 1 1',
      'dispatchIndirect at 8',
      'dispatch 1 1 1',
      'dispatchIndirect at 40',
      'submit',
    ]);
    const k = rangeFace('twice');
    expect(k.gpu!.loops.map((l) => l.device)).toEqual([
      { entry: 'twice_range0', at: 0 },
      { entry: 'twice_range1', at: 8 },
    ]);
    // No host check of the writes: a write past the end is dropped (decision D2).
    expect(k.gpu!.loops.map((l) => l.checks)).toEqual([[], []]);
  });

  it('runs a call outside a scope as one submission of the range entry and the loop', async () => {
    const gpu = fakeGpu();
    const m = await loadRange();
    const out = new Float32Array(4);
    await m.gather!(words(2), words(1, 0), Float32Array.of(5, 6), out);
    expect(gpu.flow).toEqual(['dispatch 1 1 1', 'dispatchIndirect at 8', 'submit']);
    // The array the loop writes is uploaded and read back, as for any call over host arrays.
    expect(copies(gpu)).toHaveLength(1);
    expect(batchMade(gpu).every((b) => b.destroyed)).toBe(true);
  });

  it('runs a loop that reduces over such a range on the CPU tier, and says why', async () => {
    const gpu = fakeGpu();
    const m = await loadRange();
    expect(rangeFace('sumTo').noGpu).toBe(
      'loop 1 reduces "s" over a trip count it reads from an array, and the call sizes the partials of a reduction from a trip count the host knows',
    );
    expect(await m.sumTo!(words(2), Float32Array.of(1, 2, 4))).toBe(3);
    expect(gpu.flow).toEqual([]);
    expect(rangeGenerated.view).toContain(
      'It runs on the CPU only: loop 1 reduces "s" over a trip count it reads from an array',
    );
  });

  it('runs on the next tier, with the reason, when its entries bind more storage buffers than the device allows', async () => {
    const gpu = fakeGpu({ storageBuffers: 8 });
    const m = await loadRange();
    const f = () => Float32Array.of(1, 2);
    const out = new Float32Array(2);
    await m.sevenFrom!(f(), out, f(), f(), f(), f(), f(), words(2));
    expect(gpu.flow).toEqual([]);
    expect([...out]).toEqual([6, 12]);
    configure({ prefer: ['webgpu'] });
    try {
      await expect(m.sevenFrom!(f(), out, f(), f(), f(), f(), f(), words(2))).rejects.toThrow(
        'sevenFrom(): no tier it may use can run it (webgpu: loop 1 reads its trip count from an array, and its entries bind 9 storage buffers, which the device allows 8).',
      );
    } finally {
      configure({});
    }
  });

  it('draws on WebGL2 the iterations of the range the host copies give, inside the array it writes', async () => {
    const m = await loadRange();
    webgl.context = stubGl();
    configure({ prefer: ['webgl2', 'cpu'] });
    try {
      const [list, xs, out] = [array(words(1, 0, 1)), live(5, 6), zeros(2)];
      // A trip count of 0 draws nothing; one of 3 over an array of 2 draws its first 2.
      const none = await fuse(() => void m.gather!(array(words(0)), list, xs, out));
      expect(none).toMatchObject({ tier: 'webgl2', dispatches: 0 });
      const three = await fuse(() => void m.gather!(array(words(3)), list, xs, out));
      expect(three).toMatchObject({ tier: 'webgl2', dispatches: 1 });
      expect(rangeFace('gather').gl).toBeDefined();
    } finally {
      webgl.context = null;
      configure({});
    }
  });
});

// Today's fuse() records no resource (change 0138, milestone 4): a kernel call or an entry call that
// takes a Buffer or a Uniform in the body throws a TypeError at the call, which names the parameter
// or the binding (Rules 8.24 and 11.13), as the scope's other refusals do. The host view types the
// call `void`, so a rejected promise would reach the author only as an unhandled rejection.
const RESOURCES = `"use typeshade";

export class Particle {
  pos: vec3 = vec3(0.);
  life: f32 = 0.;
}

export class Params {
  dt: f32 = 0.;
  drag: f32 = 0.;
}

export declare const cam: uniform<Params>;
export declare const lives: storage<array<f32>, "read_write">;

/** Ages every particle by dt. */
export function age(xs: array<Particle>, dt: f32): void {
  for (let i = 0; i < xs.length; i++) {
    xs[i].life = xs[i].life + dt;
  }
}

/** Writes the step into each element of lives. */
@compute([4])
export function mark(id: builtin<"global_invocation_id">) {
  if (id.x < lives.length) {
    lives[id.x] = cam.dt;
  }
}
`;

describe('a call that takes a resource in the body of fuse() (Rule 11.13, change 0138)', () => {
  it('throws a TypeError at a kernel call and an entry call, which names the parameter or the binding', async () => {
    const g = hostFace(RESOURCES, { fileName: '/app/resources.shade.ts', runtime: RUNTIME });
    expect(g.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const m = (await loadCode(g.code!, 'resources')) as unknown as {
      readonly Particle: abstract new () => object;
      readonly Params: abstract new () => object;
      readonly age: (xs: unknown, dt: number) => void;
      readonly mark: (bindings: unknown, workgroups: unknown) => void;
    };
    const kernelRefusal = new TypeError(
      `age(): parameter "xs" is a Buffer of structs or a Uniform, which the body of today's fuse() does not record; call the function outside it, or pass a Buffer of scalars made with array(xs).`,
    );
    const entryRefusal = new TypeError(
      `mark(): binding "cam" is a Buffer of structs or a Uniform, which the body of today's fuse() does not record; call the entry outside it, or pass a Buffer of scalars made with array(xs).`,
    );
    configure({ prefer: ['cpu'] });
    try {
      const ps = runtime.zeros(m.Particle as never, 2);
      const bindings = () => ({
        cam: runtime.uniform(m.Params as never, { dt: 1 }),
        lives: array(new Float32Array(4)),
      });
      // Each call throws at once, so the body can catch it and the scope still completes.
      await fuse(() => {
        expect(() => m.age(ps, 1)).toThrow(kernelRefusal);
        expect(() => m.mark(bindings(), [1])).toThrow(entryRefusal);
      });
      // A refusal the body does not catch ends the body, and fuse() rejects with it.
      await expect(fuse(() => m.age(ps, 1))).rejects.toThrow(kernelRefusal);
      await expect(fuse(() => m.mark(bindings(), [1]))).rejects.toThrow(entryRefusal);
    } finally {
      configure({ prefer: ['webgpu', 'webgl2', 'cpu'] });
    }
  });
});

describe('a scope run in order against the planned scope (change 0196, Rule 11.13)', () => {
  const runChain = async (m: Ops, inputs: readonly Float32Array[], out: Buffer<f32>) => {
    const [a, b, c] = inputs.map((x) => array(x.slice()));
    return fuse((scope) => {
      const t = scope.scratch(out.length);
      const u = scope.scratch(out.length);
      void m.add(t, a!, b!);
      void m.mul(u, t, c!);
      void m.relu(out, u);
    });
  };
  const randoms = (n: number): Float32Array[] =>
    [1, 2, 3].map((seed) => {
      let x = seed >>> 0;
      return Float32Array.from({ length: n }, () =>
        Math.fround(((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 8),
      );
    });
  const unplanned = async <T>(body: () => Promise<T>): Promise<T> => {
    const planner = fuseSlot.planner;
    fuseSlot.planner = undefined;
    try {
      return await body();
    } finally {
      fuseSlot.planner = planner;
    }
  };
  const bitsOf = (xs: Float32Array): number[] => [...new Uint32Array(xs.buffer)];

  it('gives the bits of the planned scope on the CPU tier, over inputs whose sum depends on order', async () => {
    const m = await loadFused();
    const inputs = randoms(257);
    const planned = zeros(257);
    const inOrder = zeros(257);
    configure({ prefer: ['cpu'] });
    try {
      const plannedReport = await runChain(m, inputs, planned);
      const inOrderReport = await unplanned(() => runChain(m, inputs, inOrder));
      expect(bitsOf(await inOrder.read())).toEqual(bitsOf(await planned.read()));
      expect(plannedReport.inOrder).toBeUndefined();
      expect(plannedReport).not.toHaveProperty('inOrder');
      expect(inOrderReport.inOrder).toBe(true);
      expect(inOrderReport.groups.every((g) => !g.fused)).toBe(true);
    } finally {
      configure({});
    }
  });

  it('gives the tree sum of a reduction in order as in the plan, bit for bit', async () => {
    const m = await loadFused();
    const [xs] = randoms(3000);
    const sum = async (): Promise<number> => {
      let result: unknown;
      await fuse(() => {
        result = m.total(array(xs!.slice()));
      });
      return Math.fround((await (result as Promise<number>)) as number);
    };
    configure({ prefer: ['cpu'] });
    try {
      const planned = await sum();
      const inOrder = await unplanned(sum);
      expect(planned).not.toBe(0);
      expect(Object.is(inOrder, planned)).toBe(true);
    } finally {
      configure({});
    }
  });

  it('runs the calls on the WebGPU device in order, one dispatch each, in the one submission of the plan', async () => {
    const m = await loadFused();
    const inputs = randoms(64);
    const plannedGpu = fakeGpu();
    const planned = await runChain(m, inputs, zeros(64));
    await kernelQueue.idle();
    const inOrderGpu = fakeGpu();
    const inOrder = await unplanned(() => runChain(m, inputs, zeros(64)));
    await kernelQueue.idle();
    expect(planned.tier).toBe('webgpu');
    expect(inOrder.tier).toBe('webgpu');
    expect(planned.dispatches).toBe(1);
    expect(inOrder.dispatches).toBe(3);
    expect(inOrder.submissions).toBe(1);
    expect(inOrder.groups.map((g) => [g.calls, g.fused, g.tier])).toEqual([
      [['add'], false, 'webgpu'],
      [['mul'], false, 'webgpu'],
      [['relu'], false, 'webgpu'],
    ]);
    expect(inOrder.inOrder).toBe(true);
    expect(planned).not.toHaveProperty('inOrder');
    expect(inOrderGpu.flow.filter((c) => c.startsWith('dispatch'))).toHaveLength(3);
    expect(plannedGpu.flow.filter((c) => c.startsWith('dispatch'))).toHaveLength(1);
    expect(inOrderGpu.flow.at(-1)).toBe('submit');
    const uploaded = (g: ReturnType<typeof fakeGpu>): number[][] =>
      g.made.filter((b) => b.written).map((b) => bitsOf(new Float32Array(b.contents!)));
    expect(uploaded(plannedGpu).length).toBeGreaterThanOrEqual(3);
    expect(uploaded(inOrderGpu).slice(0, 3)).toEqual(uploaded(plannedGpu).slice(0, 3));
  });

  it('runs the calls on the WebGL2 tier apart, with the same groups, tiers and draws as the plan', async () => {
    const m = await loadFused();
    const inputs = randoms(64);
    webgl.context = stubGl();
    configure({ prefer: ['webgl2'] });
    try {
      const planned = await runChain(m, inputs, zeros(64));
      const inOrder = await unplanned(() => runChain(m, inputs, zeros(64)));
      expect(planned.tier).toBe('webgl2');
      expect(inOrder.tier).toBe('webgl2');
      expect(inOrder.dispatches).toBe(planned.dispatches);
      expect(inOrder.submissions).toBe(planned.submissions);
      expect(inOrder.groups.map((g) => [g.calls, g.fused, g.tier, g.dispatches])).toEqual(
        planned.groups.map((g) => [g.calls, g.fused, g.tier, g.dispatches]),
      );
      expect(inOrder.inOrder).toBe(true);
      expect(planned).not.toHaveProperty('inOrder');
    } finally {
      webgl.context = null;
      configure({});
    }
  });
});

describe('a fused group with an f64 on a recording device loads the f64 code first', () => {
  const realLoad = fp64Source.load;
  afterEach(() => {
    fp64Source.load = realLoad;
  });

  const F64_OPS = `"use typeshade";
export function addd(out: array<f64>, a: array<f64>, b: array<f64>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] + b[i];
  }
}
export function muld(out: array<f64>, a: array<f64>, b: array<f64>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = a[i] * b[i];
  }
}
`;
  const built = hostFace(F64_OPS, {
    fileName: '/app/f64.shade.ts',
    runtime: RUNTIME,
    fuse: true,
  });
  type F64 = Record<'addd' | 'muld', Call>;
  const loadF64 = async (): Promise<F64> => (await loadCode(built.code!)) as unknown as F64;
  const doubles = (...xs: number[]) => array(Float64Array.of(...xs));

  async function chainOf(m: F64): Promise<FuseReport> {
    const [t, out] = [doubles(0, 0), doubles(0, 0)];
    const [a, b, c] = [doubles(1 / 3, 2), doubles(1e-9, 3), doubles(5, 7)];
    return fuse(() => {
      void m.addd(t, a, b);
      void m.muld(out, t, c);
    });
  }

  async function apartShaders(m: F64): Promise<string[]> {
    const gpu = fakeGpu();
    const [t, out] = [doubles(0, 0), doubles(0, 0)];
    await done(m.addd(t, doubles(1, 2), doubles(3, 4)));
    await done(m.muld(out, t, doubles(5, 6)));
    return gpu.shaders;
  }

  it('runs the group as one dispatch of the entry the f64 pass builds', async () => {
    let loads = 0;
    fp64Source.load = () => {
      loads++;
      return realLoad();
    };
    const m = await loadF64();
    const gpu = fakeGpu();
    const report = await chainOf(m);
    expect(loads).toBe(1);
    expect(report.groups).toMatchObject([{ calls: ['addd', 'muld'], fused: true, dispatches: 1 }]);
    expect(gpu.flow).toEqual(['dispatch 1 1 1', 'submit']);
    const faces = built.exports!.flatMap((e) => (e.kind === 'kernel' ? [e.face] : []));
    const eager = fusedFor(
      [
        { k: faces[0]!, slots: [0, 1, 2] },
        { k: faces[1]!, slots: [3, 0, 4] },
      ],
      [],
      'float',
      FP64_PASSES,
    );
    if ('none' in eager) throw new Error(eager.none);
    expect(gpu.shaders).toEqual([eager.entry.wgsl]);
  });

  it('finishes two scopes made while the first load is pending', async () => {
    let release!: () => void;
    let asked!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const loading = new Promise<void>((r) => (asked = r));
    let loads = 0;
    fp64Source.load = async () => {
      loads++;
      asked();
      await gate;
      return realLoad();
    };
    const m = await loadF64();
    const gpu = fakeGpu();
    const first = chainOf(m);
    const second = chainOf(m);
    await loading;
    expect(gpu.flow).toEqual([]);
    release();
    for (const report of await Promise.all([first, second]))
      expect(report.groups).toMatchObject([{ calls: ['addd', 'muld'], fused: true }]);
    expect(loads).toBe(1);
    expect(gpu.flow).toEqual(['dispatch 1 1 1', 'submit', 'dispatch 1 1 1', 'submit']);
    expect(gpu.shaders).toHaveLength(1);
  });

  it('runs the calls apart when the load rejects, says why, and fuses in a later scope', async () => {
    const m = await loadF64();
    const apartWgsl = await apartShaders(await loadF64());
    fp64Source.load = () => Promise.reject(new Error('offline'));
    const failed = fakeGpu();
    const report = await chainOf(m);
    expect(report.groups).toMatchObject([
      { calls: ['addd'], fused: false, dispatches: 1 },
      {
        calls: ['muld'],
        fused: false,
        dispatches: 1,
        why: 'addd and muld run as two dispatches because the fused entry could not be built: the code for f64 did not load (offline)',
      },
    ]);
    expect(report).toMatchObject({ dispatches: 2, submissions: 1 });
    expect(failed.flow).toEqual(['dispatch 1 1 1', 'dispatch 1 1 1', 'submit']);
    expect(failed.shaders).toEqual(apartWgsl);

    fp64Source.load = realLoad;
    const gpu = fakeGpu();
    const later = await chainOf(m);
    expect(later.groups).toMatchObject([{ calls: ['addd', 'muld'], fused: true, dispatches: 1 }]);
    expect(gpu.flow).toEqual(['dispatch 1 1 1', 'submit']);
  });
});
