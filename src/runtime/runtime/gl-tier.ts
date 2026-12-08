import type { Runtime } from '../runtime.js';

export async function onGl(gl: WebGL2RenderingContext, owned: boolean): Promise<Runtime> {
  const { GlRuntimeImpl } = await import('../gl.js');
  return new GlRuntimeImpl(gl, owned);
}
