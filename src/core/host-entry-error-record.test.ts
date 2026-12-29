import { afterEach, describe, expect, it } from 'bun:test';
import { configure } from './resident.js';
import { array } from '../runtime.js';
import { fuse } from '../fuse.js';
import { fakeGpu, loadEntries } from './testing/entry-program-harness.js';
import { hostFace } from '../compiler/ts/host-face.js';

afterEach(() => {
  configure({ runtime: null });
  configure({});
});

const CAST = `"use typeshade";
abstract class Shape {
  r: f32 = 1;
  abstract area(): f32;
}
class Disc extends Shape {
  area(): f32 { return 3. * this.r * this.r; }
}
class Square extends Shape {
  side: f32 = 2;
  area(): f32 { return this.side * this.side; }
}
declare const out: storage<array<f32>, "read_write">;
@compute([4]) export function pick(g: builtin<"global_invocation_id">) {
  const s: Shape = new Disc();
  const q = s as Square;
  out[g.x] = q.side;
}
@compute([4]) export function plain(g: builtin<"global_invocation_id">) {
  out[g.x] = 1.;
}
`;

type Entries = {
  pick(b: unknown, n: number): Promise<void>;
  plain(b: unknown, n: number): Promise<void>;
};

const load = async (onDispatch: (storage: ArrayBuffer[]) => void) => {
  const gpu = fakeGpu({ onDispatch });
  configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
  return { gpu, m: (await loadEntries(hostFace, false, CAST)) as unknown as Entries };
};

const raise = (word: number) => (storage: ArrayBuffer[]) => {
  const record = storage[storage.length - 1]!;
  new Uint32Array(record)[0] = word;
};

describe('the run-time error record of a WebGPU entry call (change 0161)', () => {
  it('rejects with the TypeError that names the file, the line and the operation', async () => {
    const { m } = await load(raise((2 << 24) | 0));
    const out = Float32Array.of(0, 0, 0, 0);
    await expect(m.pick({ out }, 1)).rejects.toThrow(
      new TypeError('The run-time check "as Square" failed at /app/m.shade.ts:16 (site 0).'),
    );
  });

  it('rejects with a RangeError for code 1', async () => {
    const { m } = await load(raise((1 << 24) | 0));
    await expect(m.pick({ out: Float32Array.of(0, 0, 0, 0) }, 1)).rejects.toBeInstanceOf(
      RangeError,
    );
  });

  it('leaves the caller value unwritten when the record is raised', async () => {
    const { m } = await load((storage) => {
      new Float32Array(storage[0]!).fill(9);
      raise((2 << 24) | 0)(storage);
    });
    const out = Float32Array.of(0, 0, 0, 0);
    await m.pick({ out }, 1).catch(() => undefined);
    expect(out).toEqual(Float32Array.of(0, 0, 0, 0));
  });

  it('resolves and reads the caller value when the record stays zero', async () => {
    const { m } = await load((storage) => {
      new Float32Array(storage[0]!).fill(2);
    });
    const out = Float32Array.of(0, 0, 0, 0);
    await m.pick({ out }, 1);
    expect(out).toEqual(Float32Array.of(2, 2, 2, 2));
  });

  it('gives an entry that reaches no check no record and no read-back', async () => {
    const { gpu, m } = await load(() => undefined);
    await m.plain({ out: Float32Array.of(0, 0, 0, 0) }, 1);
    expect(gpu.made.filter((b) => (b.usage & 128) !== 0)).toHaveLength(1);
  });
});

describe('the run-time error record of a checked entry call in a fuse scope (change 0161)', () => {
  it('rejects the scope with the TypeError of the failed check', async () => {
    const { m } = await load(raise((2 << 24) | 0));
    const out = array(Float32Array.of(0, 0, 0, 0));
    await expect(
      fuse(() => {
        void m.pick({ out }, 1);
      }),
    ).rejects.toThrow(
      new TypeError('The run-time check "as Square" failed at /app/m.shade.ts:16 (site 0).'),
    );
  });

  it('resolves the scope when the record stays zero', async () => {
    const { m } = await load(() => undefined);
    const out = array(Float32Array.of(0, 0, 0, 0));
    await expect(
      fuse(() => {
        void m.pick({ out }, 1);
      }),
    ).resolves.toBeDefined();
  });

  it('keeps two checked calls in one submission and reads their records after it', async () => {
    const { gpu, m } = await load(raise((2 << 24) | 0));
    const out = array(Float32Array.of(0, 0, 0, 0));
    await expect(
      fuse(() => {
        void m.pick({ out }, 1);
        void m.pick({ out }, 1);
      }),
    ).rejects.toBeInstanceOf(TypeError);
    expect(gpu.commands.filter((c) => c === 'submit')).toHaveLength(1);
  });

  it('rejects the scope with the greatest word of the records of its calls', async () => {
    let calls = 0;
    const { m } = await load((storage) => {
      raise(calls++ === 0 ? (1 << 24) | 0 : (2 << 24) | 0)(storage);
    });
    const out = array(Float32Array.of(0, 0, 0, 0));
    await expect(
      fuse(() => {
        void m.pick({ out }, 1);
        void m.pick({ out }, 1);
      }),
    ).rejects.toBeInstanceOf(TypeError);
  });
});

describe('the record of an entry in a module that has a constant named _err (#3383)', () => {
  it('keeps the errors table of the entry', async () => {
    const source = CAST.replace('declare const out', 'const _err = 1.;\ndeclare const out').replace(
      'out[g.x] = 1.;',
      'out[g.x] = _err;',
    );
    const gpu = fakeGpu({ onDispatch: raise((2 << 24) | 0) });
    configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
    const m = (await loadEntries(hostFace, false, source)) as unknown as Entries;
    await expect(m.pick({ out: Float32Array.of(0, 0, 0, 0) }, 1)).rejects.toThrow(
      'The run-time check "as Square" failed',
    );
  });
});
