import { checkFp64Flavor } from '../../core/fp64-flavor-option.js';
import type { CallRequest } from '../../core/host-entry.js';
import type { Fp64Flavor } from '../../core/passes/fp64-lower.js';
import { DEFAULT_POOL_BYTES } from '../free-pool.js';
import { refuseUnknownDeviceKey } from '../option-keys.js';
import { instanceRequest } from './request.js';
import { frameOptionsOf, type FrameOptions } from './runtimes.js';
import type { DeviceOptions } from './types.js';

const DEFAULT_TIME_BUDGET_MS = 250;
const MOST_TIME_BUDGET_MS = 60000;

export interface Settings {
  readonly frames: FrameOptions;
  readonly request: CallRequest;
  readonly poolBytes: number;
  readonly timeBudgetMs: number;
  readonly fp64Flavor: 'auto' | Fp64Flavor;
}

export function readSettings(options: DeviceOptions): Settings {
  if (typeof options !== 'object' || options === null)
    throw new TypeError('createDevice(): takes an options object.');
  refuseUnknownDeviceKey(options);
  const given = (['prefer', 'device'] as const).filter((o) => options[o] !== undefined);
  if (given.length > 1)
    throw new TypeError(
      `createDevice(): ${given.map((o) => `"${o}"`).join(' and ')} are exclusive; pass one of prefer and device.`,
    );
  const frames = frameOptionsOf(options);
  const request = instanceRequest(options);
  const poolBytes = options.poolBytes ?? DEFAULT_POOL_BYTES;
  if (!Number.isSafeInteger(poolBytes) || poolBytes < 0)
    throw new TypeError('createDevice(): poolBytes takes a whole number of bytes, 0 or more.');
  const timeBudgetMs = options.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS;
  if (
    typeof timeBudgetMs !== 'number' ||
    !Number.isFinite(timeBudgetMs) ||
    timeBudgetMs < 1 ||
    timeBudgetMs > MOST_TIME_BUDGET_MS
  )
    throw new RangeError(
      `createDevice(): timeBudgetMs takes a finite number of milliseconds from 1 to ${MOST_TIME_BUDGET_MS}.`,
    );
  const fp64Flavor =
    options.fp64Flavor === undefined
      ? 'auto'
      : checkFp64Flavor('createDevice({ fp64Flavor })', options.fp64Flavor);
  if (
    options.subgroups !== undefined &&
    options.subgroups !== 'auto' &&
    options.subgroups !== 'off'
  )
    throw new TypeError(
      `createDevice({ subgroups }): ${JSON.stringify(options.subgroups)} is not a setting; the choices are 'auto' and 'off'.`,
    );
  return { frames, request, poolBytes, timeBudgetMs, fp64Flavor };
}
