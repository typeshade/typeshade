// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { fileFunctionsOf } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { functionValueSignature, functionValueT } from './registry.js';
import { functionValueMembers, functionValueTag, wantFunctionValue } from './state.js';

export function functionValueEligible(decl: FuncDecl, scope: LoweringScope): boolean {
  return (
    decl.stage === undefined &&
    decl.kernel !== true &&
    decl.ret !== undefined &&
    decl.ret.kind !== 'void' &&
    (fileFunctionsOf(scope.calleeTable()).captures.get(decl.name)?.length ?? 0) === 0
  );
}

export function lowerFunctionValue(decl: FuncDecl, sourceFile: ts.SourceFile): Expr {
  const type = functionValueT({ params: decl.params.map((p) => p.type), ret: decl.ret! });
  const structName = (type as { name: string }).name;
  wantFunctionValue(sourceFile, structName, decl.name);
  return {
    op: 'construct',
    type,
    args: [{ op: 'lit', type: u32T, value: functionValueTag(sourceFile, structName, decl.name) }],
  };
}

export function lowerHeldCall(
  node: ts.CallExpression,
  held: Expr,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const signature = functionValueSignature(held.type)!;
  const structName = (held.type as { name: string }).name;
  const decls = functionValueMembers(sourceFile, structName).map((name) =>
    scope.resolveCallee(name),
  );
  const calls: Expr[] = [];
  for (const [i, decl] of decls.entries()) {
    if (decl === undefined) return undefined;
    const call = lowerUserCall(node, decl, sourceFile, scope, i === 0 ? diagnostics : [], {
      shown: decl.name,
    });
    if (call === undefined) return undefined;
    calls.push(call);
  }
  if (calls.length === 0) return { op: 'lit', type: signature.ret, value: 0 };
  if (calls.length === 1) return calls[0]!;
  return {
    op: 'matchExpr',
    type: signature.ret,
    scrutinee: { op: 'member', type: u32T, base: held, field: 'tag' },
    cases: calls.slice(0, -1).map((call, tag) => [tag, call] as const),
    default: calls[calls.length - 1]!,
  };
}

function heldCallee(
  callee: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (ts.isParenthesizedExpression(callee))
    return heldCallee(callee.expression, sourceFile, scope, diagnostics);
  if (ts.isIdentifier(callee)) {
    const held = scope.resolve(callee.text);
    if (held === undefined || functionValueSignature(held.type) === undefined) return undefined;
    return scope.lower.expression(callee, sourceFile, scope, diagnostics);
  }
  if (
    !ts.isCallExpression(callee) &&
    !ts.isElementAccessExpression(callee) &&
    !ts.isPropertyAccessExpression(callee)
  ) {
    return undefined;
  }
  const value = scope.lower.expression(callee, sourceFile, scope, []);
  return functionValueSignature(value?.type) === undefined ? undefined : value;
}

export function lowerHeldCallOf(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly expr: Expr | undefined } | undefined {
  const value = heldCallee(node.expression, sourceFile, scope, diagnostics);
  if (value === undefined) return undefined;
  return { expr: lowerHeldCall(node, value, sourceFile, scope, diagnostics) };
}
