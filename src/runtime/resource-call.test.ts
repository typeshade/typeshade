// A call on a resource does not block (change 0138, milestone 3, R2; Amendment A5, Q4 and its
// defaults). A kernel function or a `@compute` entry called with a `Buffer` or a `Uniform` (an
// exported binding among them) is recorded and returns nothing; the runtime submits the recorded
// calls when the microtask checkpoint ends, or at `read()` or at the next call with plain data
// only; each call sees the values of its own call; a failure is thrown at the next `read()` or
// call with the line of the failed call. Both readers of the shader source are read (`compile()`
// and the language service), the generated module is imported and run on the CPU tier, and `tsc`
// reads a host program over the view.
//
// Verifies: Rule 6.1, Rule 8.21, Rule 8.23, Rule 8.24, Rule 11.8

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import { hostFace } from '../compiler/ts/host-face.js';
import { compile } from '../compiler/ts/compile.js';
import { createTypeshadeLanguageService } from '../language-service/service.js';
import { tscDiagnostics } from '../core/testing/tsc-diagnostics.js';
import { array, configure, uniform, zeros } from '../runtime.js';
import { kernelQueue } from '../core/resident.js';
import { failurePending } from '../core/submission.js';
import type { Buffer, Uniform } from './resource.js';
import type { f32, vec3 } from './host-types.js';

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');
const PUBLIC = resolve(__dirname, '../runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  configure({ prefer: ['webgpu', 'webgl2', 'cpu'] });
});
beforeAll(() => {
  configure({ prefer: ['cpu'] });
});

const SOURCE = `"use typeshade";

export class Particle {
  pos: vec3 = vec3(0.);
  life: f32 = 0.;
}

export class Params {
  dt: f32 = 0.;
  drag: f32 = 0.;
}

export class Other {
  a: f32 = 0.;
  b: f32 = 0.;
}

export declare const camera: uniform<Params>;
export declare const ps: storage<array<Particle>, "read_write">;

/** Ages every particle by dt. */
export function age(xs: array<Particle>, dt: f32): void {
  for (let i = 0; i < xs.length; i++) {
    xs[i].life = xs[i].life + dt;
  }
}

/** Ages every particle by the parameters' step, and moves it. */
export function move(xs: array<Particle>, p: Params): void {
  for (let i = 0; i < xs.length; i++) {
    xs[i].life = xs[i].life + p.dt;
    xs[i].pos.x = xs[i].pos.x - p.drag;
  }
}

/** Copies the lives of xs into out. */
export function lives(xs: array<Particle>, out: array<f32>): void {
  for (let i = 0; i < xs.length; i++) {
    out[i] = xs[i].life;
  }
}

/** Pushes the index of each particle onto out. */
export function marks(xs: array<Particle>, out: array<u32>): void {
  for (let i: u32 = 0; i < xs.length; i++) {
    out.push(i);
  }
}

/** The sum of the lives. */
export function total(xs: array<Particle>): f32 {
  let s = 0.;
  for (const x of xs) {
    s += x.life;
  }
  return s;
}

/** Ages each particle of the binding by the uniform's step. */
@compute([4])
export function step(id: builtin<"global_invocation_id">) {
  if (id.x < ps.length) {
    ps[id.x].life = ps[id.x].life + camera.dt;
  }
}
`;

function face() {
  const f = hostFace(SOURCE, { fileName: '/app/scene.shade.ts', runtime: RUNTIME });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return f as Required<typeof f>;
}

interface Scene {
  Particle: abstract new () => { pos: vec3; life: f32 };
  Params: abstract new () => { dt: f32; drag: f32 };
  Other: abstract new () => { a: f32; b: f32 };
  camera: Omit<Uniform<{ dt: f32; drag: f32 }>, 'dispose'>;
  ps: Omit<Buffer<{ pos: vec3; life: f32 }>, 'dispose'>;
  age: (xs: unknown, dt: number) => unknown;
  move: (xs: unknown, p: unknown) => unknown;
  lives: (xs: unknown, out: unknown) => unknown;
  marks: (xs: unknown, out: unknown) => unknown;
  total: (xs: unknown) => unknown;
  step: (bindings: unknown, workgroups: unknown) => unknown;
}

