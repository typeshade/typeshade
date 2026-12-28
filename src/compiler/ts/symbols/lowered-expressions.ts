import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { arraySize } from '../array-size.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { isIntegerLiteralTree } from '../integer-literal-tree.js';
import { fileRunTable } from '../source-file/run-state.js';

export interface LoweredExpression {
  readonly start: number;
  readonly length: number;
  readonly type: ShaderType;
}

type Types = Map<string, ShaderType | null>;
type Sizes = Map<string, number | null>;

interface Table {
  readonly own: Types;
  readonly asArgument: Types;
  readonly sizes: Sizes;
}

const loweredExpressions = new WeakMap<SourceFile, Table>();
const loweredArraySizes = fileRunTable<ReadonlyMap<string, number>>();

const emptyTable = (): Table => ({ own: new Map(), asArgument: new Map(), sizes: new Map() });

function merge(into: Types, key: string, type: ShaderType | null): void {
  const seen = into.get(key);
  if (seen === undefined) into.set(key, type);
  else if (seen !== null && JSON.stringify(seen) !== JSON.stringify(type)) into.set(key, null);
}

function mergeSize(into: Sizes, key: string, size: number | null): void {
  into.set(key, into.has(key) && into.get(key) !== size ? null : size);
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
  const trial = emptyTable();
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
      for (const [key, type] of trial.own) merge(previous.own, key, type);
      for (const [key, type] of trial.asArgument) merge(previous.asArgument, key, type);
      for (const [key, size] of trial.sizes) mergeSize(previous.sizes, key, size);
    },
  };
}

export function openExpressionTable(sourceFile: SourceFile): void {
  loweredExpressions.set(sourceFile, emptyTable());
}

function isNumberWritten(node: Expression): boolean {
  if (isParenthesizedExpression(node)) return isNumberWritten(node.expression);
  if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.MinusToken) {
    return isNumberWritten(node.operand);
  }
  return isNumericLiteral(node) || isIntegerLiteralTree(node);
}

function writtenTypeOf(argument: Expr): ShaderType {
  if (argument.op !== 'construct' || argument.type.kind !== 'vec') return argument.type;
  const only = argument.args.length === 1 ? argument.args[0]!.type : undefined;
  return only?.kind === 'scalar' ? only : argument.type;
}

function recordArguments(
  table: Table,
  sourceFile: SourceFile,
  node: CallExpression,
  args: readonly Expr[],
): void {
  if (args.length !== node.arguments.length) return;
  for (const [i, argument] of node.arguments.entries()) {
    if (!isNumberWritten(argument)) continue;
    merge(table.asArgument, keyOf(sourceFile, argument), writtenTypeOf(args[i]!));
  }
}

export function recordRetargetedSelect(node: Node, value: Extract<Expr, { op: 'select' }>): void {
  const sourceFile = node.getSourceFile();
  const table = loweredExpressions.get(sourceFile);
  if (table === undefined || !isCallExpression(node)) return;
  merge(table.asArgument, keyOf(sourceFile, node), value.type);
  recordArguments(table, sourceFile, node, [value.ifFalse, value.ifTrue, value.cond]);
}

export function recordLoweredExpression(sourceFile: SourceFile, node: Node, value: Expr): void {
  const table = loweredExpressions.get(sourceFile);
  if (table === undefined || (node.flags & NodeFlags.Synthesized) !== 0) return;
  const key = keyOf(sourceFile, node);
  merge(table.own, key, value.type);
  mergeSize(table.sizes, key, arraySize(value.type) ?? null);
  if (isCallExpression(node) && (value.op === 'call' || value.op === 'construct')) {
    recordArguments(table, sourceFile, node, value.args);
  }
}

export function recordLengthName(name: Node, length: number | undefined): void {
  const sourceFile = name.getSourceFile();
  const table = loweredExpressions.get(sourceFile);
  if (table !== undefined) mergeSize(table.sizes, keyOf(sourceFile, name), length ?? 0);
}

export const recordedLength = (sourceFile: SourceFile, name: Node): number | undefined =>
  loweredArraySizes.get(sourceFile)?.get(keyOf(sourceFile, name));

export function loweredTypeOf(sourceFile: SourceFile, node: Node): ShaderType | undefined {
  const table = loweredExpressions.get(sourceFile);
  if (table === undefined) return undefined;
  return table.own.get(keyOf(sourceFile, node)) ?? undefined;
}

export function loweredArraySize(sourceFile: SourceFile, node: Node): number | undefined {
  return loweredArraySizes.get(sourceFile)?.get(keyOf(sourceFile, node));
}

export function closeExpressionTable(sourceFile: SourceFile): LoweredExpression[] {
  const table = loweredExpressions.get(sourceFile);
  loweredExpressions.delete(sourceFile);
  if (table === undefined) return [];
  const sizes = new Map<string, number>();
  for (const [key, size] of table.sizes) if (size !== null) sizes.set(key, size);
  loweredArraySizes.set(sourceFile, sizes);
  const out: LoweredExpression[] = [];
  for (const [key, type] of new Map([...table.own, ...table.asArgument])) {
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
