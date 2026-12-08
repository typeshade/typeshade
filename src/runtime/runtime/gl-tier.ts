import type { Runtime } from '../runtime.js';

/** A runtime of the WebGL2 tier on `gl`. The tier and its executor load on first use, so a host
 *  that runs on WebGPU and splits its bundle never fetches them. */
export async function onGl(gl: WebGL2RenderingContext, owned: boolean): Promise<Runtime> {
  const { GlRuntimeImpl } = await import('../gl.js');
  return new GlRuntimeImpl(gl, owned);
}