let loaded: Scene | undefined;
async function load(): Promise<Scene> {
  if (loaded !== undefined) return loaded;
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-resource-call-'));
  dirs.push(dir);
  const file = join(dir, 'scene.shade.mjs');
  writeFileSync(file, face().code);
  loaded = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Scene;
  return loaded;
}

/** The next task: after the microtask checkpoint, when the recorded calls are submitted. */
const nextTask = (): Promise<void> => new Promise((r) => setImmediate(r));

const lifeOf = async (b: { read(): Promise<{ life: number }[]> }): Promise<number[]> =>
  (await b.read()).map((p) => p.life);

describe('the shader source of the calls is read by both halves', () => {
  it('compiles, and the language service reports nothing', () => {
    const r = compile(SOURCE, { fileName: 'scene.shade.ts' });
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const ls = createTypeshadeLanguageService();
    ls.openDocument('scene.shade.ts', SOURCE);
    expect(ls.getDiagnostics('scene.shade.ts')).toEqual([]);
  });
});

describe('a kernel call on a Buffer is recorded and does not block (R2)', () => {
  it('returns nothing, and read() gives what the call wrote', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 4);
    ps.at(1).life.set(1);
    expect(m.age(ps, 0.5)).toBeUndefined();
    m.age(ps, 0.25);
    expect(await lifeOf(ps)).toEqual([0.75, 1.75, 0.75, 0.75]);
    // What the call wrote has landed in the region: get reads it.
    expect(ps.at(1).life.get()).toBe(1.75);
  });

  it('runs nothing until the microtask checkpoint ends', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    m.age(ps, 1);
    expect(kernelQueue.held.length).toBe(1);
    await Promise.resolve();
    await Promise.resolve();
    // An await of a settled promise does not end the task: the call is still held (default 4).
    expect(kernelQueue.held.length).toBe(1);
    await nextTask();
    expect(kernelQueue.held.length).toBe(0);
    expect(await lifeOf(ps)).toEqual([1, 1]);
  });

  it('read() submits every call recorded before it (default 2)', async () => {
    const m = await load();
    const a = zeros(m.Particle, 1);
    const b = zeros(m.Particle, 1);
    m.age(a, 1);
    m.age(b, 2);
    const read = a.read();
    // Both were submitted, not only the call a depends on.
    expect(kernelQueue.held.length).toBe(0);
    expect((await read)[0]!.life).toBe(1);
    expect((await b.read())[0]!.life).toBe(2);
  });

  it('each call sees the values of its own call (A5, default 3)', async () => {
    const m = await load();
    const xs = zeros(m.Particle, 3);
    const one = array(new Float32Array(3));
    const two = array(new Float32Array(3));
    m.lives(xs, one);
    // A set between two calls of one submission, of an array the calls only read: the second
    // call sees it, the first does not.
    xs.at(2).life.set(10);
    m.lives(xs, two);
    expect(kernelQueue.held.length).toBe(2);
    expect([...(await one.read())]).toEqual([0, 0, 0]);
    expect([...(await two.read())]).toEqual([0, 0, 10]);
  });

  it('get throws between a call that wrote the array and read()', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    m.age(ps, 1);
    expect(() => ps.at(0).life.get()).toThrow(
      new TypeError(
        'Buffer<Particle>[0].life.get(): a call wrote Buffer<Particle>, and its values are on the device until `await Buffer<Particle>.read()` brings them back; await it first.',
      ),
    );
    expect(await lifeOf(ps)).toEqual([1, 1]);
    expect(ps.at(0).life.get()).toBe(1);
  });

  it('takes a Uniform and an exported binding by the value at the call', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    const p = uniform(m.Params, { dt: 2, drag: 1 });
    m.move(ps, p);
    p.dt.set(100);
    m.camera.set({ dt: 0.5, drag: 0 });
    m.move(ps, m.camera);
    m.camera.dt.set(7);
    const out = await ps.read();
    expect(out.map((x) => x.life)).toEqual([2.5, 2.5]);
    expect(out.map((x) => x.pos[0])).toEqual([-1, -1]);
  });

  it('takes a Buffer of scalars beside a Buffer of structs, and waits for a written plain array (Amendment A11, Q7)', async () => {
    const m = await load();
    const ps = array(m.Particle, [{ life: 3 }, { life: 4 }]);
    const out = array(new Float32Array(2));
    expect(m.lives(ps, out)).toBeUndefined();
    expect([...(await out.read())]).toEqual([3, 4]);
    // A plain array the call writes beside a Buffer: the call waits, and fills it.
    const plain = new Float32Array(2);
    const done = m.lives(ps, plain);
    expect(done).toBeInstanceOf(Promise);
    await expect(done).resolves.toBeUndefined();
    expect([...plain]).toEqual([3, 4]);
  });

  it('gives a Buffer of one element for a value (Amendment A10, Q-C), and refuses a Buffer of another class', async () => {
    const m = await load();
    const ps = array(m.Particle, [{ life: 1.5 }, { life: 2 }]);
    const sum = m.total(ps) as Buffer<f32>;
    expect(sum.length).toBe(1);
    // Another call takes the result as its argument, read when the call runs.
    m.age(ps, sum as unknown as number);
    expect([...(await sum.read())]).toEqual([3.5]);
    expect(await lifeOf(ps)).toEqual([5, 5.5]);
    expect(() => m.age(zeros(m.Other, 1), 1)).toThrow(
      new TypeError(
        'age(): parameter "xs" takes an array whose elements are laid out otherwise than Buffer<Other>\'s; pass a Buffer of the class the parameter names.',
      ),
    );
  });

  it('a call with plain data only first submits the recorded calls (default 9), and works as before', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 1);
    m.age(ps, 1);
    const plain = [{ pos: [0, 0, 0] as const, life: 5 }];
    const done = m.age(plain, 1) as Promise<void>;
    expect(kernelQueue.held.length).toBe(0);
    await done;
    expect(plain[0]!.life).toBe(6);
    expect(await m.total([{ pos: [0, 0, 0], life: 2 }])).toBe(2);
    expect(await lifeOf(ps)).toEqual([1]);
  });
});

