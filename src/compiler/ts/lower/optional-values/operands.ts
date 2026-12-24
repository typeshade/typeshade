import { isMemberPath, optionalBindingOf, rawRead } from './bindings.js';
import { isStale, narrowingAt } from '../../narrowing.js';
import type { Expression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { isOptional, optionalHolding } from '../../optional.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from './diagnostic.js';

export function lowerOptionalOperand(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const b = optionalBindingOf(node, scope);
  if (b !== undefined) return rawRead(b);
  return scope.lower.expression(node, sourceFile, scope, diagnostics);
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
  return (isMemberPath(field) || isIdentifier(field)) && isStale(narrowingAt(sourceFile, field))
    ? holderOf(value)
    : undefined;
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
  if (value.op === 'construct' && value.args.every(readsOnce)) return value;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${node.getText(sourceFile)}" is read twice here, for its flag and its value, and runs ` +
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
