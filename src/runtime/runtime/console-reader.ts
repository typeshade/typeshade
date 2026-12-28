import type { ConsoleSink } from '../../core/console.js';
import type { RhiBuffer, RhiDevice } from '../../rhi/rhi.js';
import type { PendingConsole } from './recording.js';

export interface ConsoleRow {
  readonly entry: string;
  readonly lines: number;
  readonly dropped: number;
}

export const consoleModule = {
  load: (): Promise<typeof import('./console-rows.js')> => import('./console-rows.js'),
};

export function consoleReader(
  rhi: RhiDevice,
  sink: ConsoleSink | undefined,
  copies: readonly (PendingConsole & { readonly staging: RhiBuffer })[],
): () => Promise<ConsoleRow[]> {
  return async () => {
    const rows: ConsoleRow[] = [];
    for (const c of copies) {
      const words = await rhi.readBuffer(c.staging);
      const { consoleRow } = await consoleModule.load();
      rows.push(consoleRow(sink, c, words));
    }
    return rows;
  };
}
