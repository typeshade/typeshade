import type { ConsoleLog } from '../../core/console.js';
import type { HostFaceOptions } from './host-face/contracts.js';
import { holdsCpuTier } from './host-face/tiers.js';

export interface ModuleExtras {
  readonly log?: ConsoleLog | undefined;
  readonly glModule?: string | undefined;
  readonly loadModule?: string | undefined;
  readonly loadGlModule?: string | undefined;
  readonly glScope?: string | undefined;
  readonly compact?: boolean | undefined;
  readonly cpu?: boolean | undefined;
  readonly cpuModule?: string | undefined;
  readonly cpuNames?: ReadonlySet<string> | undefined;
}

export function moduleExtras(
  options: HostFaceOptions,
  log: ConsoleLog | undefined,
  cpuNames?: ReadonlySet<string>,
): ModuleExtras {
  return {
    log,
    glModule: options.glModule,
    loadModule: options.loadModule,
    loadGlModule: options.loadGlModule,
    glScope: options.origin ?? options.fileName,
    compact: options.compact === true && options.ir !== true,
    cpu: holdsCpuTier(options.tiers),
    cpuModule: options.cpuModule,
    cpuNames,
  };
}
