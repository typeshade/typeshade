import ts from 'typescript';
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

export interface WidthArguments {
  readonly argTypes: (ShaderType | undefined)[];
  readonly values: (Expr | undefined)[];
  readonly written: ts.Expression[];
}

export function copiesByWidth(cf: ClassFunction): boolean {
  return (
    isGenericMethod(cf) ||
    (cf.node !== undefined && cf.accessor === undefined && takesWidthCopies(cf.node))
  );
}

export function lowerWidthArguments(
  cf: ClassFunction,
  node: ts.CallExpression | ts.NewExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): WidthArguments | undefined {
  const member = cf.node!;
  const fnAt = cf.takesFunctions ?? new Set<number>();
  const receiver = cf.kind === 'method' ? 1 : 0;
  const argTypes: (ShaderType | undefined)[] = [];
  const values: (Expr | undefined)[] = [];
  const written: ts.Expression[] = [];
  let own = 0;
  for (const [i, arg] of (node.arguments ?? []).entries()) {
    if (fnAt.has(i)) {
      argTypes.push(undefined);
      continue;
    }
    const param = cf.stub.params[receiver + own++];
    const declared = member.parameters[i];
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
          scope.lower.expression(
            arg,
            sourceFile,
            scope,
            diagnostics,
            untyped ? undefined : param?.type,
          ));
    if (value === undefined) return undefined;
    values.push(value);
    argTypes.push(value.type);
  }
  return { argTypes, values, written };
}

export function lowerDeferredArguments(
  { values, written }: WidthArguments,
  wants: readonly ShaderType[],
  sourceFile: ts.SourceFile,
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
