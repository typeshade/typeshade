// A kernel function over an image: the host passes the output array, and each texel is one iteration.
import { render } from './loop-kernel.shade.ts';

export async function run(size = 32): Promise<Float32Array> {
  const image = new Float32Array(size * size);
  await render([1, 9, 0.5, 6], size, image);
  return image;
}
