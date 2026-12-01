import { decodeConsole, type ConsoleSink } from '../../core/console.js';
import { printConsole, printDropped } from '../../core/console-print.js';
import type { RhiCommandEncoder, RhiDevice } from '../../rhi/rhi.js';
import type { BufferLease } from '../program/buffer-pool.js';
import type { Frame } from '../runtime.js';

type ConsoleRows = Awaited<ReturnType<Frame['submit']>>['console'];

export function consoleReadback(
  rhi: RhiDevice,
  encoder: RhiCommandEncoder,
  lease: BufferLease,
  sink: ConsoleSink | undefined,
): (() => Promise<ConsoleRows>) | undefined {
  const pending = lease.drainConsole();
  if (pending.length === 0) return undefined;
  const copies = pending.map((p) => {
    const staging = lease.take(p.size, ['map-read', 'copy-dst']);
    encoder.copyBufferToBuffer(p.buffer, 0, staging, 0, p.size);
    return { ...p, staging };
  });
  return async () => {
    const rows: { entry: string; lines: number; dropped: number }[] = [];
    for (const c of copies) {
      const words = new Uint32Array(await rhi.readBuffer(c.staging));
      const { events, dropped } = decodeConsole(words, c.log);
      if (sink !== undefined) for (const e of events) sink(e);
      else {
        for (const e of events) printConsole(e, 'GPU');
        printDropped(c.entry, dropped);
      }
      rows.push({ entry: c.entry, lines: events.length, dropped });
    }
    return rows;
  };
}
