import type { ConsoleLog } from '../../core/console.js';
import type { RhiBuffer } from '../../rhi/rhi.js';
import type { Taken } from '../program/buffer-pool.js';

export interface PendingConsole {
  readonly buffer: RhiBuffer;
  readonly log: ConsoleLog;
  readonly entry: string;
  readonly size: number;
}

export interface Recording {
  readonly taken: Taken[];
  pending: PendingConsole[];
  scope?: (<T>(record: () => T) => T) | undefined;
}

export interface FrameScope {
  readonly owner: object;
  readonly scope: <T>(record: () => T) => T;
}

export const frameScopes = new WeakMap<object, FrameScope>();

export function rolledBack<T>(pending: PendingConsole[], record: () => T): T {
  const queued = pending.length;
  try {
    return record();
  } catch (err) {
    pending.splice(queued);
    throw err;
  }
}
