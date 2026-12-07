import { decodeConsole, type ConsoleSink } from '../../core/console.js';
import { printConsole, printDropped } from '../../core/console-print.js';
import type { RhiBuffer, RhiDevice } from '../../rhi/rhi.js';
import type { PendingConsole } from './recording.js';

export interface ConsoleRow {
  readonly entry: string;
  readonly lines: number;
  readonly dropped: number;
}

export function consoleReader(
  rhi: RhiDevice,
  sink: ConsoleSink | undefined,
  copies: readonly (PendingConsole & { readonly staging: RhiBuffer })[],
): () => Promise<ConsoleRow[]> {
  return async () => {
    const rows: ConsoleRow[] = [];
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
