import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { isIntegerLiteralTree } from '../integer-literal-tree.js';

export interface LoweredExpression {
  readonly start: number;
  readonly length: number;
  readonly type: ShaderType;
}

type Types = Map<string, ShaderType | null>;

interface Table {
  readonly own: Types;
  readonly asArgument: Types;
}

const loweredExpressions = new WeakMap<SourceFile, Table>();

const emptyTable = (): Table => ({ own: new Map(), asArgument: new Map() });

function merge(into: Types, key: string, type: ShaderType | null): void {
  const seen = into.get(key);
  if (seen === undefined) into.set(key, type);
  else if (seen !== null && JSON.stringify(seen) !== JSON.stringify(type)) into.set(key, null);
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

function recordArguments(
  table: Table,
  sourceFile: SourceFile,
  node: CallExpression,
  args: readonly Expr[],
): void {
  if (args.length !== node.arguments.length) return;
  for (const [i, argument] of node.arguments.entries()) {
    if (!isNumberWritten(argument)) continue;
    merge(table.asArgument, keyOf(sourceFile, argument), args[i]!.type);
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
  merge(table.own, keyOf(sourceFile, node), value.type);
  if (isCallExpression(node) && (value.op === 'call' || value.op === 'construct')) {
    recordArguments(table, sourceFile, node, value.args);
  }
}

export function loweredTypeOf(sourceFile: SourceFile, node: Node): ShaderType | undefined {
  const table = loweredExpressions.get(sourceFile);
  if (table === undefined) return undefined;
  return table.own.get(keyOf(sourceFile, node)) ?? undefined;
}

export function closeExpressionTable(sourceFile: SourceFile): LoweredExpression[] {
  const table = loweredExpressions.get(sourceFile);
  loweredExpressions.delete(sourceFile);
  if (table === undefined) return [];
  const out: LoweredExpression[] = [];
  for (const [key, type] of new Map([...table.own, ...table.asArgument])) {
    if (type === null) continue;
    const [start, length] = key.split(':').map(Number) as [number, number];
    out.push({ start, length, type });
  }
  return out.sort((a, b) => a.start - b.start || b.length - a.length);
}
