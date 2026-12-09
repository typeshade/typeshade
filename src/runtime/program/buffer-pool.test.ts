import { describe, expect, it } from 'vitest';
import type { RhiBuffer, RhiDevice } from '../../rhi/rhi.js';
import { packModule } from '../../compiler/ts/pack.js';
import { bothTake } from '../../testing/both-halves.js';
import { createDevice } from '../device.js';
import { cpuDevice } from '../../rhi/cpu.js';
import { BufferPool, type Taken } from './buffer-pool.js';
import { poolDevice } from './testing/pool-device.js';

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

const withLost = <D extends object>(device: D): D =>
  Object.assign(device, { lost: new Promise<never>(() => undefined) });

const manifestOf = (source: string, fileName: string) =>
  packModule(bothTake(source, { fileName }).result.module!);

async function computing(console: boolean) {
  const fake = poolDevice();
  const rt = await createDevice({ device: withLost(fake.device), console: () => undefined });
  const pipeline = await rt.load(manifestOf(LOGS, 'logs.shade.ts'), { console }).compute('main');
  const bindings = () => ({ xs: new Float32Array(4) });
  return { fake, rt, pipeline, bindings };
}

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

const shared = <T>(a: readonly T[], b: readonly T[]): T[] => a.filter((x) => b.includes(x));

describe('a frame hands back what it took, and no more', () => {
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
    const rt = await createDevice({ device: withLost(fake.device) });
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
    const taken = pool.take(16, ['storage']);
    const rejected = Promise.reject(new Error('the code threw'));
    pool.release(rejected);
    await expect(rejected).rejects.toThrow('the code threw');
    expect(pool.take(16, ['storage'])).toBe(taken);
  });
});

function countingDevice() {
  const made: RhiBuffer[] = [];
  const destroyed: RhiBuffer[] = [];
  const device = {
    createBuffer: () => {
      const b = {} as RhiBuffer;
      made.push(b);
      return b;
    },
    destroyBuffer: (b: RhiBuffer) => {
      destroyed.push(b);
    },
  } as unknown as RhiDevice;
  return { device, made, destroyed };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};

describe('destroy of the pool', () => {
  it('destroys a buffer whose release is pending once, when the release settles', async () => {
    const { device, made, destroyed } = countingDevice();
    const pool = new BufferPool(device);
    pool.take(16, ['storage']);
    pool.take(32, ['map-read']);
    let settleRelease!: () => void;
    pool.release(new Promise<void>((resolve) => (settleRelease = resolve)));
    pool.destroy();
    settleRelease();
    await settle();
    expect(made).toHaveLength(2);
    expect([...destroyed].sort()).toEqual([...made].sort());
    expect(destroyed).toHaveLength(2);
  });

  it('destroys a buffer whose release rejects after the destroy', async () => {
    const { device, made, destroyed } = countingDevice();
    const pool = new BufferPool(device);
    pool.take(16, ['storage']);
    let rejectRelease!: (e: Error) => void;
    const pending = new Promise<void>((_, reject) => (rejectRelease = reject));
    pool.release(pending);
    pool.destroy();
    rejectRelease(new Error('lost'));
    await pending.catch(() => undefined);
    await settle();
    expect(destroyed).toEqual(made);
  });

  it('reuses buffers released before the destroy, then destroys each once', async () => {
    const { device, made, destroyed } = countingDevice();
    const pool = new BufferPool(device);
    const first = pool.take(16, ['storage']);
    const done = Promise.resolve();
    pool.release(done);
    await done;
    await settle();
    expect(pool.take(16, ['storage'])).toBe(first);
    expect(made).toHaveLength(1);
    pool.destroy();
    pool.destroy();
    await settle();
    expect(destroyed).toEqual([first]);
  });
});

