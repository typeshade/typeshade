import type {
  ArrowFunction,
  Expression,
  FunctionExpression,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionExpression,
  isParenthesizedExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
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
  Array.from({ length: count }, (_, i) => `callback_arg_${String(i)}`);
