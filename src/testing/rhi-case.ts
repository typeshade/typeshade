import { cpuDevice } from '../rhi/cpu.js';
import type { CpuProgram } from '../rhi/cpu-program.js';
import { runCase } from '../rhi/rhi-conformance.js';
import type { CaseResult, ConformanceCase } from '../rhi/rhi-conformance/types.js';
import type { RhiDevice, RhiTextureTarget } from '../rhi/rhi.js';
import { cpuProgramOf } from './cpu-program.js';

const over = (device: RhiDevice, swap: Partial<Record<keyof RhiDevice, unknown>>): RhiDevice =>
  new Proxy(device, {
    get(target, key) {
      if (key in swap) return swap[key as keyof RhiDevice];
      const v = Reflect.get(target, key, target) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });

export function compilingDevice(): RhiDevice {
  const device = cpuDevice();
  const built = new Map<string, CpuProgram>();
  return over(device, {
    createShaderModule: (code: string | CpuProgram) => {
      if (typeof code !== 'string') return device.createShaderModule(code);
      let p = built.get(code);
      if (p === undefined) built.set(code, (p = cpuProgramOf(code)));
      return device.createShaderModule(p);
    },
  });
}

const bump = (bytes: Uint8Array): Uint8Array => {
  const out = bytes.slice();
  if (out.length > 0) out[out.length - 1] = (out[out.length - 1]! + 1) & 0xff;
  return out;
};

export const onCpu = (c: ConformanceCase): Promise<CaseResult> => runCase(compilingDevice(), c);

export function onPerturbedCpu(c: ConformanceCase): Promise<CaseResult> {
  const device = compilingDevice();
  return runCase(
    over(device, {
      readTexture: async (t: never, n: number, target?: RhiTextureTarget) =>
        bump(await device.readTexture(t, n, target)),
      readBuffer: async (b: never) => bump(new Uint8Array(await device.readBuffer(b))).buffer,
      popValidationScope: async () => (await device.popValidationScope()) ?? 'perturbed',
    }),
    c,
  );
}
