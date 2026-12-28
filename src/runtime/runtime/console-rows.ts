import { decodeConsole, type ConsoleSink } from '../../core/console.js';
import { printConsole, printDropped } from '../../core/console-print.js';
import type { ConsoleRow } from './console-reader.js';
import type { PendingConsole } from './recording.js';

export function consoleRow(
  sink: ConsoleSink | undefined,
  { log, entry }: PendingConsole,
  words: ArrayBuffer,
): ConsoleRow {
  const { events, dropped } = decodeConsole(new Uint32Array(words), log);
  if (sink !== undefined) for (const e of events) sink(e);
  else {
    for (const e of events) printConsole(e, 'GPU');
    printDropped(entry, dropped);
  }
  return { entry, lines: events.length, dropped };
}
