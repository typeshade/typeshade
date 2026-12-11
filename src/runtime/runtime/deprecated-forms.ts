import { warnDeprecated } from '../../core/deprecation.js';

const CHANGE = '0174';

export function warnCreateRuntime(): void {
  warnDeprecated(
    'createRuntime()',
    "Open a device with createDevice() and call load, texture, sampler, frame and submit on it. createDevice({ device }) takes a GPUDevice, and createDevice({ prefer: ['webgpu', 'webgl2'] }) matches the old default.",
    CHANGE,
  );
}

export function warnRuntime(): void {
  warnDeprecated(
    'runtime()',
    'Open a device with await createDevice() and keep the object.',
    CHANGE,
  );
}
