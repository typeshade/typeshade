// Verifies: Rule 11.11.
import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import { createDevice } from './device.js';
import { fakeDevice } from './testing/fake-device.js';

const TEXEL = { '2d': 'vec2i(0)', '2d-array': 'vec2i(0), 0', '3d': 'vec3i(0)' } as const;
const NAME = {
  '2d': 'texture_storage_2d',
  '2d-array': 'texture_storage_2d_array',
  '3d': 'texture_storage_3d',
} as const;
type Dim = keyof typeof NAME;

const SIZE: Readonly<Record<Dim, readonly number[]>> = {
  '2d': [4, 2],
  '2d-array': [4, 2, 3],
  '3d': [4, 2, 3],
};

async function dispatcherOf(dim: Dim) {
  const r = compile(`"use typeshade";
declare const out: ${NAME[dim]}<"rgba16float", "write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  textureStore(out, ${TEXEL[dim]}, vec4(1.));
}
`);
  if (r.diagnostics.some((d) => d.category === 'error')) throw new Error('does not compile');
  const fake = fakeDevice();
  const device = await createDevice({ device: fake.device });
  const pipeline = await device.load(packModule(r.module!, { console: false })).compute();
  const texture = (of: Dim) =>
    device.texture({
      size: SIZE[of] as [number, number, number],
      format: 'rgba16float',
      storage: true,
      ...(of === '3d' ? { dimension: '3d' as const } : {}),
    });
  const dispatch = (value: unknown): void => {
    const f = device.frame();
    f.dispatch(pipeline, { out: value } as never, 1);
  };
  return { fake, texture, dispatch };
}

describe('the dimension of a runtime Texture at a storage binding (change 0226, Rule 11.11)', () => {
  const dims = Object.keys(NAME) as Dim[];
  for (const wanted of dims)
    for (const given of dims) {
      if (wanted === given) {
        it(`takes a ${given} texture and its view at a ${wanted} binding`, async () => {
          const { texture, dispatch } = await dispatcherOf(wanted);
          const t = texture(given);
          expect(() => dispatch(t)).not.toThrow();
          expect(() => dispatch(t.view())).not.toThrow();
        });
        continue;
      }
      it(`refuses a ${given} texture and its view at a ${wanted} binding`, async () => {
        const { texture, dispatch } = await dispatcherOf(wanted);
        const t = texture(given);
        const message = `binding "out" (${NAME[wanted]}<rgba16float, write>) takes a ${wanted} texture; this one is ${given}.`;
        expect(() => dispatch(t)).toThrow(message);
        expect(() => dispatch(t.view())).toThrow(message);
      });
    }

  it('lays the group of a 3D binding out at the view dimension 3d', async () => {
    const { fake } = await dispatcherOf('3d');
    expect(fake.layouts.at(-1)).toEqual({
      entries: [
        {
          binding: 0,
          visibility: 0x4,
          storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
        },
      ],
    });
  });

  it('leaves the host own GPUTexture to the validation of WebGPU', async () => {
    const { dispatch } = await dispatcherOf('3d');
    const own = { createView: () => ({}), dimension: '2d', format: 'rgba16float' };
    expect(() => dispatch(own)).not.toThrow();
  });
});
