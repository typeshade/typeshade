import type { CallExpression, NewExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isImplicitParameter, takesWidthCopies } from '../../implicit-parameters.js';
import { lowerReferenceArgument } from '../references.js';
import type { ClassFunction } from './model.js';
import { ownParameters } from '../../structs/field-function.js';

export interface WidthArguments {
  readonly argTypes: (ShaderType | undefined)[];
  readonly values: Expr[];
}

export function copiesByWidth(cf: ClassFunction): boolean {
  return cf.node !== undefined && cf.accessor === undefined && takesWidthCopies(cf.node);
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
  const values: Expr[] = [];
  let own = 0;
  for (const [i, arg] of (node.arguments ?? []).entries()) {
    if (fnAt.has(i)) {
      argTypes.push(undefined);
      continue;
    }
    const param = cf.stub.params[receiver + own++];
    const declared = ownParameters(member)[i];
    const implicit = declared !== undefined && isImplicitParameter(declared);
    const value =
      param?.mode === 'inout'
        ? lowerReferenceArgument(arg, param, cf.shown, sourceFile, scope, diagnostics)
        : scope.lower.expression(
            arg,
            sourceFile,
            scope,
            diagnostics,
            implicit ? undefined : param?.type,
          );
    if (value === undefined) return undefined;
    values.push(value);
    argTypes.push(value.type);
  }
  return { argTypes, values };
}
