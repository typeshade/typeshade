import type { Node, SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import { fileRunTable } from '../source-file/run-state.js';

const inferredReturns = fileRunTable<Map<number, ShaderType | null>>();

export function recordInferredReturn(sourceFile: SourceFile, node: Node, type: ShaderType): void {
  let table = inferredReturns.get(sourceFile);
  if (table === undefined) {
    table = new Map();
    inferredReturns.set(sourceFile, table);
  }
  const at = node.getStart(sourceFile);
  const seen = table.get(at);
  if (seen === undefined) table.set(at, type);
  else if (seen !== null && JSON.stringify(seen) !== JSON.stringify(type)) table.set(at, null);
}

export function inferredReturnAt(sourceFile: SourceFile, offset: number): ShaderType | undefined {
  return inferredReturns.get(sourceFile)?.get(offset) ?? undefined;
}

export function mapInferredReturns(
  linked: SourceFile,
  entry: SourceFile,
  at: (offset: number) => number | undefined,
): void {
  const mapped = new Map<number, ShaderType | null>();
  for (const [offset, type] of inferredReturns.get(linked) ?? []) {
    const start = at(offset);
    if (start !== undefined) mapped.set(start, type);
  }
  inferredReturns.set(entry, mapped);
}
