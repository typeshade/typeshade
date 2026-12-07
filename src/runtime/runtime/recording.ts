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
  scope?: <T>(record: () => T) => T;
}
