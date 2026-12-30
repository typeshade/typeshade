import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, Identifier, SourceFile } from 'typescript/ast';
import { isBinaryExpression, isIdentifier } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { keepsAbsent } from '../../binding-model.js';
import { isFunctionValue } from '../../function-values/registry.js';
import type { Binding, LoweringScope } from '../../context.js';
import {
  isOptional,
  logicalTypeKey,
  optionalInner,
  valueOf,
  withoutItsState,
} from '../../optional.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { isAskedByAChoice, isHandedToAnotherPlace, mayTakeAbsent } from './asks.js';
import { takenAlone } from './taken-alone.js';
import { optionalBindingOf, rawRead, skipParens } from './bindings.js';

export function readKeptLocal(id: Identifier, b: Binding, scope: LoweringScope): Expr {
  const inner = optionalInner(b.type)!;
  const read = valueOf(rawRead(b), inner);
  if (b.namesAPlace === true) return read;
  const value = takenAlone(read, id);
  return !isFunctionValue(inner) && givesItsStateAway(id, scope) ? withoutItsState(value) : value;
}

function givesItsStateAway(node: Expression, scope: LoweringScope): boolean {
  const keeps = (target: Identifier): boolean => {
    const taker = scope.resolve(target.text);
    return taker !== undefined && keepsAbsent(taker);
  };
  return isHandedToAnotherPlace(node, keeps);
}

export function clearedLocalOf(
  left: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Identifier | undefined {
  let outer = left;
  let at = underAssertions(outer);
  while (isBinaryExpression(at) && at.operatorToken.kind === SyntaxKind.QuestionQuestionToken) {
    outer = at.left;
    at = underAssertions(outer);
  }
  if (!isIdentifier(at)) return undefined;
  const b = optionalBindingOf(at, scope);
  if (b !== undefined && keepsAbsent(b))
    return isFunctionValue(optionalInner(b.type)) ? undefined : at;
  const readsItsState = b !== undefined && skipParens(outer) === at;
  return !readsItsState && mayTakeAbsent(at, sourceFile) ? at : undefined;
}

export function valueAlone(
  local: Identifier,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const b = optionalBindingOf(local, scope);
  if (b !== undefined && keepsAbsent(b))
    return takenAlone(withoutItsState(valueOf(rawRead(b), optionalInner(b.type)!)), local);
  const isPlain = (read: Expr | undefined): boolean => read !== undefined && !isOptional(read.type);
  const read = scope.keepingIf(() => scope.lower.expression(local, sourceFile, scope, []), isPlain);
  return isPlain(read) ? read : undefined;
}

export function dropsTheStateOfRight(
  choice: BinaryExpression,
  local: Identifier,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  const b = optionalBindingOf(local, scope);
  const handsOnItsState = b !== undefined && !keepsAbsent(b) && isOptional(contextual);
  return handsOnItsState && mayTakeAbsent(choice.right, sourceFile);
}

export function takesTheChoice(
  choice: BinaryExpression,
  contextual: ShaderType | undefined,
  offered: ShaderType | undefined,
  scope: LoweringScope,
): boolean {
  if (offered === undefined) return false;
  if (!isOptional(offered) || isAskedByAChoice(choice)) return true;
  return (
    isOptional(contextual) &&
    logicalTypeKey(contextual!) === logicalTypeKey(offered) &&
    !givesItsStateAway(choice, scope)
  );
}
