import type {
  RhiBuffer,
  RhiCommandEncoder,
  RhiComputePass,
  RhiRenderPass,
  RhiRenderPassDesc,
} from '../rhi.js';
import { checkClearValues } from '../clear-value.js';
import type { GlEncoderHost } from './types.js';
import type { GlBuffer } from './handles.js';
import { pixelState } from '../../core/gl-default-state.js';
import { GlRenderPass } from './render-pass.js';

export const NO_COMPUTE =
  'The WebGL2 backend has no compute pass: a dispatch on WebGL2 runs as the pass program of change 0054 (caps.compute is fragment-emulated).';

export class GlEncoder implements RhiCommandEncoder {
  constructor(private readonly device: GlEncoderHost) {}

  beginRenderPass(desc: RhiRenderPassDesc): RhiRenderPass {
    checkClearValues(desc);
    const state = this.device.state();
    pixelState(state.gl);
    return new GlRenderPass(this.device, state, desc);
  }

  beginComputePass(): RhiComputePass {
    throw new TypeError(NO_COMPUTE);
  }

  copyBufferToBuffer(
    src: RhiBuffer,
    srcOffset: number,
    dst: RhiBuffer,
    dstOffset: number,
    size: number,
  ): void {
    const from = src as GlBuffer;
    const to = dst as GlBuffer;
    if (from.bytes === undefined || to.bytes === undefined)
      throw new TypeError(
        'copyBufferToBuffer on WebGL2 copies between buffers the device made; a host WebGLBuffer holds no bytes the device keeps.',
      );
    if (srcOffset + size > from.size || dstOffset + size > to.size)
      this.device.validation.fail(
        `copyBufferToBuffer: ${size} bytes from ${srcOffset} of ${from.size} to ${dstOffset} of ${to.size} do not fit.`,
      );
    to.bytes.set(from.bytes.subarray(srcOffset, srcOffset + size), dstOffset);
    to.markChanged();
  }
}
