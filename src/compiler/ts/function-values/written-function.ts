// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { liftWritten } from '../lower/function-args.js';
import { lowerPropertyAccess } from '../lower/expression-prop.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { arrowCalling } from './held-callback.js';
import { functionValueEligible, lowerFunctionValue } from './value.js';
import { functionValueSignature, functionValueT } from './registry.js';

export function lowerWrittenFunctionValue(
  node: ts.ArrowFunction | ts.FunctionExpression,
  contextual: ShaderType | undefined,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const signature = functionValueSignature(contextual);
  if (signature === undefined) return undefined;
  const shape = { ...signature, text: authorTypeText(contextual!) };
  const lifted = liftWritten(node, shape, 'value', scope, sourceFile, diagnostics);
  if (lifted === undefined || !functionValueEligible(lifted)) return undefined;
  return lowerFunctionValue(lifted, node, sourceFile, scope, diagnostics);
}

const wrappers = new WeakMap<ts.PropertyAccessExpression, Map<number, ts.ArrowFunction | null>>();

function wrapperOf(
  node: ts.PropertyAccessExpression,
  count: number,
  scope: LoweringScope,
): ts.ArrowFunction | undefined {
  const byCount = wrappers.get(node) ?? new Map<number, ts.ArrowFunction | null>();
  wrappers.set(node, byCount);
  const had = byCount.get(count);
  if (had !== undefined) return had ?? undefined;
  const made = arrowCalling(node, count, scope);
  byCount.set(count, made ?? null);
  return made;
}

export function lowerMethod(
  node: ts.PropertyAccessExpression,
  contextual: ShaderType | undefined,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const receiver =
    node.questionDotToken === undefined
      ? scope.lower.expression(node.expression, sourceFile, scope, [])
      : undefined;
  const owner = receiver?.type.kind === 'struct' ? receiver.type.name : undefined;
  const found =
    owner === undefined ? undefined : memberFunctionOf(owner, node.name.text, 'method', scope);
  const plain =
    owner !== undefined &&
    found?.cf.kind === 'method' &&
    memberFunctionOf(owner, node.name.text, 'get', scope) === undefined &&
    found.cf.takesFunctions === undefined &&
    found.cf.infers !== true &&
    found.cf.node?.parameters.every(
      (p) => p.questionToken === undefined && p.initializer === undefined && !p.dotDotDotToken,
    ) === true;
  if (!plain) return lowerPropertyAccess(node, sourceFile, scope, diagnostics);
  const params = found.decl.params.slice(1).map((p) => p.type);
  const type =
    functionValueSignature(contextual) !== undefined
      ? contextual
      : functionValueT({ params, ret: found.decl.ret });
  const arrow = wrapperOf(node, params.length, scope);
  const before = diagnostics.length;
  const value =
    arrow === undefined
      ? undefined
      : lowerWrittenFunctionValue(arrow, type, sourceFile, scope, diagnostics);
  return value !== undefined || diagnostics.length > before
    ? value
    : lowerPropertyAccess(node, sourceFile, scope, diagnostics);
}
