import { article } from '../rhi/compressed/blocks.js';
import { compressedFormatOf } from '../rhi/compressed/formats.js';

export const madeByDevice = new WeakSet<object>();

export function refuseOnProgramRuntime(options: { readonly format: string }): void {
  if (compressedFormatOf(options.format) === undefined || madeByDevice.has(options)) return;
  throw new TypeError(
    `texture(): ${article(options.format)} ${options.format} texture is not supported yet on a program runtime (Rule 11.11). device.texture() makes it.`,
  );
}
