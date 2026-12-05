// A workgroup size chosen when the pipeline is made: the host picks 64 or 256 from the input length.
import { copy } from './workgroup-override.shade.ts';

export async function run(count = 1000): Promise<{ dst: Float32Array }> {
  const src = Float32Array.from({ length: count }, (_, i) => (i % 17) - 8);
  const dst = new Float32Array(count);
  const size = count > 512 ? 256 : 64;
  await copy({ src, dst }, Math.ceil(count / size), { constants: { WG_SIZE: size } });
  return { dst };
}
