// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type {
  ArrowFunction,
  CallExpression,
  Expression,
  FunctionExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionExpression,
  isParenthesizedExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { liftWritten } from '../lower/function-args.js';
import { captureArguments } from '../lower/local-functions/captures.js';

function writtenFunction(callee: Expression): ArrowFunction | FunctionExpression | undefined {
  let x = callee;
  while (isParenthesizedExpression(x)) x = x.expression;
  return isArrowFunction(x) || isFunctionExpression(x) ? x : undefined;
}

export function lowerInvokedFunction(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly expr: Expr | undefined } | undefined {
  const written = writtenFunction(node.expression);
  if (written === undefined || scope.owner() === undefined) return undefined;
  const params: ShaderType[] = [];
  for (const [i, p] of written.parameters.entries()) {
    const arg = node.arguments[i];
    const type =
      p.type !== undefined
        ? mapTsTypeToShaderType(p.type, sourceFile, diagnostics)
        : arg === undefined
          ? undefined
          : scope.lower.expression(arg, sourceFile, scope, diagnostics)?.type;
    if (type === undefined) {
      if (arg === undefined && p.type === undefined) {
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            node,
            `"${p.name.getText(sourceFile)}" has no type written and the call passes no argument for it.`,
            TS_CODES.ARITY_MISMATCH,
          ),
        );
      }
      return { expr: undefined };
    }
    params.push(type);
  }
  const text = `(${params.map(authorTypeText).join(', ')}) => …`;
  const decl = liftWritten(
    written,
    { params, ret: undefined, text },
    'function',
    scope,
    sourceFile,
    diagnostics,
  );
  if (decl === undefined || !scope.calleeReady(decl, written, sourceFile, diagnostics)) {
    return { expr: undefined };
  }
  const shown = 'the function called where it is written';
  const leading = captureArguments(decl, shown, node, sourceFile, scope, diagnostics);
  if (leading === undefined) return { expr: undefined };
  return {
    expr: lowerUserCall(node, decl, sourceFile, scope, diagnostics, {
      shown,
      ...(leading.length > 0 ? { leading } : {}),
    }),
  };
}
