// Verifies: Rule 11.10, Rule 11.11

import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { packModule } from '../../compiler/ts/pack.js';
import { repack } from '../../emit.js';
import { PACK_SCHEMA, type Pack } from '../../core/manifest-types.js';
import { reflect } from '../../core/reflect.js';
import { fakeGl } from '../../rhi/webgl2-fake-gl.js';
import { bothTake } from '../../testing/both-halves.js';
import { createDevice, type Device } from '../device.js';
import { fakeDevice } from '../testing/fake-device.js';

const HOSTED = `"use typeshade";
declare function hostProject(p: vec2, height: f32): vec4;
declare const u_gain: extern<f32>;

interface VsOut { pos: builtin<"position">; }

@vertex
export function vs(p: location<0, vec2>): VsOut {
  return { pos: hostProject(p * u_gain, 0.) };
}
@fragment
export function fs(): location<0, vec4> { return vec4(1.); }
`;

const UNREACHED = `"use typeshade";
declare function hostProject(p: vec2, height: f32): vec4;
declare const u_gain: extern<f32>;
@fragment
export function fs(): location<0, vec4> { return vec4(1.); }
`;

const REFUSED =
  '"a.shade.ts" needs hostProject and u_gain, which the host\'s shader text supplies. ' +
  'typeshade/runtime does not take host shader text yet: join the text of emitGlslFragment() ' +
  'or compile() with yours in the build.';

const manifestOf = (source: string, options = {}): Pack =>
  packModule(bothTake(source).result.module, options);

const asJson = (m: Pack): Pack => JSON.parse(JSON.stringify(m)) as Pack;

describe('the manifest of a module with a host symbol (D6)', () => {
  it('carries what reflect().requires lists, through JSON and repack', () => {
    const { module } = compile(HOSTED, { fileName: 'a.shade.ts' });
    const manifest = asJson(packModule(module, { ir: true }));
    expect(manifest.schema).toBe(PACK_SCHEMA);
    expect(PACK_SCHEMA).toBe(5);
    expect(manifest.requires).toEqual([...reflect(module).requires]);
    expect(manifest.requires?.map((r) => [r.kind, r.name, r.wgsl, r.glsl])).toEqual([
      ['function', 'hostProject', 'hostProject', 'hostProject'],
      ['global', 'u_gain', 'u_gain', 'u_gain'],
    ]);
    expect(manifest.file).toBe('a.shade.ts');
    expect(repack(manifest)).toEqual(manifest);
  });

  it('has no field when no function uses a host symbol', () => {
    expect('requires' in manifestOf(UNREACHED)).toBe(false);
  });
});

const TIERS: readonly [string, () => Promise<{ device: Device; made: () => unknown }>][] = [
  [
    'webgpu',
    async () => {
      const fake = fakeDevice();
      const device = await createDevice({ device: fake.device });
      return { device, made: () => [{ ...fake.made }, fake.modules.length] };
    },
  ],
  [
    'webgl2',
    async () => {
      const fake = fakeGl();
      const device = await createDevice({ device: fake.gl });
      return {
        device,
        made: () => fake.calls.filter((c) => /^create|^shaderSource/.test(c)),
      };
    },
  ],
  ['cpu', async () => ({ device: await createDevice({ prefer: ['cpu'] }), made: () => [] })],
];

describe('device.load() of a program with a host symbol (D8)', () => {
  it.each(TIERS)('refuses it on %s, with nothing made first', async (tier, open) => {
    const { device, made } = await open();
    expect(device.tier).toBe(tier as Device['tier']);
    const before = made();
    const manifest = asJson(manifestOf(HOSTED));
    expect(() => device.load(manifest)).toThrow(new TypeError(REFUSED));
    expect(made()).toEqual(before);
    device.dispose();
  });

  it('loads a program that declares a host symbol and uses none', async () => {
    const device = await createDevice({ device: fakeDevice().device });
    expect(() => device.load(manifestOf(UNREACHED))).not.toThrow();
    device.dispose();
  });

  it('reads another schema before the host symbols', async () => {
    const device = await createDevice({ device: fakeDevice().device });
    const manifest = { ...manifestOf(HOSTED), schema: 4 } as unknown as Pack;
    expect(() => device.load(manifest)).toThrow(/schema 4 .* reads schema 5\./);
    device.dispose();
  });
});
