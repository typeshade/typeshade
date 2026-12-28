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
  const copy: Partial<Record<keyof Pack<E>, unknown>> = {};
  for (const key of Object.keys(program) as (keyof Pack<E>)[])
    try {
      copy[key] = program[key];
    } catch {
      Object.defineProperty(copy, key, Object.getOwnPropertyDescriptor(program, key)!);
    }
  const { wgsl, bindings, entries } = form;
  return Object.assign(copy, { wgsl, bindings, entries }) as Pack<E>;
}