describe('a @compute entry call on resources (R2, R10)', () => {
  it('takes the exported bindings in its bindings object, and returns nothing', async () => {
    const m = await load();
    m.ps.resize(4);
    m.ps.at(2).life.set(1);
    m.camera.set({ dt: 0.5 });
    expect(m.step({ camera: m.camera, ps: m.ps }, [1])).toBeUndefined();
    m.camera.dt.set(1);
    m.step({ camera: m.camera, ps: m.ps }, [1]);
    expect(await lifeOf(m.ps)).toEqual([1.5, 1.5, 2.5, 1.5]);
  });
});

describe('a recorded call that fails (A5, default 7)', () => {
  it('throws at the next call with the line of the call', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    // No tier the order allows can run it here: the call fails only when it is submitted.
    configure({ prefer: ['webgpu'] });
    m.age(ps, 1);
    await nextTask();
    await kernelQueue.idle();
    configure({ prefer: ['cpu'] });
    expect(failurePending()).toBe(true);
    let thrown: unknown;
    try {
      m.age(ps, 1);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toMatch(
      /age\(\) was called at .*resource-call\.test\.ts:\d+:\d+/,
    );
    expect(failurePending()).toBe(false);
    // The array the failed call wrote keeps its error for read().
    await expect(ps.read()).rejects.toThrow(/age\(\) was called at/);
  });
});

