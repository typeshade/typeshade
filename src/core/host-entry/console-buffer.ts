import { decodeConsole, type ConsoleLog } from '../console.js';
import { printConsole, printDropped } from '../console-print.js';
import { mapped } from '../gpu-readback.js';
import type { GpuBuffer, GpuDevice } from '../host-entry.js';
import { USAGE } from './usage.js';

const CONSOLE_BYTES = 1 << 20;

export interface ConsoleBinding {
  readonly group: number;
  readonly entry: { readonly binding: number; readonly resource: { buffer: GpuBuffer } };
  copy(encoder: {
    copyBufferToBuffer(s: GpuBuffer, so: number, d: GpuBuffer, dO: number, n: number): void;
  }): void;
  print(): Promise<void>;
  release(): void;
}

export function consoleFor(
  d: GpuDevice,
  name: string,
  log: ConsoleLog | undefined,
): ConsoleBinding | undefined {
  if (log === undefined) return undefined;
  const buffer = d.createBuffer({ size: CONSOLE_BYTES, usage: USAGE.STORAGE | USAGE.COPY_SRC });
  const staging = d.createBuffer({ size: CONSOLE_BYTES, usage: USAGE.MAP_READ | USAGE.COPY_DST });
  return {
    group: log.group,
    entry: { binding: log.binding, resource: { buffer } },
    copy: (encoder) => encoder.copyBufferToBuffer(buffer, 0, staging, 0, CONSOLE_BYTES),
    async print() {
      buffer.destroy();
      const { events, dropped } = await mapped(staging, (dv) =>
        decodeConsole(new Uint32Array(dv.buffer), log),
      );
      for (const ev of events) printConsole(ev, 'GPU');
      printDropped(name, dropped);
    },
    release() {
      buffer.destroy();
      staging.destroy();
    },
  };
}
