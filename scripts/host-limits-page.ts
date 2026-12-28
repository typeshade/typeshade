import { createComputeRunner } from '../src/compute.js';
import { kernelOf } from '../src/core/compute/runner-webgl2-contract-fixtures.js';
import { configure } from '../src/runtime/host/runtime.js';
import { createDevice, type Device, type Pack, type RenderPipeline } from '../src/runtime.js';
import type { HostLimitsReport } from './host-limits-cases.js';

export interface HostLimitsModule {
  readonly default: Pack;
  readonly plain: (canvas: HTMLCanvasElement, bindings: { low: number }) => Promise<void>;
}

const text = (e: unknown): string => String(e);

function contextOf(): { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const gl = canvas.getContext('webgl2', { antialias: false }) as WebGL2RenderingContext;
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  return { canvas, gl };
}

function lossOf(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
  const extension = gl.getExtension('WEBGL_lose_context')!;
  const seen = (name: string): Promise<unknown> =>
    new Promise((resolve) => canvas.addEventListener(name, resolve, { once: true }));
  return {
    lose(): Promise<unknown> {
      const lost = seen('webglcontextlost');
      extension.loseContext();
      return lost;
    },
    async restore(): Promise<void> {
      const restored = seen('webglcontextrestored');
      await new Promise((resolve) => setTimeout(resolve, 0));
      extension.restoreContext();
      await restored;
    },
  };
}

function stoppedContext() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  let lost = (): void => undefined;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    lost();
  });
  const gl = canvas.getContext('webgl2', { antialias: false }) as WebGL2RenderingContext;
  const loss = lossOf(canvas, gl);
  const loseAndRestore = async (): Promise<void> => {
    const event = new Promise<void>((resolve) => (lost = resolve));
    void loss.lose();
    await event;
    await loss.restore();
  };
  return { canvas, gl, loseAndRestore };
}

function loseInside(
  { canvas, gl }: { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext },
  method: 'clearBufferfv' | 'drawArrays' | 'drawArraysInstanced',
): Promise<unknown> {
  const loss = lossOf(canvas, gl);
  return new Promise((resolve) => {
    Object.defineProperty(gl, method, {
      configurable: true,
      value: () => {
        Reflect.deleteProperty(gl, method);
        resolve(loss.lose());
      },
    });
  });
}

function pixel(gl: WebGL2RenderingContext): string {
  const error = gl.getError();
  const bytes = new Uint8Array(4);
  gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  return `${bytes.join(' ')}, GL error ${String(error)}`;
}

async function draws(shade: HostLimitsModule, results: Record<string, string>): Promise<void> {
  const first = contextOf();
  const loss = lossOf(first.canvas, first.gl);
  const draw = (low: number, on = first): Promise<string> =>
    shade.plain(on.canvas, { low }).then(() => pixel(on.gl), text);
  results['draw: before the loss'] = await draw(40);
  let event = loss.lose();
  results['draw: while the context is lost'] = await draw(60);
  await event;
  results['draw: after the lost event'] = await draw(60);
  await loss.restore();
  results['draw: after the restore'] = await draw(80);
  results['draw: again after the restore'] = await draw(120);
  await loss.lose();
  await loss.restore();
  results['draw: after a second loss and restore'] = await draw(160);

  const second = contextOf();
  const secondLoss = lossOf(second.canvas, second.gl);
  event = secondLoss.lose();
  results['draw: the first call meets a lost context'] = await draw(180, second);
  await event;
  await secondLoss.restore();
  results['draw: that canvas after the restore'] = await draw(200, second);

  const stopped = stoppedContext();
  await draw(210, stopped);
  await stopped.loseAndRestore();
  results['draw: after a loss whose event the host stopped'] = await draw(220, stopped);

  const inside = contextOf();
  await draw(230, inside);
  const event3 = loseInside(inside, 'drawArraysInstanced');
  results['draw: the context is lost inside the draw'] = await draw(240, inside);
  await event3;
}

const sized = (e: unknown, limit: string): string =>
  e instanceof TypeError && e.message.includes(limit)
    ? 'refused by the size and the limit'
    : text(e);

async function runs(
  runner: { run(input: Float32Array): Promise<Uint32Array> },
  count: number,
): Promise<string> {
  const input = new Float32Array(count);
  for (let k = 0; k < count; k++) input[k] = (k % 1021) + 1;
  const want = new Uint32Array(input.buffer);
  const got = await runner.run(input);
  const wrong = want.findIndex((v, k) => v !== got[k]);
  return wrong < 0 && got.length === count ? 'right' : `wrong at ${String(wrong)}`;
}

async function runners(results: Record<string, string>): Promise<void> {
  const { canvas, gl } = contextOf();
  const loss = lossOf(canvas, gl);
  const runner = await createComputeRunner(kernelOf(), { prefer: ['webgl2'], gl });
  const run = async (count: number): Promise<string> => {
    try {
      return `${await runs(runner, count)}, GL error ${String(gl.getError())}`;
    } catch (e) {
      return text(e);
    }
  };
  results['runner: before the loss'] = await run(5000);
  const event = loss.lose();
  results['runner: while the context is lost'] = await run(5000);
  await event;
  await loss.restore();
  results['runner: after the restore'] = await run(5000);
  const inside = loseInside({ canvas, gl }, 'drawArrays');
  results['runner: the context is lost inside the run'] = await run(5000);
  await inside;
  await loss.restore();
  const most = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  results['runner: 2048 columns of MAX_TEXTURE_SIZE rows'] = await run(2048 * most);
  results['runner: one element more'] = await run(2048 * most + 1);
}

