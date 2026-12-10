import { createDevice, type Device } from '../src/runtime.js';

export interface OwnWebGl2Device {
  readonly device: Device;
  release(): Promise<void>;
}

export async function openOwnWebGl2Device(): Promise<OwnWebGl2Device> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('webgl2', { antialias: false });
  if (context === null) throw new Error('no WebGL2 context for the manifest leg');
  const device = await createDevice({ device: context });
  return {
    device,
    release: async () => {
      await device.dispose();
      context.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
