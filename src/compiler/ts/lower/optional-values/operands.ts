import { isMemberPath, optionalBindingOf, rawRead } from './bindings.js';
import { isStale, narrowingAt } from '../../narrowing.js';
import type { Expression, SourceFile } from 'typescript/ast';
import { isConditionalExpression, isIdentifier } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { isListTarget } from '../../narrowing/list-targets.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { isObjectType } from '../../object-type.js';
import { peek } from '../peek.js';
import { absenceTaken, takesFromPlainPlace } from './absence-taken.js';
import { mayTakeAbsent } from './asks.js';
import {
  absentLiteral,
  isOptional,
  mayBeOptional,
  noteItsFlagIsRead,
  optionalHolding,
  optionalInner,
  optionalT,
} from '../../optional.js';
import { unionAbsence, unionMembers } from '../../union/registry.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from './diagnostic.js';

const armsOf = (node: Expression): readonly Expression[] => {
  const e = underAssertions(node);
  return isConditionalExpression(e) ? [...armsOf(e.whenTrue), ...armsOf(e.whenFalse)] : [e];
};

function keptTypeOf(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ShaderType | undefined {
  let inner: ShaderType | undefined;
  for (const arm of armsOf(node)) {
    if (absentLiteral(arm) !== undefined) continue;
    const type = peek(arm, sourceFile, scope)?.type;
    if (unionAbsence(type) !== 0) return undefined;
    if (type !== undefined && (isOptional(type) || mayTakeAbsent(arm, sourceFile)))
      inner ??= optionalInner(type) ?? type;
  }
  if (inner === undefined || takesFromPlainPlace(node, sourceFile, scope)) return undefined;
  return isObjectType(inner) || !mayBeOptional(inner)
    ? undefined
    : optionalT(inner, absenceTaken([node], sourceFile, scope));
}

export function lowerOptionalOperand(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const b = optionalBindingOf(node, scope);
  if (b !== undefined) return rawRead(b);
  const chosen = underAssertions(node);
  const kept =
    isConditionalExpression(chosen) && mayTakeAbsent(chosen, sourceFile)
      ? keptTypeOf(chosen, sourceFile, scope)
      : undefined;
  return scope.lower.expression(node, sourceFile, scope, diagnostics, kept);
}

export const isNumberOrBool = (type: ShaderType): boolean =>
  type.kind === 'scalar' || type.kind === 'f64';

export const narrowedScalarField = (value: Expr, node: Expression): Expr | undefined =>
  value.type.kind === 'scalar' && isMemberPath(node) ? optionalHolding(value) : undefined;

function holderOf(value: Expr): Expr | undefined {
  const isNarrowedState = value.op === 'construct' && isOptional(value.type);
  return optionalHolding(isNarrowedState ? value.args[0]! : value);
}

export function staleField(
  value: Expr,
  node: Expression,
  sourceFile: SourceFile,
): Expr | undefined {
  const field = underAssertions(node);
  const isPlace = isMemberPath(field) || (isIdentifier(field) && !isListTarget(field, sourceFile));
  const holder = isPlace && isStale(narrowingAt(sourceFile, field)) ? holderOf(value) : undefined;
  if (holder !== undefined) noteItsFlagIsRead(value);
  return holder;
}

export function once(
  value: Expr,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (readsOnce(value)) return value;
  if (scope.canHoist()) return scope.hoistTemp('_opt', value, node);
  if (!scope.runsCode(value)) return value;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${node.getText(sourceFile)}" is read twice here, for its ${unionMembers(value.type) === undefined ? 'flag' : 'tag'} and its value, and runs ` +
      `once: take it in a const on a line of its own first, or, in a loop's condition, in a ` +
      `local the body assigns.`,
    TS_CODES.UNSUPPORTED,
  );
  return undefined;
}

export const readsOnce = (e: Expr): boolean =>
  e.op === 'varref' ||
  e.op === 'param' ||
  e.op === 'constref' ||
  e.op === 'lit' ||
  (e.op === 'member' && readsOnce(e.base)) ||
  (e.op === 'index' && readsOnce(e.base) && readsOnce(e.idx));
