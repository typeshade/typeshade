import type { Pack } from '../../core/manifest-types.js';
import type { RhiDevice } from '../../rhi/rhi.js';

export function checkDeviceFeatures(program: Pack, rhi: RhiDevice): void {
  for (const f of program.features)
    if (!rhi.caps.hasFeature(f))
      throw new TypeError(
        `The program needs the "${f}" feature, which this device lacks; request it, or pass the program in createDevice({ programs }).`,
      );
  if (rhi.backend !== 'webgpu') return;
  for (const f of program.optionalFeatures ?? [])
    if (!rhi.caps.hasFeature(f))
      throw new TypeError(
        `The program uses the "${f}" feature where a device has it. This device lacks it, and the form of the program for a device without it is not supported yet; run the program on a device that requests the feature (createDevice({ programs }) does).`,
      );
}
