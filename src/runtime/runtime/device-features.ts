import type { Pack, PackBindings } from '../../core/manifest-types.js';
import type { RhiDevice } from '../../rhi/rhi.js';

export function checkDeviceFeatures<E extends PackBindings>(
  program: Pack<E>,
  rhi: RhiDevice,
): Pack<E> {
  for (const f of program.features)
    if (!rhi.caps.hasFeature(f))
      throw new TypeError(
        `The program needs the "${f}" feature, which this device lacks; request it, or pass the program in createDevice({ programs }).`,
      );
  if (rhi.backend !== 'webgpu') return program;
  const lacks = (program.optionalFeatures ?? []).some((f) => !rhi.caps.hasFeature(f));
  const form = program.atomicFallback;
  if (!lacks || form === undefined) return program;
  if ('none' in form) throw new TypeError(`The program has no form for this device: ${form.none}`);
  return { ...program, wgsl: form.wgsl, bindings: form.bindings, entries: form.entries };
}
