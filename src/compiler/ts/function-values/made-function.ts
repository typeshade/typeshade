import type {
  ArrowFunction,
  Expression,
  FunctionExpression,
  Node,
  SourceFile,
} from 'typescript/ast';
import type { Origin } from './identity/origin.js';
import {
  isArrowFunction,
  isFunctionExpression,
  isParenthesizedExpression,
} from 'typescript/ast/is';
import { isMadeName, madeHint, madeName } from '../../../core/ir/marked-names.js';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { isObjectType } from '../object-type.js';
import { functionsRunAsACallback } from '../object-reference/held-functions.js';
import { takesDirectly, takesThePlace } from '../object-reference/written.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export interface MadeBody {
  readonly scope: LoweringScope;
  readonly sourceFile: SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
  readonly param: (name: string) => Expr;
}

export interface MadeFunction {
  readonly kind: 'made-function';
  readonly site: Expression;
  readonly parameters: readonly string[];
  readonly reads: readonly Node[];
  readonly stands?: (scope: LoweringScope) => Origin | undefined;
  readonly value: (body: MadeBody) => Expr | undefined;
}

export type FunctionArgument = ArrowFunction | FunctionExpression | MadeFunction;

export const isMadeFunction = (argument: FunctionArgument): argument is MadeFunction =>
  argument.kind === 'made-function';

export function unparenthesized(x: Expression): Expression {
  return isParenthesizedExpression(x) ? unparenthesized(x.expression) : x;
}

export const isWritten = (x: Expression): x is ArrowFunction | FunctionExpression =>
  isArrowFunction(x) || isFunctionExpression(x);

export const argumentNames = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => madeName(`callback_arg_${String(i)}`));

export const isArgumentName = (name: string): boolean =>
  isMadeName(name) && /^callback_arg_\d+$/.test(madeHint(name));

export function madeParameters(
  made: MadeFunction,
  types: readonly ShaderType[],
): FuncDecl['params'][number][] {
  const names = argumentNames(made.parameters.length);
  const given = functionsRunAsACallback(made.site);
  const handsOn = (name: string): boolean =>
    given.some((f) => {
      const q = f.parameters[names.indexOf(name)];
      return q !== undefined && takesThePlace(q, made.site.getSourceFile()) && !takesDirectly(q);
    });
  return made.parameters.map((name, i) => {
    const type = types[i]!;
    return { name, type, ...(isObjectType(type) && handsOn(name) ? { mode: 'inout' } : {}) };
  });
}
