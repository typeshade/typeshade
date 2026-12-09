import { configuredRuntime, gpuDevice } from '../../core/host-entry.js';
import { glContext } from '../../core/gl-context.js';
import { webgpuDevice } from '../../rhi/webgpu.js';
import { RuntimeImpl, type Runtime } from '../runtime.js';
import { onGl } from './gl-tier.js';

let fallback: Promise<Runtime> | undefined;
let fallbackDevice: object | undefined;

export function defaultRuntime(): Promise<Runtime> {
  const configured = configuredRuntime();
  if (configured !== undefined) return Promise.resolve(configured as Runtime);
  return gpuDevice().then((device) => {
    if (device === null) {
      const gl = glContext();
      if (gl === null)
        throw new Error(
          'This environment has no WebGPU (navigator.gpu is undefined, or gave no adapter) and no WebGL2 context.',
        );
      if (fallbackDevice !== gl) {
        fallbackDevice = gl;
        fallback = onGl(gl, false);
      }
      return fallback!;
    }
    // Why: the call layer asks for a new device once one is lost; so does the default runtime.
    if (fallback === undefined || fallbackDevice !== device) {
      fallbackDevice = device;
      fallback = Promise.resolve(new RuntimeImpl(webgpuDevice(device), {}, false) as Runtime);
    }
    return fallback;
  });
}
