import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { configure } from './resident.js';
import { fakeGpu, loadEntries } from './testing/entry-program-harness.js';
import { hostFace } from '../compiler/ts/host-face.js';

const DRAW = `"use typeshade";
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
@fragment export function paint(pos: builtin<"position">): vec4f {
  const s: Shape = new Disc();
  const q = s as Square;
  return vec4f(q.side, 0., 0., 1.);
}
@fragment export function plain(pos: builtin<"position">): vec4f {
  return vec4f(1., 0., 0., 1.);
}
`;

type Draws = {
  paint(canvas: unknown): Promise<void>;
  plain(canvas: unknown): Promise<void>;
};

class FakeOffscreen {
  width = 4;
  height = 4;
  getContext(kind: string): unknown {
    if (kind !== 'webgpu') return null;
    return {
      configure: () => undefined,
      getCurrentTexture: () => ({
        width: 4,
        height: 4,
        createView: () => ({}),
        destroy: () => undefined,
      }),
    };
  }
}

const globals = globalThis as unknown as { OffscreenCanvas?: unknown };
let saved: unknown;

beforeEach(() => {
  saved = globals.OffscreenCanvas;
  globals.OffscreenCanvas = FakeOffscreen;
});

afterEach(() => {
  globals.OffscreenCanvas = saved;
  configure({ runtime: null });
  configure({});
});

const load = async (onDispatch: (storage: ArrayBuffer[]) => void) => {
  const gpu = fakeGpu({ onDispatch });
  configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
  return { gpu, m: (await loadEntries(hostFace, false, DRAW)) as unknown as Draws };
};

const raise = (word: number) => (storage: ArrayBuffer[]) => {
  new Uint32Array(storage[storage.length - 1]!)[0] = word;
};

describe('the run-time error record of a WebGPU fragment draw (change 0161)', () => {
  it('binds the record and rejects with the TypeError of the failed check', async () => {
    const { gpu, m } = await load(raise((2 << 24) | 0));
    await expect(m.paint(new FakeOffscreen())).rejects.toThrow(
      new TypeError('The run-time check "as Square" failed at /app/m.shade.ts:15 (site 0).'),
    );
    expect(gpu.bound.some((g) => g.some((b) => b.size === 4))).toBe(true);
  });

  it('resolves when the record stays zero', async () => {
    const { m } = await load(() => undefined);
    await expect(m.paint(new FakeOffscreen())).resolves.toBeUndefined();
  });

  it('gives a draw that reaches no check no record', async () => {
    const { gpu, m } = await load(() => undefined);
    await m.plain(new FakeOffscreen());
    expect(gpu.made.filter((b) => (b.usage & 128) !== 0)).toHaveLength(0);
  });
});
