// Run a module's compiled program on a device, as an engine does (surface §69, Rules 11.10 and
// 11.11). `createDevice()` opens the first of WebGPU, WebGL2 and the CPU tier that the environment
// has, and `typeshade/runtime` loads the module's default export, its manifest, on it. The host
// records frames and binds values by name.
import { createDevice } from 'typeshade/runtime';
import program from './host-program.shade.ts';

/** Draw a frame into a `width` by `height` texture at each of `times`, then read the last one
 *  back as an image: RGBA, one byte to a channel, the top row first. */
export async function run(
  width = 32,
  height = 32,
  times: readonly number[] = [0, 0.5, 1.25],
): Promise<{ image: { width: number; height: number; rgba: Uint8Array } }> {
  const device = await createDevice(); // the first tier the environment has
  try {
    const pipeline = await device.load(program).render({ targets: ['rgba8unorm'] });
    const target = device.texture({ size: [width, height], format: 'rgba8unorm' });
    for (const time of times) {
      const frame = device.frame();
      frame.pass({ color: [target] }, (pass) =>
        pass.draw(pipeline, { sky: { size: [width, height], time } }, { count: 3 }),
      );
      await frame.submit();
    }
    const rgba = await target.read(); // the last frame
    target.destroy();
    return { image: { width, height, rgba } };
  } finally {
    await device.dispose();
  }
}
