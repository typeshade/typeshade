import type { BinaryExpression, Expression, Identifier, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { keepsAbsent } from '../../binding-model.js';
import type { Binding, LoweringScope } from '../../context.js';
import {
  isOptional,
  logicalTypeKey,
  mayBeOptional,
  optionalInner,
  optionalT,
  valueOf,
  withoutItsState,
} from '../../optional.js';
import { peek } from '../peek.js';
import { isAskedByAChoice, isHandedToAnotherPlace } from './asks.js';
import { optionalBindingOf, rawRead } from './bindings.js';

export function readKeptLocal(id: Identifier, b: Binding, scope: LoweringScope): Expr {
  const value = valueOf(rawRead(b), optionalInner(b.type)!);
  return givesItsStateAway(id, scope) ? withoutItsState(value) : value;
}

function givesItsStateAway(node: Expression, scope: LoweringScope): boolean {
  const keeps = (target: Identifier): boolean => {
    const taker = scope.resolve(target.text);
    return taker !== undefined && keepsAbsent(taker);
  };
  return isHandedToAnotherPlace(node, keeps);
}

function typeOfRight(
  right: Expression,
  inner: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined {
  const wide = mayBeOptional(inner) ? ([1, 2, 3] as const).map((a) => optionalT(inner, a)) : [];
  for (const context of [undefined, ...wide]) {
    const type = peek(right, sourceFile, scope, context)?.type;
    if (type !== undefined) return type;
  }
  return undefined;
}

export function keptValueAlone(
  choice: BinaryExpression,
  read: Expr,
  contextual: ShaderType | undefined,
  offered: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const b = optionalBindingOf(choice.left, scope);
  const isKept = b !== undefined && keepsAbsent(b);
  const value = isKept ? withoutItsState(valueOf(rawRead(b), optionalInner(b.type)!)) : read;
  if (isOptional(value.type)) return undefined;
  const right = offered ?? typeOfRight(choice.right, value.type, sourceFile, scope);
  if (right === undefined || !isOptional(right)) return undefined;
  const isTaken =
    offered !== undefined &&
    (isAskedByAChoice(choice) ||
      (isOptional(contextual) &&
        logicalTypeKey(contextual!) === logicalTypeKey(right) &&
        !givesItsStateAway(choice, scope)));
  return isTaken ? undefined : value;
}