describe('dispose of the device after a console submit', () => {
  it('leaves no buffer alive', async () => {
    const { fake, rt, pipeline, bindings } = await computing(true);
    const frame = rt.frame();
    frame.dispatch(pipeline, bindings(), 1);
    await frame.submit();
    await rt.dispose();
    await settle();
    expect(fake.made.length).toBeGreaterThan(0);
    expect(fake.made.filter((b) => !b.destroyed)).toEqual([]);
  });
});

describe('destroy of the pool with lists that are open', () => {
  it('destroys the buffers of a list that within() took, and none is left in it', () => {
    const { device, made, destroyed } = countingDevice();
    const pool = new BufferPool(device);
    const own: Taken[] = [];
    pool.within(own, () => {
      pool.take(16, ['storage']);
      pool.take(32, ['map-read']);
    });
    pool.destroy();
    expect(made).toHaveLength(2);
    expect([...destroyed].sort()).toEqual([...made].sort());
    expect(own).toEqual([]);
  });

  it('destroys what a release gives it after the destroy, and reuses nothing', async () => {
    const { device, made, destroyed } = countingDevice();
    const pool = new BufferPool(device);
    const own: Taken[] = [];
    pool.within(own, () => pool.take(16, ['storage']));
    pool.destroy();
    destroyed.length = 0;
    const own2: Taken[] = [];
    pool.within(own2, () => pool.take(16, ['storage']));
    pool.release(Promise.resolve(), own2);
    await settle();
    expect(destroyed).toEqual([made[1]]);
    expect(pool.take(16, ['storage'])).not.toBe(made[1]);
  });

  it('destroys a list that release returned once only', async () => {
    const { device, made, destroyed } = countingDevice();
    const pool = new BufferPool(device);
    const own: Taken[] = [];
    pool.within(own, () => pool.take(16, ['storage']));
    pool.release(Promise.resolve(), own);
    pool.destroy();
    await settle();
    expect(destroyed).toEqual(made);
  });
});

describe('dispose of the device with an open frame or encoder', () => {
  it('leaves no buffer alive when a frame was recorded and not submitted', async () => {
    const { fake, rt, pipeline, bindings } = await computing(true);
    rt.frame().dispatch(pipeline, bindings(), 1);
    await rt.dispose();
    await settle();
    expect(fake.made.length).toBeGreaterThan(0);
    expect(fake.made.filter((b) => !b.destroyed)).toEqual([]);
  });

  it('leaves no buffer alive when a host encoder was recorded and not submitted', async () => {
    const { fake, rt, pipeline, bindings } = await computing(true);
    pipeline.dispatch(fake.device.createCommandEncoder(), bindings(), 1);
    await rt.dispose();
    await settle();
    expect(fake.made.length).toBeGreaterThan(0);
    expect(fake.made.filter((b) => !b.destroyed)).toEqual([]);
  });
});

describe('the open lists of the pool over many recorders', () => {
  it('reuses released buffers and destroys each buffer once', async () => {
    const { device, made, destroyed } = countingDevice();
    const pool = new BufferPool(device);
    for (let round = 0; round < 50; round++) {
      const own: Taken[] = [];
      pool.within(own, () => pool.take(16, ['storage']));
      const done = Promise.resolve();
      pool.release(done, own);
      await done;
      await settle();
    }
    expect(made).toHaveLength(1);
    const left: Taken[] = [];
    pool.within(left, () => pool.take(32, ['map-read']));
    const dropped: Taken[] = [];
    pool.within(dropped, () => pool.take(48, ['uniform']));
    pool.destroy();
    pool.destroy();
    await settle();
    expect(made).toHaveLength(3);
    expect([...destroyed].sort()).toEqual([...made].sort());
  });
});

describe('the default list of the pool after destroy', () => {
  it('is open again when take() runs after destroy(), and a second destroy() reaches it', () => {
    const { device, made, destroyed } = countingDevice();
    const pool = new BufferPool(device);
    pool.take(16, ['storage']);
    pool.destroy();
    pool.take(32, ['map-read']);
    pool.destroy();
    expect(made).toHaveLength(2);
    expect([...destroyed].sort()).toEqual([...made].sort());
  });
});