// The review of becee199 found each of these; the owner decided (a) and (b) on 2026-11-11.
describe('the window between a writing call and read(), and a refused or failed call', () => {
  const WINDOW = (at: string): TypeError =>
    new TypeError(
      `${at}: a call wrote Buffer<Particle>, and its values are on the device until \`await Buffer<Particle>.read()\` brings them back; await it first.`,
    );

  it('refuses set() of a field the call did not write, which would put back its other fields (B1, owner decision a)', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    m.move(ps, uniform(m.Params, { dt: 1, drag: 2 }));
    expect(() => ps.at(0).life.set(5)).toThrow(WINDOW('Buffer<Particle>[0].life.set()'));
    expect(() => ps.at(0).set({ life: 5 })).toThrow(WINDOW('Buffer<Particle>[0].set()'));
    expect(() => {
      ps.needsUpdate = true;
    }).toThrow(TypeError);
    const out = await ps.read();
    expect(out.map((x) => [x.pos[0], x.life])).toEqual([
      [-2, 1],
      [-2, 1],
    ]);
    // After read() the region holds what the device holds, and set() works again.
    ps.at(0).life.set(5);
    m.age(ps, 1);
    expect((await ps.read()).map((x) => [x.pos[0], x.life])).toEqual([
      [-2, 6],
      [-2, 2],
    ]);
  });

  it('refuses resize() and set(data) in the window, which would drop what the call wrote (S1)', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    m.age(ps, 1);
    expect(() => ps.resize(3)).toThrow(WINDOW('Buffer<Particle>.resize()'));
    expect(() => ps.set([{ life: 9 }])).toThrow(WINDOW('Buffer<Particle>.set()'));
    expect(await lifeOf(ps)).toEqual([1, 1]);
    ps.resize(3);
    expect(await lifeOf(ps)).toEqual([1, 1, 0]);
  });

  it('a call refused at the call site leaves the Buffer as it was (B2)', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    ps.at(0).life.set(3);
    expect(() => m.lives(ps, new Float32Array(1))).toThrow(TypeError);
    expect(() => m.lives(ps, zeros(m.Other, 2))).toThrow(TypeError);
    expect(() => m.move(ps, () => 1)).toThrow(TypeError);
    expect(ps.at(0).life.get()).toBe(3);
    m.age(ps, 1);
    expect(await lifeOf(ps)).toEqual([4, 1]);
  });

  it('checks every argument at the call (S2)', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 1);
    expect(() => m.move(ps, () => 1)).toThrow(/move\(\): parameter "p"/);
    expect(() => m.move(ps, uniform(m.Other, { a: 1 }))).toThrow(/move\(\): parameter "p"/);
    expect(kernelQueue.held.length).toBe(0);
  });

  it('a failed writing call fails the calls and the read() of its Buffer, until set(data) or resize() (B3, owner decision b)', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    configure({ prefer: ['webgpu'] });
    m.age(ps, 1);
    await nextTask();
    await kernelQueue.idle();
    configure({ prefer: ['cpu'] });
    let first: unknown;
    try {
      m.age(ps, 1);
    } catch (e) {
      first = e;
    }
    expect((first as Error).message).toMatch(/age\(\) was called at .*resource-call\.test\.ts/);
    // The same error, with the line of the failed call, not one nested in another.
    expect(() => m.age(ps, 1)).toThrow(first as Error);
    await expect(ps.read()).rejects.toBe(first);
    await expect(ps.read()).rejects.toBe(first);
    // A whole rewrite clears the failure.
    ps.set([{ life: 2 }, { life: 3 }]);
    m.age(ps, 1);
    expect(await lifeOf(ps)).toEqual([3, 4]);
    expect(failurePending()).toBe(false);
  });
});

// The second review of #1236 (ab2247ef): a held length, and the order of a recovery.
describe('a held length on a call on a resource, and a recovery before the next call', () => {
  it('waits for a plain array a held length names, and fills it (Amendment A11, Q7)', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    const plain = new Uint32Array(4);
    const length = array(new Uint32Array(1));
    await m.marks(ps, { array: plain, length });
    expect([...plain]).toEqual([0, 1, 0, 0]);
    expect([...(await length.read())]).toEqual([2]);
  });

  it('takes a held length of Buffers beside a Buffer, its length a Buffer<u32> (Amendment A10, confirmation item 3)', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    const out = array(new Uint32Array(4));
    const length = array(new Uint32Array(1));
    expect(m.marks(ps, { array: out, length })).toBeUndefined();
    expect([...(await out.read())]).toEqual([0, 1, 0, 0]);
    expect([...(await length.read())]).toEqual([2]);
    // The pushes start at the length the Buffer holds, and the call leaves the new length there.
    m.marks(ps, { array: out, length });
    expect([...(await out.read())]).toEqual([0, 1, 0, 1]);
    expect([...(await length.read())]).toEqual([4]);
  });

  it('after a failure, set(data) before any call: the next call throws the pending error once, and the call after works (S-N3)', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    ps.set([{ life: 1 }, { life: 2 }]);
    configure({ prefer: ['webgpu'] });
    m.age(ps, 1);
    await nextTask();
    await kernelQueue.idle();
    configure({ prefer: ['cpu'] });
    // The failed call left the window: get() gives the values from before it.
    expect(ps.at(0).life.get()).toBe(1);
    ps.set([{ life: 5 }, { life: 6 }]);
    // The pending copy of the error is thrown once, at the next call anywhere (A5, default 7).
    let pending: unknown;
    try {
      m.age(ps, 1);
    } catch (e) {
      pending = e;
    }
    expect((pending as Error).message).toMatch(/age\(\) was called at .*resource-call\.test\.ts/);
    expect(kernelQueue.held.length).toBe(0);
    m.age(ps, 1);
    expect(await lifeOf(ps)).toEqual([6, 7]);
  });

  it('after a failure, resize() before any read: the next read() throws the pending error once, and the next read works (S-N3)', async () => {
    const m = await load();
    const ps = zeros(m.Particle, 2);
    configure({ prefer: ['webgpu'] });
    m.age(ps, 1);
    await nextTask();
    await kernelQueue.idle();
    configure({ prefer: ['cpu'] });
    ps.resize(3);
    await expect(ps.read()).rejects.toThrow(/age\(\) was called at/);
    m.age(ps, 2);
    expect(await lifeOf(ps)).toEqual([2, 2, 2]);
  });
});

