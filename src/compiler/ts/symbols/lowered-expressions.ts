import { NodeFlags } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import { fileRunTable } from '../source-file/run-state.js';

export interface LoweredExpression {
  readonly start: number;
  readonly length: number;
  readonly type: ShaderType;
}

interface Recorded {
  readonly type: ShaderType | null;
  readonly size: number | null;
}

const loweredExpressions = new WeakMap<SourceFile, Map<string, Recorded>>();
const loweredArraySizes = fileRunTable<ReadonlyMap<string, number>>();

function agreed(seen: Recorded | undefined, next: Recorded): Recorded {
  if (seen === undefined) return next;
  const isSameType = seen.type !== null && JSON.stringify(seen.type) === JSON.stringify(next.type);
  return {
    type: isSameType ? next.type : null,
    size: seen.size === next.size ? next.size : null,
  };
}

function keyOf(sourceFile: SourceFile, node: Node): string {
  const start = node.getStart(sourceFile);
  return `${start}:${node.getEnd() - start}`;
}

export function captureExpressionRecords<T>(
  sourceFile: SourceFile,
  lower: () => T,
): { value: T; commit: () => void } {
  const previous = loweredExpressions.get(sourceFile);
  if (previous === undefined) return { value: lower(), commit: () => {} };
  const trial = new Map<string, Recorded>();
  loweredExpressions.set(sourceFile, trial);
  let value: T;
  try {
    value = lower();
  } finally {
    loweredExpressions.set(sourceFile, previous);
  }
  return {
    value,
    commit: () => {
      for (const [key, next] of trial) previous.set(key, agreed(previous.get(key), next));
    },
  };
}

export function openExpressionTable(sourceFile: SourceFile): void {
  loweredExpressions.set(sourceFile, new Map());
}

export function recordLoweredExpression(
  sourceFile: SourceFile,
  node: Node,
  type: ShaderType,
): void {
  const table = loweredExpressions.get(sourceFile);
  if (table === undefined || (node.flags & NodeFlags.Synthesized) !== 0) return;
  const key = keyOf(sourceFile, node);
  const size = type.kind === 'array' ? (type.size ?? null) : null;
  table.set(key, agreed(table.get(key), { type, size }));
}

export function loweredTypeOf(sourceFile: SourceFile, node: Node): ShaderType | undefined {
  return loweredExpressions.get(sourceFile)?.get(keyOf(sourceFile, node))?.type ?? undefined;
}

export function loweredArraySize(sourceFile: SourceFile, node: Node): number | undefined {
  return loweredArraySizes.get(sourceFile)?.get(keyOf(sourceFile, node));
}

export function closeExpressionTable(sourceFile: SourceFile): LoweredExpression[] {
  const table = loweredExpressions.get(sourceFile);
  loweredExpressions.delete(sourceFile);
  if (table === undefined) return [];
  const out: LoweredExpression[] = [];
  const sizes = new Map<string, number>();
  loweredArraySizes.set(sourceFile, sizes);
  for (const [key, { type, size }] of table) {
    if (size !== null) sizes.set(key, size);
    if (type === null) continue;
    const [start, length] = key.split(':').map(Number) as [number, number];
    out.push({ start, length, type });
  }
  return out.sort((a, b) => a.start - b.start || b.length - a.length);
}

export function mapLoweredExpressions(
  linked: SourceFile,
  entry: SourceFile,
  expressions: readonly LoweredExpression[],
  at: (start: number, length: number) => { start: number; length: number } | undefined,
): LoweredExpression[] {
  const sizes = new Map<string, number>();
  loweredArraySizes.set(entry, sizes);
  for (const [key, size] of loweredArraySizes.get(linked) ?? []) {
    const [start, length] = key.split(':').map(Number) as [number, number];
    const to = at(start, length);
    if (to !== undefined) sizes.set(`${to.start}:${to.length}`, size);
  }
  return expressions.flatMap((x) => {
    const to = at(x.start, x.length);
    return to === undefined ? [] : [{ ...x, ...to }];
  });
}
