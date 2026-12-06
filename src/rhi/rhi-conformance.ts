import type { RhiDevice } from './rhi.js';
import { RESOURCE_CASES } from './rhi-conformance/resource-cases.js';
import { DRAW_CASES } from './rhi-conformance/draw-cases.js';
import { RASTER_CASES } from './rhi-conformance/raster-cases.js';
import { DEVICE_AND_COMPUTE_CASES } from './rhi-conformance/device-and-compute-cases.js';
import { INTERPOLATION_CASES } from './rhi-conformance/interpolation-cases.js';
import { STATE_CASES } from './rhi-conformance/state-cases.js';
import type { CaseResult, ConformanceCase } from './rhi-conformance/types.js';
export type { CaseResult, ConformanceCase } from './rhi-conformance/types.js';

export const CONFORMANCE: readonly ConformanceCase[] = [
  ...RESOURCE_CASES,
  ...DRAW_CASES,
  ...RASTER_CASES,
  ...DEVICE_AND_COMPUTE_CASES,
  ...INTERPOLATION_CASES,
  ...STATE_CASES,
];

export const NOT_REACHED: Readonly<Record<string, string>> = {
  currentTexture:
    "a canvas is the host's: the compile gate draws the program runtime into a WebGPU and a WebGL2 canvas",
  destroy: 'it ends the device the suite runs on; createRuntime() and rt.destroy() hold it',
};

export async function runConformance(device: RhiDevice): Promise<CaseResult[]> {
  const out: CaseResult[] = [];
  const cpu = device.caps.shaderLanguage === 'cpu';
  for (const c of CONFORMANCE) {
    const refused = cpu ? c.refusedOnCpu : undefined;
    try {
      const r = await c.run(device);
      out.push(
        refused === undefined
          ? { name: c.name, ...r }
          : { name: `${c.name}: ran, and the CPU backend refuses it ("${refused}")` },
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      out.push(
        refused !== undefined && message.includes(refused)
          ? { name: c.name, skipped: `refused: ${message}` }
          : { name: `${c.name}: threw ${message}` },
      );
    }
  }
  return out;
}

export function differences(r: CaseResult): string[] {
  if (r.skipped !== undefined) return [];
  if (r.got === undefined || r.want === undefined) return [`${r.name}: no answer`];
  if (r.got.length !== r.want.length)
    return [`${r.name}: ${r.got.length} numbers read back, ${r.want.length} expected`];
  const out: string[] = [];
  for (let i = 0; i < r.got.length; i++)
    if (!Object.is(r.got[i], r.want[i]) && r.got[i] !== r.want[i])
      out.push(`${r.name}: number ${i} is ${r.got[i]}, expected ${r.want[i]}`);
  return out;
}
