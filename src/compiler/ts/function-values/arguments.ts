// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { ts } from '../api/index.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { FunctionParams, functionTypeOf } from '../lower/function-types.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { isFunctionValue } from './registry.js';

function bare(e: ts.Expression): ts.Expression {
  let x = e;
  while (ts.isParenthesizedExpression(x)) x = x.expression;
  return x;
}

export function functionContextOf(
  functionParams: ReadonlySet<number> | undefined,
  index: number,
  sourceFile: ts.SourceFile,
): ShaderType | undefined {
  if (!(functionParams instanceof FunctionParams)) return undefined;
  const written = functionTypeOf(functionParams.parameters[index]?.type);
  return written === undefined ? undefined : mapTsTypeToShaderType(written, sourceFile, []);
}

function holdsAValue(
  arg: ts.Expression,
  contextual: ShaderType | undefined,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): boolean {
  const x = bare(arg);
  if (ts.isArrowFunction(x) || ts.isFunctionExpression(x)) return false;
  if (ts.isIdentifier(x) && scope.resolveCallee(x.text) !== undefined) return false;
  const scratch: TsCompilerDiagnostic[] = [];
  return isFunctionValue(scope.lower.expression(x, sourceFile, scope, scratch, contextual)?.type);
}

export function withoutValueArguments(
  functionParams: ReadonlySet<number> | undefined,
  call: ts.CallExpression | ts.NewExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): ReadonlySet<number> {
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
