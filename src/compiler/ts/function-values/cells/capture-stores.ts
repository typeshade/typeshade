import type { SourceFile } from 'typescript/ast';
import { fileRunTable } from '../../source-file/run-state.js';
import type { CellKind } from './registry.js';

const stores = fileRunTable<ReadonlySet<string>>();

export function noteCaptureStores(sourceFile: SourceFile, kinds: readonly CellKind[]): void {
  stores.set(sourceFile, new Set(kinds.flatMap((k) => [k.arrayName, k.topName, k.makeName])));
}

export const captureStoresOf = (sourceFile: SourceFile): ReadonlySet<string> =>
  stores.get(sourceFile) ?? new Set();
