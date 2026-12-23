import type { CpuValue } from './cpu-runtime.js';
import type { HostRun } from './host-externs.js';
import { hostNameOf } from './host-spelling.js';

export const noHostValue = (
  tier: 'cpu' | 'debug',
  kind: 'global' | 'function',
  name: string,
): string => `typeshade/${tier}: host-provided ${kind} '${hostNameOf(name)}' has no CPU value`;

export function readHost(host: HostRun | undefined, tier: 'cpu' | 'debug', name: string): CpuValue {
  if (host === undefined) throw new Error(noHostValue(tier, 'global', name));
  return host.read(name);
}
