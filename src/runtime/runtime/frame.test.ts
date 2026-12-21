import { describe, expect, it } from 'bun:test';
import { packModule } from '../../compiler/ts/pack.js';
import { bothTake } from '../../testing/both-halves.js';
import { createDevice } from '../device.js';
import { cpuRuntime } from '../cpu.js';
import { poolDevice } from '../program/testing/pool-device.js';

const COMPUTE = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  xs[gid.x] = 1.0;
}
`;

async function onFake() {
  const fake = poolDevice();
  const device = await createDevice({ device: fake.device });
  const manifest = packModule(bothTake(COMPUTE, { fileName: 'frame.shade.ts' }).result.module!);
  const pipeline = await device.load(manifest).compute('main');
  const bindings = () => ({ xs: new Float32Array(4) });
  return { fake, device, pipeline, bindings };
}

describe('the validation scopes of a frame', () => {
  it('stay closed for a frame that is made and dropped', async () => {
    const { fake, device } = await onFake();
    device.frame();
    device.frame();
    expect(fake.openScopes()).toBe(0);
  });

  it('stay closed for a frame that is recorded and dropped', async () => {
    const { fake, device, pipeline, bindings } = await onFake();
    device.frame().dispatch(pipeline, bindings(), 1);
    expect(fake.openScopes()).toBe(0);
  });

  it('stay closed when the pass callback of a frame throws', async () => {
    const { fake, device } = await onFake();
    const frame = device.frame();
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    expect(() =>
      frame.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, () => {
        throw new Error('stop');
      }),
    ).toThrow('stop');
    expect(fake.openScopes()).toBe(0);
  });

  it('are balanced for a frame that is recorded and submitted', async () => {
    const { fake, device, pipeline, bindings } = await onFake();
    const frame = device.frame();
    frame.dispatch(pipeline, bindings(), 1);
    await frame.submit();
    expect(fake.openScopes()).toBe(0);
  });

  it('give an error to the frame that caused it, when two frames are open', async () => {
    const { fake, device, pipeline, bindings } = await onFake();
    const a = device.frame();
    const b = device.frame();
    a.dispatch(pipeline, bindings(), 1);
    fake.failNextWrite('bad binding');
    b.dispatch(pipeline, bindings(), 1);
    await expect(a.submit()).resolves.toEqual({ console: [] });
    await expect(b.submit()).rejects.toThrow('The frame did not validate: bad binding');
    expect(fake.openScopes()).toBe(0);
  });

  it('report the first error of a frame, and drop a frame that failed without a leak', async () => {
    const { fake, device, pipeline, bindings } = await onFake();
    const frame = device.frame();
    fake.failNextWrite('first');
    frame.dispatch(pipeline, bindings(), 1);
    fake.failNextWrite('second');
    frame.dispatch(pipeline, bindings(), 1);
    await expect(frame.submit()).rejects.toThrow('The frame did not validate: first');
  });
});

describe('a dispatch into the encoder of a frame', () => {
  it.each(['the encoder of the frame', 'the frame'] as const)(
    'is validated by the frame when its target is %s',
    async (target) => {
      const { fake, device, pipeline, bindings } = await onFake();
      const frame = device.frame();
      fake.failNextWrite('bad binding');
      pipeline.dispatch(target === 'the frame' ? frame : frame.encoder, bindings(), 1);
      expect(fake.openScopes()).toBe(0);
      await expect(frame.submit()).rejects.toThrow('The frame did not validate: bad binding');
      expect(fake.openScopes()).toBe(0);
    },
  );

  it('opens one scope for a record of frame.dispatch', async () => {
    const { fake, device, pipeline, bindings } = await onFake();
    const frame = device.frame();
    const push = fake.device.pushErrorScope;
    let pushes = 0;
    fake.device.pushErrorScope = () => {
      pushes++;
      push();
    };
    frame.dispatch(pipeline, bindings(), 1);
    expect(pushes).toBe(1);
    await frame.submit();
  });
});

describe('the submit of a frame', () => {
  it('rejects when it is called inside a pass callback and the submit fails', async () => {
    const { fake, device } = await onFake();
    const frame = device.frame();
    const target = device.texture({ size: [2, 2], format: 'rgba8unorm' });
    let submitted!: Promise<unknown>;
    fake.failNextSubmit('bad submit');
    frame.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, () => {
      submitted = frame.submit();
    });
    await expect(submitted).rejects.toThrow('The frame did not validate: bad submit');
    expect(fake.openScopes()).toBe(0);
  });

  it('stops the frame from scoping a later record into its encoder', async () => {
    const { fake, device, pipeline, bindings } = await onFake();
    const frame = device.frame();
    await frame.submit();
    const push = fake.device.pushErrorScope;
    let pushes = 0;
    fake.device.pushErrorScope = () => {
      pushes++;
      push();
    };
    try {
      pipeline.dispatch(frame.encoder, bindings(), 1);
    } finally {
      fake.device.pushErrorScope = push;
    }
    expect(pushes).toBe(0);
    expect(fake.openScopes()).toBe(0);
  });
});

describe('a dispatch of a pipeline of another runtime on the same device', () => {
  it('is validated by the frame it is recorded into', async () => {
    const { fake, device, bindings } = await onFake();
    const other = await createDevice({ device: fake.device });
    const manifest = packModule(bothTake(COMPUTE, { fileName: 'frame.shade.ts' }).result.module!);
    const pipeline = await other.load(manifest).compute('main');
    const frame = device.frame();
    fake.failNextWrite('bad binding');
    frame.dispatch(pipeline, bindings(), 1);
    expect(fake.openScopes()).toBe(0);
    await expect(frame.submit()).rejects.toThrow('The frame did not validate: bad binding');
    expect(fake.openScopes()).toBe(0);
  });
});

const LOGS = `"use typeshade";
declare const xs: storage<array<f32>, "read_write">;
@compute([1]) export function main(gid: builtin<"global_invocation_id">) {
  console.log("i", gid.x);
  xs[gid.x] = 1.0;
}
`;

describe('a dispatch of a pipeline of another runtime into a frame', () => {
  it('leaves its console rows and pooled buffers with the runtime of the pipeline', async () => {
    const fake = poolDevice();
    const one = await createDevice({ device: fake.device, console: () => undefined });
    const two = await createDevice({ device: fake.device, console: () => undefined });
    const manifest = packModule(bothTake(LOGS, { fileName: 'logs.shade.ts' }).result.module!);
    const pipeline = await two.load(manifest, { console: true }).compute('main');
    const bindings = () => ({ xs: new Float32Array(4) });
    for (let i = 0; i < 3; i++) {
      const frame = one.frame();
      frame.dispatch(pipeline, bindings(), 1);
      expect((await frame.submit()).console).toEqual([]);
    }
    const rows = (await two.submit(fake.device.createCommandEncoder())).console;
    expect(rows).toEqual(Array(3).fill({ entry: 'main', lines: 0, dropped: 0 }));
    const made = fake.made.length;
    const again = fake.device.createCommandEncoder();
    pipeline.dispatch(again, bindings(), 1);
    await two.submit(again);
    expect(fake.made).toHaveLength(made);
  });
});

describe('a pass of a frame that its targets refuse', () => {
  it('begins no render pass on the encoder', async () => {
    const { fake, device } = await onFake();
    const frame = device.frame();
    expect(() => frame.pass({ bogus: 1 } as never, () => undefined)).toThrow();
    expect(fake.passes.render).toBe(0);
    expect(fake.openScopes()).toBe(0);
  });
});

describe('a frame on the CPU backend', () => {
  it('rejects with what its code threw', async () => {
    const rt = cpuRuntime();
    const frame = rt.frame();
    const pass = (
      frame.encoder as { beginComputePass(): { dispatchWorkgroups(n: number): void } }
    ).beginComputePass();
    pass.dispatchWorkgroups(1);
    await expect(frame.submit()).rejects.toThrow(
      'The dispatch has no pipeline: call setPipeline first.',
    );
    rt.destroy();
  });
});
