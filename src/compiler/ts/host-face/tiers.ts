import type { FaceExport, HostExport } from '../host-face-contracts.js';

/** The tiers a build keeps (the `tiers` option of `typeshade/vite`, change 0195): the two GPU tiers
 *  in order, then `'cpu'`, then `'wasm'`. A list without `'cpu'` leaves out the CPU tier. */
export type TypeshadeTiers =
  | readonly ['webgpu', 'webgl2']
  | readonly ['webgpu', 'webgl2', 'cpu']
  | readonly ['webgpu', 'webgl2', 'cpu', 'wasm'];

const KNOWN: readonly string[] = ['webgpu', 'webgl2', 'cpu', 'wasm'];

export function checkedTiers(value: unknown): TypeshadeTiers {
  const named = KNOWN.map((t) => `'${t}'`).join(', ');
  if (!Array.isArray(value) || value.length === 0)
    throw new TypeError(
      `typeshade(): tiers takes a non-empty list of tiers, such as ['webgpu', 'webgl2'].`,
    );
  for (const t of value as unknown[])
    if (typeof t !== 'string' || !KNOWN.includes(t))
      throw new TypeError(
        `typeshade(): ${JSON.stringify(t)} is not a tier; the tiers are ${named}.`,
      );
  const list = value as string[];
  if (new Set(list).size !== list.length)
    throw new TypeError('typeshade(): tiers names a tier twice.');
  for (const kept of ['webgpu', 'webgl2'])
    if (!list.includes(kept))
      throw new TypeError(
        `typeshade(): tiers must keep '${kept}'; only the CPU tier can leave a build (OD-11, OD-15).`,
      );
  if (list.includes('wasm') && !list.includes('cpu'))
    throw new TypeError(
      "typeshade(): tiers names 'wasm' without 'cpu'; the wasm tier holds the software device that the cpu tier is.",
    );
  if (list.join() !== KNOWN.filter((t) => list.includes(t)).join())
    throw new TypeError(`typeshade(): tiers lists the tiers in the order ${named}.`);
  return list as unknown as TypeshadeTiers;
}

export const holdsCpuTier = (tiers: TypeshadeTiers | undefined): boolean =>
  tiers === undefined || (tiers as readonly string[]).includes('cpu');

export function cpuOnlyReason(e: FaceExport | HostExport): string | undefined {
  if (e.kind !== 'kernel') return undefined;
  const { face } = e;
  if (face.gpu === undefined) return `it runs on the CPU, ${face.noGpu ?? 'unknown'}`;
  if (face.gpu.noWebgpu !== undefined && face.gl === undefined)
    return `it does not run on WebGPU, ${face.gpu.noWebgpu}, and ${face.noWebgl2 ?? 'it does not run on WebGL2'}`;
  return undefined;
}

export function withoutCpuOnlyKernels(exports: readonly FaceExport[]): FaceExport[] {
  return exports.map((e): FaceExport => {
    const why = cpuOnlyReason(e);
    return why === undefined
      ? e
      : {
          kind: 'never',
          name: e.name,
          reason: `${why}; the tiers of this build have no CPU tier (change 0195)`,
        };
  });
}

export function cpuOnlyExports(exports: readonly HostExport[]): ReadonlyMap<string, string> {
  return new Map(
    exports.flatMap((e): [string, string][] => {
      const why = cpuOnlyReason(e);
      return why === undefined ? [] : [[e.name, why]];
    }),
  );
}