describe('a host program over the view types the calls on resources', () => {
  it('accepts a Buffer, a Uniform and an exported binding where a call takes them', async () => {
    const f = face();
    const dir = mkdtempSync(join(tmpdir(), 'typeshade-resource-call-view-'));
    dirs.push(dir);
    writeFileSync(join(dir, 'scene.shade.ts'), SOURCE);
    writeFileSync(join(dir, 'scene.shade.typeshade.ts'), f.view);
    const head = `import { array, uniform, zeros } from ${JSON.stringify(PUBLIC.replace(/\.ts$/, '.js'))};\nimport { age, move, lives, total, step, camera, ps, Particle, Params, Other } from './scene.shade.ts';\nconst xs = zeros(Particle, 4);\nconst p = uniform(Params, { dt: 1 });\n`;
    const lines = [
      'const a: void = age(xs, 1);',
      'age(ps, 1);',
      'move(xs, p);',
      'move(ps, camera);',
      'lives(xs, array(new Float32Array(4)));',
      'lives(xs, new Float32Array(4));',
      'total(xs);',
      'const [t] = await total(xs).read();',
      'const n: number = total(xs);',
      'age(zeros(Other, 1), 1);',
      'const b: void = step({ camera, ps }, [1]);',
      'step({ camera: p, ps: xs }, 1);',
      'await age([{ pos: [0, 0, 0], life: 1 }], 1);',
      'await total([{ pos: [0, 0, 0], life: 1 }]);',
    ];
    const app = join(dir, 'app.ts');
    writeFileSync(app, `${head}${lines.join('\n')}\nexport { a, b, t, n };\n`);
    const found = await tscDiagnostics([app], {
      strict: true,
      noEmit: true,
      target: ScriptTarget.ES2022,
      module: ModuleKind.ESNext,
      moduleResolution: ModuleResolutionKind.Bundler,
      allowImportingTsExtensions: true,
      moduleSuffixes: ['.typeshade', ''],
      lib: ['lib.es2022.d.ts', 'lib.esnext.disposable.d.ts', 'lib.dom.d.ts'],
      types: [],
    });
    const first = head.split('\n').length;
    const byLine = lines.map(
      (line, i) =>
        `${line}: ${found
          .filter((d) => d.fileName === app && d.line === first + i)
          .map((d) => `TS${d.code}`)
          .join(' ')}`,
    );
    expect(found.filter((d) => d.fileName !== app).map((d) => `${d.fileName} TS${d.code}`)).toEqual(
      [],
    );
    expect(byLine).toEqual([
      'const a: void = age(xs, 1);: ',
      'age(ps, 1);: ',
      'move(xs, p);: ',
      'move(ps, camera);: ',
      'lives(xs, array(new Float32Array(4)));: ',
      'lives(xs, new Float32Array(4));: ',
      'total(xs);: ',
      'const [t] = await total(xs).read();: ',
      'const n: number = total(xs);: TS2322',
      'age(zeros(Other, 1), 1);: TS2769',
      'const b: void = step({ camera, ps }, [1]);: ',
      'step({ camera: p, ps: xs }, 1);: ',
      'await age([{ pos: [0, 0, 0], life: 1 }], 1);: ',
      'await total([{ pos: [0, 0, 0], life: 1 }]);: ',
    ]);
  });
});

