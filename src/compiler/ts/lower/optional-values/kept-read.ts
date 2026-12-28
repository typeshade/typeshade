import type { BinaryExpression, Expression, Identifier, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { keepsAbsent } from '../../binding-model.js';
import type { Binding, LoweringScope } from '../../context.js';
import {
  isOptional,
  logicalTypeKey,
  optionalInner,
  valueOf,
  withoutItsState,
} from '../../optional.js';
import { peek } from '../peek.js';
import { asksOf, isHandedToAnotherPlace } from './asks.js';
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

export function keptValueAlone(
  choice: BinaryExpression,
  contextual: ShaderType | undefined,
  given: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const b = optionalBindingOf(choice.left, scope);
  if (b === undefined || !keepsAbsent(b)) return undefined;
  const right = given ?? peek(choice.right, sourceFile, scope)?.type;
  if (right === undefined || !isOptional(right)) return undefined;
  const isTaken =
    given !== undefined &&
    (asksOf(choice) === 'asked' ||
      (isOptional(contextual) &&
        logicalTypeKey(contextual!) === logicalTypeKey(right) &&
        !givesItsStateAway(choice, scope)));
  return isTaken ? undefined : withoutItsState(valueOf(rawRead(b), optionalInner(b.type)!));
}
