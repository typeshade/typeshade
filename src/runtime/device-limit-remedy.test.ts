import { afterEach, describe, expect, it, vi } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import { createDevice } from './device.js';
import { createRuntime } from './runtime.js';
import { fakeDevice } from './testing/fake-device.js';

const HOST_TEXT =
  'Request the limit in requestDevice({ requiredLimits }) for the device the runtime was given.';
const OPENED_TEXT =
  'Pass the program in createDevice({ programs }), or raise the limit with createDevice({ limits }).';

const limitsOf = (values: Record<string, number>): object => {
  const proto = {};
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(proto, name, { get: () => value, enumerable: true });
  return Object.create(proto) as object;
};

const wideSource = (n: number): string => {
  const decls = Array.from(
    { length: n },
    (_, i) => `declare const b${i}: storage<array<f32>, "read_write">;`,
  ).join('\n');
  const writes = Array.from({ length: n }, (_, i) => `  b${i}[i] = 1.;`).join('\n');
  return `"use typeshade";
${decls}
@compute([64]) export function main(gid: builtin<"global_invocation_id">) {
  const i = gid.x;
${writes}
}
`;
};

const wideManifest = (n: number) => {
  const r = compile(wideSource(n));
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return packModule(r.module);
};

const narrowDevice = () => {
  const fake = fakeDevice();
  (fake.device as { lost?: Promise<never> }).lost = new Promise<never>(() => undefined);
  (fake.device as { limits?: object }).limits = limitsOf({
    maxStorageBuffersPerShaderStage: 8,
    maxBindGroups: 4,
  });
  return fake;
};

const refusalOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('expected a refusal');
};

const NO_MORE_TEXT = 'This adapter supports no more.';

const NEEDS =
  'The entry "main" (typeshade-input.ts:11) needs maxStorageBuffersPerShaderStage 9; this device has 8. ';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the limit refusal names the party that can fix the limit (change 0174)', () => {
  it('tells the host to request the limit when the host gave the GPUDevice', async () => {
    const fake = narrowDevice();
    const dev = await createDevice({ device: fake.device as never });
    try {
      const message = await refusalOf(dev.load(wideManifest(9)).compute());
      expect(message).toBe(`${NEEDS}${HOST_TEXT}`);
    } finally {
      await dev.dispose();
    }
  });

  const stubAdapter = (adapterLimit: number) => {
    const fake = narrowDevice();
    vi.stubGlobal('navigator', {
      gpu: {
        requestAdapter: async () => ({
          features: new Set<string>(),
          limits: { maxStorageBuffersPerShaderStage: adapterLimit },
          requestDevice: async () => fake.device,
        }),
      },
    });
  };

  it('tells the author to pass programs or limits when createDevice() opened the GPUDevice and the adapter has more', async () => {
    stubAdapter(16);
    const dev = await createDevice({ prefer: ['webgpu'] });
    try {
      const message = await refusalOf(dev.load(wideManifest(9)).compute());
      expect(message).toBe(`${NEEDS}${OPENED_TEXT}`);
    } finally {
      await dev.dispose();
    }
  });

  it('says that the adapter supports no more when the adapter limit is the device limit', async () => {
    stubAdapter(8);
    const dev = await createDevice({ prefer: ['webgpu'] });
    try {
      const message = await refusalOf(dev.load(wideManifest(9)).compute());
      expect(message).toBe(`${NEEDS}${NO_MORE_TEXT}`);
    } finally {
      await dev.dispose();
    }
  });

  it('keeps the sentence of createRuntime() for the same adapter', async () => {
    stubAdapter(8);
    const rt = await createRuntime({ prefer: ['webgpu'] });
    const message = await refusalOf(rt.load(wideManifest(9)).compute());
    expect(message).toBe(`${NEEDS}${NO_MORE_TEXT}`);
  });
});
