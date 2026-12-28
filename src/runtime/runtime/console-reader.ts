import type { ConsoleSink } from '../../core/console.js';
import type { RhiBuffer, RhiDevice } from '../../rhi/rhi.js';
import type { PipelineShape } from '../program.js';
import type { PendingConsole } from './recording.js';

export interface ConsoleRow {
  readonly entry: string;
  readonly lines: number;
  readonly dropped: number;
}

export const consoleModule = {
  load: (): Promise<typeof import('./console-rows.js')> => import('./console-rows.js'),
};

let rows: typeof import('./console-rows.js') | undefined;

export async function readyToRecord(shape: PipelineShape): Promise<void> {
  if (shape.console !== undefined) rows = await consoleModule.load();
}

export function consoleReader(
  rhi: RhiDevice,
  sink: ConsoleSink | undefined,
  copies: readonly (PendingConsole & { readonly staging: RhiBuffer })[],
): () => Promise<ConsoleRow[]> {
  return async () => {
    const read: ConsoleRow[] = [];
    for (const c of copies) read.push(rows!.consoleRow(sink, c, await rhi.readBuffer(c.staging)));
    return read;
  };
}
