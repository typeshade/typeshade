import { describe, expect, it } from 'vitest';
import { packModule } from '../compiler/ts/pack.js';
import { bothTake } from '../testing/both-halves.js';
import { createDevice } from './device.js';
import { poolDevice } from './program/testing/pool-device.js';

const COMPUTE = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  console.log("i", gid.x);
  xs[gid.x] = 1.0;
}
`;

const RENDER = `"use typeshade";
declare const k: uniform<f32>;
interface VsIn { pos: location<0, vec2>; }
interface VsOut { p: builtin<"position">; }
interface Color { c: location<0, vec4>; }
@vertex export function vs(v: VsIn): VsOut { return { p: vec4(v.pos, 0., 1.) }; }
@fragment export function fs(v: VsOut): Color { console.log("k", k); return { c: vec4(k, 0., 0., 1.) }; }
`;

const withLost = <D extends object>(device: D): D =>
  Object.assign(device, { lost: new Promise<never>(() => undefined) });

const manifestOf = (source: string, fileName: string) =>
  packModule(bothTake(source, { fileName }).result.module!);

async function loaded() {
  const fake = poolDevice();
  const rt = await createDevice({ device: withLost(fake.device), console: () => undefined });
  const program = (source: string, fileName: string) =>
    rt.load(manifestOf(source, fileName), { console: true });
  return { fake, rt, program };
}

describe('a call that a binding refuses leaves no console row and takes no console buffer', () => {
  it.each([
    ['no binding', {}],
    ['a value that does not fit', { xs: 'nope' }],
    ['a binding that the entry does not have', { xs: new Float32Array(4), nope: 1 }],
  ])('a dispatch into a frame with %s', async (_name, bindings) => {
    const { fake, rt, program } = await loaded();
    const pipeline = await program(COMPUTE, 'c.shade.ts').compute('main');
    const frame = rt.frame();
    const taken = fake.writtenBy(() => {
      expect(() => frame.dispatch(pipeline, bindings as never, 1)).toThrow();
    });
    expect(taken).toEqual([]);
    expect((await frame.submit()).console).toEqual([]);
  });

  it('a dispatch into the host encoder', async () => {
    const { fake, rt, program } = await loaded();
    const pipeline = await program(COMPUTE, 'c.shade.ts').compute('main');
    const encoder = fake.device.createCommandEncoder();
    expect(() => pipeline.dispatch(encoder, {}, 1)).toThrow();
    expect(await rt.submit(encoder)).toEqual({ console: [] });
  });

  it('a draw in the pass of a frame', async () => {
    const { fake, rt, program } = await loaded();
    const pipeline = await program(RENDER, 'r.shade.ts').render();
    const target = rt.texture({ size: [4, 4], format: 'rgba8unorm' });
    const frame = rt.frame();
    const taken = fake.writtenBy(() => {
      frame.pass({ color: [target] }, (pass) => {
        expect(() =>
          pass.draw(pipeline, {}, { vertices: new Float32Array(6), count: 3 }),
        ).toThrow();
      });
    });
    expect(taken).toEqual([]);
    expect((await frame.submit()).console).toEqual([]);
  });

  it('a dispatch into a target that is no encoder or pass', async () => {
    const { rt, program } = await loaded();
    const pipeline = await program(COMPUTE, 'c.shade.ts').compute('main');
    expect(() => pipeline.dispatch({}, { xs: new Float32Array(4) }, 1)).toThrow();
    const frame = rt.frame();
    expect((await frame.submit()).console).toEqual([]);
    const encoder = rt.frame().encoder;
    expect(() =>
      pipeline.dispatch({ not: 'an encoder' }, { xs: new Float32Array(4) }, 1),
    ).toThrow();
    expect(await rt.submit(encoder)).toEqual({ console: [] });
  });

  it.each([
    ['no vertices', { count: 3 }],
    ['vertices that are no buffer of the device', { vertices: {}, count: 3 }],
  ])('a draw whose geometry has %s', async (_name, geometry) => {
    const { rt, program } = await loaded();
    const pipeline = await program(RENDER, 'r.shade.ts').render();
    const target = rt.texture({ size: [4, 4], format: 'rgba8unorm' });
    const frame = rt.frame();
    frame.pass({ color: [target] }, (pass) => {
      expect(() => pass.draw(pipeline, { k: 1 }, geometry as never)).toThrow();
    });
    expect((await frame.submit()).console).toEqual([]);
  });

  it('a refusal after a submit of another encoder inside the record leaves the next submit sound', async () => {
    const { fake, rt, program } = await loaded();
    const pipeline = await program(COMPUTE, 'c.shade.ts').compute('main');
    const encoder = fake.device.createCommandEncoder();
    const other = fake.device.createCommandEncoder();
    pipeline.dispatch(encoder, { xs: new Float32Array(4) }, 1);
    const bindings = {
      get xs(): Float32Array {
        void rt.submit(other);
        throw new Error('refused after the submit');
      },
    };
    expect(() => pipeline.dispatch(encoder, bindings, 1)).toThrow('refused after the submit');
    await expect(rt.submit(encoder)).resolves.toEqual({ console: [] });
  });

  it('a call that runs still takes one console buffer and reports one row', async () => {
    const { fake, rt, program } = await loaded();
    const pipeline = await program(COMPUTE, 'c.shade.ts').compute('main');
    const frame = rt.frame();
    const taken = fake.writtenBy(() => frame.dispatch(pipeline, { xs: new Float32Array(4) }, 1));
    expect(taken.length).toBeGreaterThanOrEqual(2);
    expect((await frame.submit()).console).toEqual([{ entry: 'main', lines: 0, dropped: 0 }]);
  });
});
