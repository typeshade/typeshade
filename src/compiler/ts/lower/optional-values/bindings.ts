import { peek } from '../peek.js';
import type { Expression, Identifier, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import {
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import { keepsAbsent } from '../../binding-model.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { irNameOf, type Binding, type LoweringScope } from '../../context.js';
import { isOptional, optionalAbsence, optionalInner, valueOf } from '../../optional.js';
import { narrowingAt } from '../../narrowing.js';
import { recordedValueType } from './value-types.js';

export const skipParens = (e: Expression): Expression => {
  let x = e;
  while (isParenthesizedExpression(x)) x = x.expression;
  return x;
};

export function optionalBindingOf(node: Expression, scope: LoweringScope): Binding | undefined {
  const x = skipParens(node);
  if (!isIdentifier(x)) return undefined;
  const b = scope.resolve(x.text);
  if (b === undefined || (b.kind !== 'local' && b.kind !== 'param')) return undefined;
  return isOptional(b.type) ? b : undefined;
}

export function isMemberPath(e: Expression): e is PropertyAccessExpression {
  const x = skipParens(e);
  if (!isPropertyAccessExpression(x) || x.questionDotToken !== undefined) return false;
  let base = skipParens(x.expression);
  while (isPropertyAccessExpression(base) && base.questionDotToken === undefined) {
    base = skipParens(base.expression);
  }
  return isIdentifier(base);
}

export function optionalPathOf(
  node: Expression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): { readonly type: ShaderType; readonly text: string } | undefined {
  const b = optionalBindingOf(node, scope);
  if (b !== undefined && keepsAbsent(b)) return undefined;
  if (b !== undefined) return { type: b.type, text: node.getText(sourceFile) };
  if (!isMemberPath(node)) return undefined;
  const value = peek(node, sourceFile, scope);
  if (value === undefined || !isOptional(value.type)) return undefined;
  return { type: value.type, text: node.getText(sourceFile) };
}

export function narrowedStateOf(
  sourceFile: SourceFile,
  id: Identifier | PropertyAccessExpression,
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

export const steppedPlace = (b: Binding, target: Expr): Expr =>
  keepsAbsent(b) ? valueOf(target, optionalInner(b.type)!) : target;
