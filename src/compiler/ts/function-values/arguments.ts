// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import type { CallExpression, Expression, NewExpression, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isCallExpression,
  isFunctionExpression,
  isIdentifier,
  isNewExpression,
  isParenthesizedExpression,
} from 'typescript/ast/is';
import type { LoweringScope } from '../context.js';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { logicalTypeKey as typeKey, optionalInner } from '../optional.js';
import { FunctionParams, functionTypeOf } from '../lower/function-types.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { isFunctionValue } from './registry.js';
import { namedCallee } from '../lower/local-functions/named-callee.js';

export const isCallOrNew = (node: Expression): node is CallExpression | NewExpression =>
  isCallExpression(node) || isNewExpression(node);

function bare(e: Expression): Expression {
  let x = e;
  while (isParenthesizedExpression(x)) x = x.expression;
  return x;
}

export function functionContextOf(
  functionParams: ReadonlySet<number> | undefined,
  index: number,
  sourceFile: SourceFile,
): ShaderType | undefined {
  if (!(functionParams instanceof FunctionParams)) return undefined;
  const written = functionTypeOf(functionParams.parameters[index]?.type);
  return written === undefined ? undefined : mapTsTypeToShaderType(written, sourceFile, []);
}

function holdsAValue(
  arg: Expression,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  const x = bare(arg);
  if (isArrowFunction(x) || isFunctionExpression(x)) return false;
  if (isIdentifier(x) && namedCallee(x, scope) !== undefined) return false;
  const read = (wanted: ShaderType | undefined): boolean =>
    isFunctionValue(
      scope.withoutTrace(() => scope.lower.expression(x, sourceFile, scope, [], wanted))?.type,
    );
  return read(contextual) || (contextual !== undefined && read(undefined));
}

export function withoutValueArguments(
  functionParams: ReadonlySet<number> | undefined,
  call: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): ReadonlySet<number> {
  if (!isCallOrNew(call)) return new Set();
  const args = call.arguments ?? [];
  return new Set(
    [...(functionParams ?? [])].filter((i) => {
      const arg = args[i];
      return (
        arg === undefined ||
        !holdsAValue(arg, functionContextOf(functionParams, i, sourceFile), sourceFile, scope)
      );
    }),
  );
}

export function wantsContext(value: Expr, want: ShaderType | undefined): boolean {
  return (
    want !== undefined &&
    isFunctionValue(value.type) &&
    isFunctionValue(optionalInner(want) ?? want) &&
    typeKey(value.type) !== typeKey(want)
  );
}
