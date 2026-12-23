import type { CallExpression, Expression, NewExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isImplicitParameter, takesWidthCopies } from '../../implicit-parameters.js';
import { absentLiteral } from '../../optional.js';
import { writesOwnTypeParameter } from '../function/typed-copies.js';
import { lowerOptionalInitializer } from '../optional-values.js';
import { lowerReferenceArgument } from '../references.js';
import type { ClassFunction } from './model.js';
import { isGenericMethod } from './typed-copies.js';
import { ownParameters } from '../../structs/field-function.js';
import { lowerIntoPlace } from '../counter-reading.js';

export interface WidthArguments {
  readonly argTypes: (ShaderType | undefined)[];
  readonly values: (Expr | undefined)[];
  readonly written: Expression[];
}

export const copiesByWidth = (cf: ClassFunction): boolean =>
  cf.node !== undefined && cf.accessor === undefined && takesWidthCopies(cf.node);

export const copiesByArguments = (cf: ClassFunction): boolean =>
  isGenericMethod(cf) || copiesByWidth(cf);

export function heldArgumentTypes(
  cf: ClassFunction,
  lowered: readonly Expr[],
): (ShaderType | undefined)[] {
  const types: (ShaderType | undefined)[] = lowered.map((value) => value.type);
  for (const i of [...(cf.takesFunctions ?? [])].sort((a, b) => a - b)) {
    types.splice(i, 0, undefined);
  }
  return types;
}

export function lowerWidthArguments(
  cf: ClassFunction,
  node: CallExpression | NewExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): WidthArguments | undefined {
  const member = cf.node!;
  const fnAt = cf.takesFunctions ?? new Set<number>();
  const receiver = cf.kind === 'method' ? 1 : 0;
  const argTypes: (ShaderType | undefined)[] = [];
  const values: (Expr | undefined)[] = [];
  const written: Expression[] = [];
  let own = 0;
  for (const [i, arg] of (node.arguments ?? []).entries()) {
    if (fnAt.has(i)) {
      argTypes.push(undefined);
      continue;
    }
    const param = cf.stub.params[receiver + own++];
    const declared = ownParameters(member)[i];
    const open = isGenericMethod(cf) && writesOwnTypeParameter(declared?.type, member);
    const untyped = open || (declared !== undefined && isImplicitParameter(declared));
    written.push(arg);
    if (open && absentLiteral(arg) !== undefined) {
      values.push(undefined);
      argTypes.push(undefined);
      continue;
    }
    const value =
      param?.mode === 'inout'
        ? lowerReferenceArgument(arg, param, cf.shown, sourceFile, scope, diagnostics)
        : ((open ? lowerOptionalInitializer(arg, sourceFile, scope) : undefined) ??
          lowerIntoPlace(arg, untyped ? undefined : param?.type, sourceFile, scope, diagnostics));
    if (value === undefined) return undefined;
    values.push(value);
    argTypes.push(value.type);
  }
  return { argTypes, values, written };
}

export function lowerDeferredArguments(
  { values, written }: WidthArguments,
  wants: readonly ShaderType[],
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr[] | undefined {
  const out: Expr[] = [];
  for (const [i, value] of values.entries()) {
    const lowered =
      value ?? scope.lower.expression(written[i]!, sourceFile, scope, diagnostics, wants[i]);
    if (lowered === undefined) return undefined;
    out.push(lowered);
  }
  return out;
}
