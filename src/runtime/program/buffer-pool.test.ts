import { describe, expect, it } from 'vitest';
import { packModule } from '../../compiler/ts/pack.js';
import { bothTake } from '../../testing/both-halves.js';
import { createRuntime } from '../runtime.js';
import { cpuDevice } from '../../rhi/cpu.js';
import { BufferPool } from './buffer-pool.js';
import { poolDevice, type FakeBuffer } from './testing/pool-device.js';

const LOGS = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  console.log("i", gid.x);
  xs[gid.x] = 1.0;
}
`;

const DRAW = `"use typeshade";
interface VsIn { pos: location<0, vec2>; }
interface VsOut { p: builtin<"position">; }
interface Color { c: location<0, vec4>; }
@vertex export function vs(v: VsIn): VsOut { return { p: vec4(v.pos, 0., 1.) }; }
@fragment export function fs(v: VsOut): Color { return { c: vec4(1., 0., 0., 1.) }; }
`;

const MIB = 1024 * 1024;
const FREE_BUDGET = 64 * MIB;
const VERTEX_USAGE = 0x20;

const manifestOf = (source: string, fileName: string) =>
  packModule(bothTake(source, { fileName }).result.module!);

async function computing(console: boolean) {
  const fake = poolDevice();
  const rt = await createRuntime({ device: fake.device, console: () => undefined });
  const pipeline = await rt.load(manifestOf(LOGS, 'logs.shade.ts'), { console }).compute('main');
  const bindings = () => ({ xs: new Float32Array(4) });
  return { fake, rt, pipeline, bindings };
}

const shared = (a: readonly FakeBuffer[], b: readonly FakeBuffer[]): FakeBuffer[] =>
  a.filter((buffer) => b.includes(buffer));

describe('a staging buffer a submit reads back', () => {
  it.each(['a frame', "the host's own encoder"] as const)(
    'is not handed out again before the read of %s has settled',
    async (owner) => {
      const { fake, rt, pipeline, bindings } = await computing(true);
      const held = fake.holdNextMap();
      let first: Promise<unknown>;
      if (owner === 'a frame') {
        const frame = rt.frame();
        frame.dispatch(pipeline, bindings(), 1);
        first = frame.submit();
      } else {
        const encoder = fake.device.createCommandEncoder();
        pipeline.dispatch(encoder, bindings(), 1);
        first = rt.submit(encoder);
      }
      const unread = await held.mapping;
      const second = rt.frame();
      second.dispatch(pipeline, bindings(), 1);
      await second.submit();
      expect(fake.staged).toHaveLength(2);
      expect(fake.staged[1]).not.toBe(unread);
      held.open();
      await first;
      const buffers = fake.made.length;
      const third = rt.frame();
      third.dispatch(pipeline, bindings(), 1);
      await third.submit();
      expect(fake.made).toHaveLength(buffers);
    },
  );
});

describe('each owner hands back what it took, and no more', () => {
  it('keeps the buffers of an open frame when another frame is submitted', async () => {
    const { fake, rt, pipeline, bindings } = await computing(false);
    const a = rt.frame();
    const ofA = fake.writtenBy(() => a.dispatch(pipeline, bindings(), 1));
    const b = rt.frame();
    b.dispatch(pipeline, bindings(), 1);
    await b.submit();
    const c = rt.frame();
    const ofC = fake.writtenBy(() => c.dispatch(pipeline, bindings(), 1));
    expect(ofA).toHaveLength(1);
    expect(shared(ofC, ofA)).toEqual([]);
    await a.submit();
    await c.submit();
    const buffers = fake.made.length;
    const d = rt.frame();
    d.dispatch(pipeline, bindings(), 1);
    await d.submit();
    expect(fake.made).toHaveLength(buffers);
  });

  it("keeps the buffers of a host's own encoder until rt.submit() is given it", async () => {
    const { fake, rt, pipeline, bindings } = await computing(false);
    const encoder = fake.device.createCommandEncoder();
    const ofHost = fake.writtenBy(() => pipeline.dispatch(encoder, bindings(), 1));
    const frame = rt.frame();
    frame.dispatch(pipeline, bindings(), 1);
    await frame.submit();
    await rt.submit(fake.device.createCommandEncoder());
    const next = rt.frame();
    expect(
      shared(
        fake.writtenBy(() => next.dispatch(pipeline, bindings(), 1)),
        ofHost,
      ),
    ).toEqual([]);
    await rt.submit(encoder);
    const after = rt.frame();
    expect(fake.writtenBy(() => after.dispatch(pipeline, bindings(), 1))).toEqual(ofHost);
  });

  it('keeps the buffers of one host encoder when rt.submit() is given another', async () => {
    const { fake, rt, pipeline, bindings } = await computing(false);
    const first = fake.device.createCommandEncoder();
    const second = fake.device.createCommandEncoder();
    const ofFirst = fake.writtenBy(() => pipeline.dispatch(first, bindings(), 1));
    pipeline.dispatch(second, bindings(), 1);
    await rt.submit(second);
    const frame = rt.frame();
    expect(
      shared(
        fake.writtenBy(() => frame.dispatch(pipeline, bindings(), 1)),
        ofFirst,
      ),
    ).toEqual([]);
  });

  it.each(['a frame that gave its encoder out', 'rt.submit()'] as const)(
    'hands back what a pass the host began took, at the submit of %s',
    async (submitter) => {
      const { fake, rt, pipeline, bindings } = await computing(false);
      const frame = rt.frame();
      const encoder = (
        submitter === 'rt.submit()' ? fake.device.createCommandEncoder() : frame.encoder
      ) as ReturnType<typeof fake.device.createCommandEncoder>;
      const ofPass = fake.writtenBy(() =>
        pipeline.dispatch(encoder.beginComputePass(), bindings(), 1),
      );
      await (submitter === 'rt.submit()' ? rt.submit(encoder) : frame.submit());
      const next = rt.frame();
      expect(fake.writtenBy(() => next.dispatch(pipeline, bindings(), 1))).toEqual(ofPass);
    },
  );

  it('leaves what a pass the host began took to its owner when a frame kept its encoder', async () => {
    const { fake, rt, pipeline, bindings } = await computing(false);
    const encoder = fake.device.createCommandEncoder();
    const ofPass = fake.writtenBy(() =>
      pipeline.dispatch(encoder.beginComputePass(), bindings(), 1),
    );
    await rt.frame().submit();
    const next = rt.frame();
    expect(
      shared(
        fake.writtenBy(() => next.dispatch(pipeline, bindings(), 1)),
        ofPass,
      ),
    ).toEqual([]);
  });

  it('reads back the console of an open frame at its own submit', async () => {
    const { fake, rt, pipeline, bindings } = await computing(true);
    const a = rt.frame();
    a.dispatch(pipeline, bindings(), 1);
    expect(await rt.frame().submit()).toEqual({ console: [] });
    expect(fake.staged).toHaveLength(0);
    expect((await a.submit()).console).toEqual([{ entry: 'main', lines: 0, dropped: 0 }]);
  });
});

describe('the free buffers of the pool', () => {
  it('stay at or under 64 MiB, and the least recently returned are destroyed', async () => {
    const fake = poolDevice();
    const rt = await createRuntime({ device: fake.device });
    const pipeline = await rt.load(manifestOf(DRAW, 'draw.shade.ts')).render();
    const target = rt.texture({ size: [4, 4], format: 'rgba8unorm' });
    const bytes = new ArrayBuffer(65 * MIB);
    const draw = async (size: number): Promise<void> => {
      const frame = rt.frame();
      frame.pass({ color: [target] }, (pass) =>
        pass.draw(pipeline, {}, { vertices: new Float32Array(bytes, 0, size / 4), count: 3 }),
      );
      await frame.submit();
    };
    const vertexBuffers = () => fake.made.filter((b) => (b.usage & VERTEX_USAGE) !== 0);
    const sizes = Array.from({ length: 12 }, (_, i) => 8 * MIB + 16 * i);
    for (const size of sizes) await draw(size);
    const live = vertexBuffers().filter((b) => !b.destroyed);
    expect(live.reduce((sum, b) => sum + b.size, 0)).toBeLessThanOrEqual(FREE_BUDGET);
    expect(live).toHaveLength(7);
    expect(vertexBuffers().map((b) => b.destroyed)).toEqual(sizes.map((_, i) => i < 5));

    await draw(sizes.at(-1)!);
    expect(vertexBuffers()).toHaveLength(sizes.length);

    await draw(65 * MIB);
    expect(vertexBuffers().at(-1)!.destroyed).toBe(true);
    expect(vertexBuffers().filter((b) => !b.destroyed)).toEqual(live);
  });
});

describe('a submit the device rejects', () => {
  it('gives its buffers back to the pool', async () => {
    const pool = new BufferPool(cpuDevice());
    const lease = pool.lease();
    const taken = lease.take(16, ['storage']);
    const rejected = Promise.reject(new Error('the code threw'));
    lease.release(rejected);
    await expect(rejected).rejects.toThrow('the code threw');
    expect(pool.lease().take(16, ['storage'])).toBe(taken);
  });
});
