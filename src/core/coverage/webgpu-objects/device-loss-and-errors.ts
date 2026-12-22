import { andGap, gap, na, raw, typed, type Row } from '../model.js';

export const DEVICE_LOSS_AND_ERRORS_ROWS: readonly Row[] = [
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.lost`',
    covers: ['GPUDevice.lost'],
    evidence:
      'src/runtime/runtime.ts#SubmitResult; src/runtime/device/types.ts#Device.info; src/core/host-entry.ts#GpuDevice.lost; src/rhi/webgl2.ts#GlDevice.destroy',
    webgpu: andGap(
      raw(
        'Device.native',
        'device.native.lost is a property of the GPUDevice that Device.native gives. The call layer reads it only to drop a lost device, so the next call requests another (src/core/host-entry.ts#GpuDevice.lost)',
      ),
      8,
      'no typed surface reports the loss to the host',
      639,
    ),
    webgl2: andGap(
      raw(
        'Device.native',
        'isContextLost is a member of the context Device.native is; `dispose()` loses no context, so a host that wants to lose one passes its own through `createDevice({ device })`',
      ),
      8,
      'no typed surface reports the loss to the host',
      639,
    ),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.pushErrorScope()`',
    covers: ['GPUDevice.pushErrorScope'],
    evidence: 'src/runtime/runtime.ts#RuntimeImpl.submit',
    webgpu: typed(
      'src/runtime/runtime/frame.test.ts',
      'a frame that fails validation is made on the fake device and rejects; Frame.submit() pushes the scope; the out-of-memory and internal filters have no typed spelling; the runtime pushes only a validation scope (src/runtime/runtime.ts:453)',
    ),
    webgl2: na('WebGPU error scopes; WebGL2 has no error scope'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.popErrorScope()`',
    covers: ['GPUDevice.popErrorScope'],
    evidence:
      'src/runtime/runtime/frame.ts#FrameImpl.submit; src/rhi/webgpu.ts#WebGpuDevice.popValidationScope',
    webgpu: typed(
      'src/runtime/runtime/frame.test.ts',
      "an invalid frame, made on the fake device, raises 'The frame did not validate'; Frame.submit() reads the scope; the out-of-memory and internal filters have no typed spelling; the runtime pushes only a validation scope (src/runtime/runtime.ts:453)",
    ),
    webgl2: na('WebGPU error scopes; WebGL2 has no error scope'),
  },
  {
    table: 'A',
    kind: 'WebGPU interface member',
    name: '`GPUDevice.onuncapturederror`',
    covers: ['GPUDevice.onuncapturederror'],
    evidence: 'src/runtime/runtime.ts#SubmitResult; src/runtime/device/types.ts#Device.info',
    webgpu: andGap(
      raw('Device.native', 'device.native'),
      8,
      'no typed surface reports an uncaptured error',
      639,
    ),
    webgl2: gap(
      8,
      'not supported yet on the WebGL2 tier: the runtime raises no event for a GL error',
      639,
    ),
  },
];
