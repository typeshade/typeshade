import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hostFace } from '../compiler/ts/host-face.js';
import { array, configure } from '../runtime.js';
import { kernelQueue } from '../core/resident.js';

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
@compute([1]) export function bump(gid: builtin<"global_invocation_id">) {
  xs[gid.x] = xs[gid.x] + 1.0;
}
`;

interface Entries {
  age: (xs: unknown, dt: number) => unknown;
  twin: (xs: unknown) => unknown;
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

const errorSpyIsSeen = !('Bun' in globalThis);

describe.skipIf(!errorSpyIsSeen)('a call that records no site', () => {
  const countingErrors = async (call: () => unknown): Promise<number> => {
    const Original = globalThis.Error;
    let made = 0;
    globalThis.Error = new Proxy(Original, {
      construct(target, args, newTarget) {
        made++;
        return Reflect.construct(target, args, newTarget);
      },
    });
    try {
      await call();
    } finally {
      globalThis.Error = Original;
    }
    return made;
  };

  it('makes no Error for a kernel call on plain data', async () => {
    configure({ prefer: ['cpu'] });
    expect(await countingErrors(() => entries.age(new Float32Array(2), 1))).toBe(0);
  });

  it('makes no Error for a compute call on plain data', async () => {
    configure({ prefer: ['cpu'] });
    expect(await countingErrors(() => entries.bump({ xs: new Float32Array(2) }, 1))).toBe(0);
  });

  it('makes the Error for a kernel call on a resource', async () => {
    configure({ prefer: ['cpu'] });
    const made = await countingErrors(() => entries.age(array(new Float32Array(2)), 1));
    expect(made).toBeGreaterThan(0);
    await kernelQueue.idle();
  });
});