async function stoppedDevice(): Promise<string> {
  const { gl, loseAndRestore } = stoppedContext();
  const device = await createDevice({ device: gl });
  await loseAndRestore();
  try {
    device.frame();
  } catch (e) {
    if (!text(e).includes('a lost Device stays lost')) return text(e);
    await device.lost;
    return 'refused as lost, and device.lost settles';
  }
  return 'not refused';
}

async function lostInPass(): Promise<string> {
  const context = contextOf();
  const device = await createDevice({ device: context.gl });
  const frame = device.frame();
  frame.pass({ color: [{ target: context.gl, clear: [0, 0, 0, 1] }] }, () => undefined);
  const event = loseInside(context, 'clearBufferfv');
  const result = await frame.submit().then(() => 'resolved', text);
  await event;
  return result;
}

async function lostFrame(): Promise<string> {
  const { canvas, gl } = contextOf();
  const loss = lossOf(canvas, gl);
  const frame = (await createDevice({ device: gl })).frame();
  frame.pass({ color: [{ target: gl, clear: [1, 1, 1, 1] }] }, () => undefined);
  await loss.lose();
  await loss.restore();
  return frame.submit().then(() => `resolved, ${pixel(gl)}`, text);
}

async function refusedInPass(
  tail: RenderPipeline<{ xs: unknown; last: number }>,
  device: Device,
  gl: WebGL2RenderingContext,
): Promise<string> {
  const xs = device.array(new Float32Array(2048 * 2048 + 1));
  const frame = device.frame();
  const getParameter = gl.getParameter.bind(gl);
  gl.clearColor(1 / 255, 2 / 255, 3 / 255, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  let refused = 'not refused';
  gl.getParameter = (name: number) => (name === gl.MAX_TEXTURE_SIZE ? 2048 : getParameter(name));
  try {
    frame.pass({ color: [{ target: gl, clear: [0, 0, 0, 1] }] }, (pass) => {
      pass.setScissorRect(0, 0, 1, 1);
      pass.draw(tail, { xs, last: 0 }, { count: 3 });
    });
    await frame.submit();
  } catch (e) {
    refused = sized(e, '(MAX_TEXTURE_SIZE is 2048)');
  } finally {
    Reflect.deleteProperty(gl, 'getParameter');
  }
  const bound = gl.getParameter(gl.FRAMEBUFFER_BINDING) === null ? 'the host' : 'the runtime';
  const error = gl.getError();
  gl.clearColor(9 / 255, 8 / 255, 7 / 255, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return `${refused}, GL error ${String(error)}, the framebuffer of ${bound}, the canvas ${pixel(gl).split(',')[0]!}`;
}

async function devices(shade: HostLimitsModule, results: Record<string, string>): Promise<void> {
  const { gl } = contextOf();
  const device = await createDevice({ device: gl });
  const most = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const xs = new Float32Array(2048 * most + 2048);
  xs[0] = 33;
  xs[xs.length - 1] = 77;
  const tail = await device.load(shade.default).render({
    vertex: 'whole',
    fragment: 'tail',
    targets: ['rgba8unorm'],
  });
  const frame = device.frame();
  frame.pass({ color: [{ target: gl, clear: [0, 0, 0, 1] }] }, (pass) =>
    pass.draw(tail, { xs, last: xs.length - 1 }, { count: 3 }),
  );
  results['device: a storage buffer past 2048 columns'] = await frame
    .submit()
    .then(() => pixel(gl), text);
  results['device: a refused storage buffer'] = await refusedInPass(tail as never, device, gl);
  results['device: after a loss whose event the host stopped'] = await stoppedDevice();
  results['device: the context is lost inside a pass'] = await lostInPass();
  results['device: a frame recorded before a loss, after the restore'] = await lostFrame();
  let refused = 'not refused';
  try {
    device.texture({ size: [most + 1, 1], format: 'rgba8unorm' });
  } catch (e) {
    refused = sized(e, `${String(most + 1)}x1, and a texture of this WebGL2 context is at most`);
  }
  results['device: a texture past MAX_TEXTURE_SIZE'] =
    `${refused}, GL error ${String(gl.getError())}`;
}

async function webgpu(results: Record<string, string>): Promise<void> {
  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter!.requestDevice();
  const runner = await createComputeRunner(kernelOf(), {
    prefer: ['webgpu'],
    device: device as never,
  });
  const most = device.limits.maxComputeWorkgroupsPerDimension * 64;
  results['webgpu runner: the most workgroups'] = await runs(runner, most).catch(text);
  results['webgpu runner: one workgroup more'] = await runs(runner, most + 1).catch((e: unknown) =>
    sized(e, '(maxComputeWorkgroupsPerDimension)'),
  );
  device.destroy();
}

export async function runHostLimits(shade: HostLimitsModule): Promise<HostLimitsReport> {
  const results: Record<string, string> = {};
  configure({ prefer: ['webgl2'] });
  try {
    await webgpu(results);
    await draws(shade, results);
    await runners(results);
    await devices(shade, results);
  } finally {
    configure({});
  }
  return { results };
}
