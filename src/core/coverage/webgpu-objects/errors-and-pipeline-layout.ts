import { andGap, gap, na, raw, type Row, typed } from '../model.js';

export const ERRORS_AND_PIPELINE_LAYOUT_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDeviceLostInfo.reason`',
    covers: ['GPUDeviceLostInfo.reason'],
    evidence:
      'src/runtime/runtime.ts#SubmitResult; src/runtime/device/types.ts#Device.info; src/core/host-entry.ts#GpuDevice.lost; src/runtime/device/request.ts#checkCapabilities',
    webgpu: andGap(
      raw(
        'Device.native',
        'the host reads the loss record through device.native.lost; the call layer ignores its value (src/core/host-entry.ts#GpuDevice.lost)',
      ),
      8,
      'no typed surface reports the loss reason to the host; the call layer requests a new device once one is lost (src/runtime/runtime.ts:769)',
      639,
    ),
    webgl2: na(
      'the WebGPU device-loss record; WebGL2 reports loss on its context (see GPUDevice.lost)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDeviceLostInfo.message`',
    covers: ['GPUDeviceLostInfo.message'],
    evidence:
      'src/runtime/runtime.ts#SubmitResult; src/runtime/device/types.ts#Device.info; src/core/host-entry.ts#GpuDevice.lost',
    webgpu: andGap(
      raw(
        'Device.native',
        'the host reads the loss record through device.native.lost; the call layer ignores its value (src/core/host-entry.ts#GpuDevice.lost)',
      ),
      8,
      'no typed surface reports the loss record to the host',
      639,
    ),
    webgl2: na(
      'the WebGPU device-loss record; WebGL2 reports loss on its context (see GPUDevice.lost)',
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUError.message`',
    covers: ['GPUError.message'],
    evidence:
      'src/runtime/runtime/frame.ts#FrameImpl.submit; src/rhi/webgpu.ts#WebGpuDevice.popValidationScope',
    webgpu: gap(
      15,
      'typed in code; no test reads it on this target (Rule 11.18): the message is read only in the error branch of Frame.submit(), which no test reaches; Frame.submit() rejects with the validation error of the frame',
      645,
    ),
    webgl2: gap(
      8,
      'not supported yet on the WebGL2 tier: the runtime reads no GL error into an error value',
      639,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface',
    name: '`GPUExternalTexture`',
    covers: ['GPUExternalTexture'],
    evidence: 'docs/language-design.md:1539',
    webgpu: gap(
      12,
      'refused today with no rule number: texture_external is not spelled on this tree (Appendix A); roadmap 13c names it (docs/roadmap.md:229)',
      162,
    ),
    webgl2: gap(
      6,
      'not supported yet on the WebGL2 tier: a video frame can be uploaded to a texture for each frame',
      162,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface',
    name: '`GPUInternalError`',
    covers: ['GPUInternalError'],
    evidence: 'src/runtime/runtime.ts#RuntimeImpl.submit',
    webgpu: andGap(
      raw(
        'Device.native',
        'the host reads this scope through device.native.popErrorScope(); the runtime reads only the validation scope (src/runtime/runtime.ts:453)',
      ),
      8,
      'no typed surface reports this error to the host',
      639,
    ),
    webgl2: gap(
      8,
      'not supported yet on the WebGL2 tier: the runtime reads no GL error into an error value',
      639,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface',
    name: '`GPUOutOfMemoryError`',
    covers: ['GPUOutOfMemoryError'],
    evidence: 'src/runtime/runtime.ts#RuntimeImpl.submit',
    webgpu: andGap(
      raw(
        'Device.native',
        'the host reads this scope through device.native.popErrorScope(); the runtime reads only the validation scope (src/runtime/runtime.ts:453)',
      ),
      8,
      'no typed surface reports this error to the host',
      639,
    ),
    webgl2: gap(
      8,
      'not supported yet on the WebGL2 tier: the runtime does not map GL_OUT_OF_MEMORY to an error value',
      639,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUPipelineError.reason`',
    covers: ['GPUPipelineError.reason'],
    evidence:
      'src/runtime/program.ts#ProgramImpl~"The compute pipeline of"; src/runtime/program.ts#ProgramImpl~"The render pipeline of"',
    webgpu: gap(
      8,
      'the runtime rethrows an Error that holds only the message, so the reason is not passed on (src/runtime/program.ts:1579-1586, 1675-1682)',
      639,
    ),
    webgl2: gap(
      8,
      'not supported yet on the WebGL2 tier: the runtime does not turn a failed link into a reason',
      639,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface',
    name: '`GPUPipelineLayout`',
    covers: ['GPUPipelineLayout'],
    evidence: 'src/runtime/program.ts#ProgramImpl~"layouts.push(layout)"',
    webgpu: typed('journeys/textures/journey.mjs', 'from the manifest'),
    webgl2: na('a WebGPU API object, not a capability: WebGL2 has no pipeline layout object'),
  },
];
