import { afterEach, describe, expect, it } from 'bun:test';
import { configure } from './resident.js';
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
export function fill(out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    const s: Shape = new Disc();
    const q = s as Square;
    out[i] = q.side;
  }
}
`;

type Kernels = { fill(out: Float32Array): Promise<void> };

const load = async (onDispatch: (storage: ArrayBuffer[]) => void) => {
  const gpu = fakeGpu({ onDispatch });
  configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
  return { gpu, m: (await loadEntries(hostFace, false, CAST)) as unknown as Kernels };
};

describe('the run-time error record of a kernel function (change 0161)', () => {
  it('dispatches on WebGPU and rejects with the failed check', async () => {
    const { gpu, m } = await load((storage) => {
      new Uint32Array(storage[storage.length - 1]!)[0] = (2 << 24) | 0;
    });
    await expect(m.fill(new Float32Array(4))).rejects.toThrow(
      new TypeError('The run-time check "as Square" failed at /app/m.shade.ts:16 (site 0).'),
    );
    expect(gpu.pipelines.length).toBeGreaterThan(0);
  });

  it('resolves when the record stays zero', async () => {
    const { gpu, m } = await load((storage) => {
      new Float32Array(storage[0]!).fill(2);
    });
    const out = new Float32Array(4);
    await m.fill(out);
    expect(gpu.pipelines.length).toBeGreaterThan(0);
    expect(out).toEqual(Float32Array.of(2, 2, 2, 2));
  });

  it('has no WebGL2 tier yet, and the face says so', async () => {
    const face = hostFace(CAST, {
      fileName: '/app/m.shade.ts',
      runtime: '/app/runtime.ts',
    }).code!;
    expect(face).toContain('not supported yet on the WebGL2 tier for a kernel function');
  });
});

const NAMED = CAST.replace(
  '    out[i] = q.side;\n',
  '    const _err = q.side;\n    out[i] = _err;\n',
);

const UNCHECKED = `"use typeshade";
export function fill(_err: array<f32>, out: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    out[i] = _err[i];
  }
}
`;

const loadSource = async (source: string, onDispatch: (storage: ArrayBuffer[]) => void) => {
  const gpu = fakeGpu({ onDispatch });
  configure({ runtime: { device: gpu.device }, prefer: ['webgpu'] });
  return { gpu, m: (await loadEntries(hostFace, false, source)) as unknown as object };
};

describe('a kernel function that has a name of the record (#3383)', () => {
  it('keeps its record beside a local named _err', async () => {
    const { m } = await loadSource(NAMED, (storage) => {
      new Uint32Array(storage[storage.length - 1]!)[0] = (2 << 24) | 0;
    });
    await expect((m as Kernels).fill(new Float32Array(4))).rejects.toThrow(
      'The run-time check "as Square" failed',
    );
  });

  it('keeps an array parameter named _err in its face where it has no check', async () => {
    const seen: number[][] = [];
    const { gpu, m } = await loadSource(UNCHECKED, (storage) => {
      for (const buffer of storage) seen.push([...new Float32Array(buffer)]);
    });
    const fill = m as { fill(input: Float32Array, out: Float32Array): Promise<void> };
    await fill.fill(Float32Array.of(5, 6, 7, 8), new Float32Array(4));
    expect(gpu.pipelines.length).toBeGreaterThan(0);
    expect(seen).toContainEqual([5, 6, 7, 8]);
  });
});
