import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../compiler/ts/host-face.js';
import { array, configure } from '../runtime.js';
import { fuse } from '../fuse.js';
import { kernelQueue } from '../core/resident.js';
import { fuseSlot } from '../core/fuse-scope.js';
import { siteWanted, siteWantedFor } from '../core/host-kernel/site-wanted.js';

const RUNTIME = resolve(__dirname, '../runtime/host/runtime.ts');
const SOURCE = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
export function age(ys: array<f32>, dt: f32): void {
  for (let i = 0; i < ys.length; i++) {
    ys[i] = ys[i] + dt;
  }
}
export function twin(ys: array<f32>): f32[] {
  const out = new Array<f32>(2).fill(0.);
  for (let k: u32 = 0; k < 2; k++) {
    out[k] = ys[k];
  }
  return out;
}
export function twinw(ys: array<f32>, zs: array<f32>): f32[] {
  const out = new Array<f32>(2).fill(0.);
  for (let k: u32 = 0; k < 2; k++) {
    out[k] = ys[k];
    zs[k] = ys[k];
  }
  return out;
}
@compute([1]) export function bump(gid: builtin<"global_invocation_id">) {
  xs[gid.x] = xs[gid.x] + 1.0;
}
`;

interface Entries {
  age: (xs: unknown, dt: number) => unknown;
  twin: (xs: unknown) => unknown;
  twinw: (xs: unknown, zs: unknown) => unknown;
  bump: (bindings: unknown, workgroups: unknown) => unknown;
}

const dirs: string[] = [];
let entries: Entries;

beforeAll(async () => {
  const face = hostFace(SOURCE, { fileName: '/app/lines.shade.ts', runtime: RUNTIME });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-call-site-line-'));
  dirs.push(dir);
  const file = join(dir, 'lines.shade.mjs');
  writeFileSync(file, face.code!);
  entries = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Entries;
});

afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

afterEach(() => {
  configure({});
});

const nextTask = (): Promise<void> => new Promise((r) => setImmediate(r));

const lineOfCaller = (): number => {
  const frame = new Error().stack!.split('\n')[2]!;
  return Number(/:(\d+):\d+\)?$/.exec(frame)![1]);
};

const failLater = async (record: () => unknown): Promise<void> => {
  configure({ prefer: ['webgpu'] });
  record();
  await nextTask();
  await kernelQueue.idle();
  configure({ prefer: ['cpu'] });
};

const thrownBy = async (call: () => unknown): Promise<Error> => {
  try {
    await call();
  } catch (e) {
    return e as Error;
  }
  throw new Error('the call did not throw');
};

const namesLine = (name: string, line: number): RegExp =>
  new RegExp(`${name}\\(\\) was called at .*call-site-line\\.test\\.ts:${line}:\\d+`);

describe('the call site of a recorded call that failed', () => {
  it('names the line of the failed made-kernel call that also writes plain data', async () => {
    configure({ prefer: ['webgpu'] });
    let expected = 0;
    const thrown = await thrownBy(async () => {
      expected = lineOfCaller() + 1;
      const called = entries.twinw(array(new Float32Array(2)), new Float32Array(2));
      return called;
    });
    expect(thrown.message).toMatch(namesLine('twinw', expected));
  });

  it('names the line of the failed kernel call in this file', async () => {
    let expected = 0;
    await failLater(() => {
      expected = lineOfCaller() + 1;
      entries.age(array(new Float32Array(1)), 1);
    });
    const thrown = await thrownBy(() => entries.age(array(new Float32Array(1)), 1));
    expect(thrown.message).toMatch(namesLine('age', expected));
  });

  it('names the line of the failed compute call in this file', async () => {
    let expected = 0;
    await failLater(() => {
      expected = lineOfCaller() + 1;
      entries.bump({ xs: array(new Float32Array(1)) }, 1);
    });
    const thrown = await thrownBy(() => entries.bump({ xs: array(new Float32Array(1)) }, 1));
    expect(thrown.message).toMatch(namesLine('bump', expected));
  });

  it('names the line of the failed made-kernel call on a resource in this file', async () => {
    let expected = 0;
    await failLater(() => {
      expected = lineOfCaller() + 1;
      entries.twin(array(new Float32Array(2)));
    });
    const thrown = await thrownBy(() => entries.twin(array(new Float32Array(2))));
    expect(thrown.message).toMatch(namesLine('twin', expected));
  });
});

const sitesSeen = (): unknown[] => ((globalThis as { __sitesSeen?: unknown[] }).__sitesSeen ??= []);

const loadRecording = async (): Promise<Entries> => {
  const real = JSON.stringify(RUNTIME);
  const stub = [
    `import * as real from ${real};`,
    `export * from ${real};`,
    `const seen = (a) => (globalThis.__sitesSeen ??= []).push(a[a.length - 1]);`,
    `export const callKernel = (...a) => (seen(a), real.callKernel(...a));`,
    `export const callCompute = (...a) => (seen(a), real.callCompute(...a));`,
    `export const callMadeKernel = (...a) => (seen(a), real.callMadeKernel(...a));`,
  ].join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-call-site-stub-'));
  dirs.push(dir);
  const stubFile = join(dir, 'runtime.mjs');
  writeFileSync(stubFile, stub);
  const face = hostFace(SOURCE, { fileName: '/app/seen.shade.ts', runtime: stubFile });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const file = join(dir, 'seen.shade.mjs');
  writeFileSync(file, face.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Entries;
};

describe('the site that the generated function passes to the runtime', () => {
  let seen: Entries;
  beforeAll(async () => {
    seen = await loadRecording();
  });
  afterEach(() => {
    sitesSeen().length = 0;
  });
  afterAll(() => {
    delete (globalThis as { __sitesSeen?: unknown[] }).__sitesSeen;
  });

  it('is undefined for a kernel call on plain data', async () => {
    configure({ prefer: ['cpu'] });
    await seen.age(new Float32Array(2), 1);
    expect(sitesSeen()).toEqual([undefined]);
  });

  it('is undefined for a compute call on plain data', async () => {
    configure({ prefer: ['cpu'] });
    await seen.bump({ xs: new Float32Array(2) }, 1);
    expect(sitesSeen()).toEqual([undefined]);
  });

  it('is an Error with a stack for a kernel call on a resource', async () => {
    configure({ prefer: ['cpu'] });
    seen.age(array(new Float32Array(2)), 1);
    await kernelQueue.idle();
    const [at] = sitesSeen();
    expect(at).toBeInstanceOf(Error);
    expect(typeof (at as Error).stack).toBe('string');
  });

  it('is an Error with a stack for a compute call on a resource', async () => {
    configure({ prefer: ['cpu'] });
    seen.bump({ xs: array(new Float32Array(2)) }, 1);
    await kernelQueue.idle();
    const [at] = sitesSeen();
    expect(at).toBeInstanceOf(Error);
    expect(typeof (at as Error).stack).toBe('string');
  });

  it('is undefined for a made-kernel call on plain data', async () => {
    configure({ prefer: ['cpu'] });
    await seen.twin(new Float32Array(2));
    expect(sitesSeen()).toEqual([undefined]);
  });

  it('is an Error for a made-kernel call on a resource', async () => {
    configure({ prefer: ['cpu'] });
    seen.twin(array(new Float32Array(2)));
    await kernelQueue.idle();
    expect(sitesSeen()[0]).toBeInstanceOf(Error);
  });

  it('is wanted for a held length that is a resource', () => {
    const held = { array: new Float32Array(2), length: array(new Uint32Array([2])) };
    expect(siteWanted([{ k: 'array' }] as never, [held])).toBe(true);
    expect(siteWanted([{ k: 'array' }] as never, [{ ...held, length: 2 }])).toBe(false);
  });

  it('is an Error for a call inside a real fuse() body', async () => {
    configure({ prefer: ['cpu'] });
    await fuse(() => {
      try {
        void seen.age(array(new Float32Array(2)), 1);
      } catch {
        return;
      }
    }).catch(() => undefined);
    expect(sitesSeen()[0]).toBeInstanceOf(Error);
  });

  it('is wanted inside a fuse scope, for plain data too', () => {
    fuseSlot.active = {} as never;
    try {
      expect(siteWanted(undefined, [new Float32Array(1)])).toBe(true);
      expect(siteWantedFor([{ name: 'xs' }], { xs: new Float32Array(1) })).toBe(true);
    } finally {
      fuseSlot.active = undefined;
    }
  });
});