// The refusals at the call that the module above does not reach: a sized storage binding, a written
// binding that is no resource, a Buffer where no array is taken, and a written Set (review of the
// text pull request, T-S1).
const MORE = `"use typeshade";

export class Particle {
  pos: vec3 = vec3(0.);
  life: f32 = 0.;
}

export class Params {
  dt: f32 = 0.;
  drag: f32 = 0.;
}

export declare const cam: uniform<Params>;
export declare const fixed: storage<array<Particle, 4>, "read_write">;
export declare const lives: storage<array<f32>, "read_write">;

/** Ages each particle of the sized binding. */
@compute([4])
export function fill(id: builtin<"global_invocation_id">) {
  if (id.x < 4) {
    fixed[id.x].life = fixed[id.x].life + cam.dt;
  }
}

/** Writes the step into each element of lives. */
@compute([4])
export function mark(id: builtin<"global_invocation_id">) {
  if (id.x < lives.length) {
    lives[id.x] = cam.dt;
  }
}

/** Moves every particle by the parameters. */
export function move(xs: array<Particle>, p: Params): void {
  for (let i = 0; i < xs.length; i++) {
    xs[i].pos.x = xs[i].pos.x - p.drag;
  }
}

/** Adds the index of each living particle to seen. */
export function living(xs: array<Particle>, seen: Set<u32>): void {
  for (let i: u32 = 0; i < xs.length; i++) {
    if (xs[i].life > 0.) {
      seen.add(i);
    }
  }
}
`;

interface More {
  Particle: abstract new () => { pos: vec3; life: f32 };
  Params: abstract new () => { dt: f32; drag: f32 };
  fixed: Omit<Buffer<{ pos: vec3; life: f32 }>, 'dispose'>;
  fill: (bindings: unknown, workgroups: unknown) => unknown;
  mark: (bindings: unknown, workgroups: unknown) => unknown;
  move: (xs: unknown, p: unknown) => unknown;
  living: (xs: unknown, seen: unknown) => unknown;
}

async function loadMore(): Promise<More> {
  const f = hostFace(MORE, { fileName: '/app/more.shade.ts', runtime: RUNTIME });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-resource-call-more-'));
  dirs.push(dir);
  const file = join(dir, 'more.shade.mjs');
  writeFileSync(file, f.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as More;
}

describe('the refusals at the call of a call on a resource (T-S1)', () => {
  it('compiles, and the language service reports nothing', () => {
    const r = compile(MORE, { fileName: 'more.shade.ts' });
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const ls = createTypeshadeLanguageService();
    ls.openDocument('more.shade.ts', MORE);
    expect(ls.getDiagnostics('more.shade.ts')).toEqual([]);
  });

  it('refuses a Buffer for a storage binding of a stated size (deferred question 5)', async () => {
    const m = await loadMore();
    expect(() => m.fill({ cam: uniform(m.Params, { dt: 1 }), fixed: m.fixed }, [1])).toThrow(
      new TypeError(
        'fill(): binding "fixed" takes no storage array, and got fixed. A Buffer is an argument where the function or the entry takes an array with no size of its class.',
      ),
    );
  });

  it('waits for a written binding that is a plain array beside a resource, and fills it (Amendment A11, Q7)', async () => {
    const m = await loadMore();
    const out = new Float32Array(4);
    const done = m.mark({ cam: uniform(m.Params, { dt: 1 }), lives: out }, [1]);
    expect(done).toBeInstanceOf(Promise);
    await done;
    expect([...out]).toEqual([1, 1, 1, 1]);
  });

  it('refuses a Buffer where the function takes no array with no size', async () => {
    const m = await loadMore();
    const ps = zeros(m.Particle, 2);
    expect(() => m.move(ps, ps)).toThrow(
      new TypeError(
        'move(): parameter "p" takes no storage array, and got Buffer<Particle>. A Buffer is an argument where the function or the entry takes an array with no size of its class.',
      ),
    );
  });

  it('refuses a written Set (deferred question 4)', async () => {
    const m = await loadMore();
    expect(() => m.living(zeros(m.Particle, 2), new Set<number>())).toThrow(
      new TypeError(
        'living(): parameter "seen" is written by the call, which takes a resource, so it does not block and nothing waits to read it back: pass a Buffer, or array(xs), and await its read() (change 0138, R2).',
      ),
    );
  });
});
