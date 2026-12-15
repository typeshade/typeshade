// Verifies: Rule 11.8, Rule 11.10, Rule 11.11 (docs/language-design.md; traced in reqs/).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import type { Pack } from '../core/manifest-types.js';
import { createDevice } from './device.js';
import { fakeDevice } from './testing/fake-device.js';
import { requestOwnDevice } from './runtime/request-own-device.js';

afterEach(() => vi.unstubAllGlobals());

const FEATURE = 'atomic-vec2u-min-max';
const SOURCE = `"use typeshade";
declare const vis: storage<array<atomic<vec2u>>, "read_write">;
@compute([64])
export function main(g: builtin<"global_invocation_id">): void {
  atomicStoreMax(vis[g.x % 64], vec2u(g.x, g.x * 7));
}
`;

const manifest = (): Pack => packModule(compile(SOURCE).module);

interface Asked {
  requiredFeatures?: string[];
}

function adapterWith(features: readonly string[]): { asked: Asked[] } {
  const asked: Asked[] = [];
  vi.stubGlobal('navigator', {
    gpu: {
      requestAdapter: async () => ({
        features: new Set(features),
        limits: {},
        requestDevice: async (d: Asked = {}) => {
          asked.push(d);
          const fake = fakeDevice(d.requiredFeatures ?? []);
          Object.assign(fake.device, { lost: new Promise(() => undefined) });
          return fake.device;
        },
      }),
    },
  });
  return { asked };
}

describe('the feature of an atomic<vec2u> is requested where the adapter has it (change 0194)', () => {
  it('asks a device that has it for the feature, from createDevice({ programs })', async () => {
    const gpu = adapterWith([FEATURE]);
    const device = await createDevice({ prefer: ['webgpu'], programs: [manifest()] });
    expect(gpu.asked[0]!.requiredFeatures).toContain(FEATURE);
    expect(() => device.load(manifest())).not.toThrow();
    await device.dispose();
  });

  it('does not ask an adapter without it, and does not refuse the request', async () => {
    const gpu = adapterWith([]);
    const device = await createDevice({ prefer: ['webgpu'], programs: [manifest()] });
    expect(device.tier).toBe('webgpu');
    expect(gpu.asked[0]!.requiredFeatures ?? []).not.toContain(FEATURE);
    await device.dispose();
  });

  it('refuses load on a device without it with a sentence that says the form is not supported yet', async () => {
    adapterWith([]);
    const device = await createDevice({ prefer: ['webgpu'], programs: [manifest()] });
    expect(() => device.load(manifest())).toThrow(
      `The program uses the "${FEATURE}" feature where a device has it. This device lacks it, and the form of the program for a device without it is not supported yet; run the program on a device that requests the feature (createDevice({ programs }) does).`,
    );
    await device.dispose();
  });

  it('loads on the CPU tier, which has no device feature to lack', async () => {
    const device = await createDevice({ prefer: ['cpu'] });
    expect(device.tier).toBe('cpu');
    await device.dispose();
  });

  it('keeps the existing sentence when a host names the feature in createDevice({ features })', async () => {
    adapterWith([]);
    const device = await createDevice({ prefer: ['webgpu', 'cpu'], features: [FEATURE] });
    expect(device.tier).toBe('cpu');
    expect(device.skipped[0]!.reason).toBe(
      `The adapter lacks the "${FEATURE}" feature that createDevice({ features }) asks for.`,
    );
    await device.dispose();
  });

  it('keeps a feature of the program that is required, required', async () => {
    adapterWith([]);
    const device = await createDevice({ prefer: ['webgpu'] });
    expect(() => device.load({ ...manifest(), features: ['shader-f16'] })).toThrow(
      'The program needs the "shader-f16" feature, which this device lacks; request it, or pass the program in createDevice({ programs }).',
    );
    await device.dispose();
  });
});

describe('the runtime that makes its own device asks for the optional feature the same way', () => {
  it.each([
    ['has', [FEATURE], true],
    ['lacks', [], false],
  ] as const)('an adapter that %s it', async (_, features, asked) => {
    const gpu = adapterWith(features);
    const why: string[] = [];
    const opened = await requestOwnDevice({ programs: [manifest()] }, why);
    expect(opened).toBeDefined();
    expect(why).toEqual([]);
    expect((gpu.asked[0]!.requiredFeatures ?? []).includes(FEATURE)).toBe(asked);
  });
});
