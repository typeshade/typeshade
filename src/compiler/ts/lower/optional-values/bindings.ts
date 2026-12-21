import { peekingReads } from '../../abstract-const.js';
import { ts } from '../../api/index.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { irNameOf, type Binding, type LoweringScope } from '../../context.js';
import { isOptional, optionalAbsence } from '../../optional.js';
import { narrowingAt } from '../../narrowing.js';
import { recordedValueType } from './value-types.js';

export const skipParens = (e: ts.Expression): ts.Expression => {
  let x = e;
  while (ts.isParenthesizedExpression(x)) x = x.expression;
  return x;
};

export function optionalBindingOf(node: ts.Expression, scope: LoweringScope): Binding | undefined {
  const x = skipParens(node);
  if (!ts.isIdentifier(x)) return undefined;
  const b = scope.resolve(x.text);
  if (b === undefined || (b.kind !== 'local' && b.kind !== 'param')) return undefined;
  return isOptional(b.type) ? b : undefined;
}

export function isMemberPath(e: ts.Expression): e is ts.PropertyAccessExpression {
  const x = skipParens(e);
  if (!ts.isPropertyAccessExpression(x) || x.questionDotToken !== undefined) return false;
  let base = skipParens(x.expression);
  while (ts.isPropertyAccessExpression(base) && base.questionDotToken === undefined) {
    base = skipParens(base.expression);
  }
  return ts.isIdentifier(base);
}

export function optionalPathOf(
  node: ts.Expression,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
): { readonly type: ShaderType; readonly text: string } | undefined {
  const b = optionalBindingOf(node, scope);
  if (b !== undefined) return { type: b.type, text: node.getText(sourceFile) };
  if (!isMemberPath(node)) return undefined;
  const value = peekingReads(() => scope.lower.expression(node, sourceFile, scope, []));
  if (value === undefined || !isOptional(value.type)) return undefined;
  return { type: value.type, text: node.getText(sourceFile) };
}

export function narrowedStateOf(
  sourceFile: ts.SourceFile,
  id: ts.Identifier | ts.PropertyAccessExpression,
  type?: ShaderType,
): 'present' | 'absent' | undefined {
  const n = narrowingAt(sourceFile, id);
  if (n === undefined) return undefined;
  if (n === 'absent') return n;
  if (typeof n === 'number') {
    const states = n & ((optionalAbsence(type) ?? 1) | 4);
    return states === 4 ? 'present' : (states & 4) === 0 ? 'absent' : undefined;
  }
  for (const source of n.sources) {
    if (source === null) continue;
    const from = recordedValueType(source);
    if (from === undefined || isOptional(from)) return undefined;
  }
  return 'present';
}

export const rawRead = (b: Binding): Expr =>
  b.kind === 'param'
    ? { op: 'param', type: b.type, name: irNameOf(b) }
    : { op: 'varref', type: b.type, name: irNameOf(b) };
