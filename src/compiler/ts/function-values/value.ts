// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, u32T, type ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { resultCopyOf } from '../use-inference.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { hoistedArguments, isElastic, refuseShortRestCall } from '../lower/omitted-arguments.js';
import { functionValueSignature, functionValueT, type FunctionSignature } from './registry.js';
import { zeroOfInner } from '../optional/values.js';
import { heldCaptureValues, type HeldCaptures } from './captured.js';
import { lowerInvokedFunction } from './invoked.js';
import { lowerPropertyAccess } from '../lower/expression-prop.js';
import type { ReceiverRead } from '../lower/receiver.js';
import { cellRead } from './cells/registry.js';
import {
  functionValueCaptures,
  functionValueMembers,
  functionValueTag,
  slotLayoutOf,
  wantFunctionValue,
} from './state.js';

export function functionValueEligible(decl: FuncDecl): boolean {
  return decl.stage === undefined && decl.kernel !== true && decl.ret !== undefined;
}

export function lowerFunctionValue(
  decl: FuncDecl,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
  shown: string = decl.name,
  given?: HeldCaptures,
): Expr | undefined {
  const own = decl.params.slice(scope.capturesOf(decl.name).length);
  const type = contextual ?? functionValueT({ params: own.map((p) => p.type), ret: decl.ret! });
  const structName = (type as { name: string }).name;
  const held =
    given ?? heldCaptureValues(decl, shown, node, sourceFile, scope, diagnostics, structName);
  if (held === undefined) return undefined;
  const captured = held.values;
  wantFunctionValue(sourceFile, structName, decl.name, held.slots);
  const mine = slotLayoutOf(sourceFile, structName);
  const where = mine.of.get(decl.name) ?? [];
  const args: Expr[] = [
    { op: 'lit', type: u32T, value: functionValueTag(sourceFile, structName, decl.name) },
  ];
  for (const [i, slot] of mine.slots.entries()) {
    const j = where.indexOf(i);
    args.push(j >= 0 ? captured[j]! : zeroOfInner(slot, (n) => scope.structByName(n)));
  }
  return { op: 'construct', type, args };
}

function forwardDeclaration(
  name: string,
  captures: readonly { readonly type: ShaderType }[],
  signature: FunctionSignature,
): FuncDecl {
  return {
    name,
    params: [
      ...captures.map((c, i) => ({ name: `captured_${String(i)}`, type: c.type })),
      ...signature.params.map((type, i) => ({ name: `a${String(i)}`, type })),
    ],
    ret: signature.ret,
    body: [],
  };
}

function emittedCallee(scope: LoweringScope, name: string): FuncDecl | undefined {
  return scope.calleeTable().get(name);
}

export function heldMemberCalls(
  node: ts.CallExpression,
  held: Expr,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr[] | undefined {
  const signature = functionValueSignature(held.type)!;
  const structName = (held.type as { name: string }).name;
  const layout = slotLayoutOf(sourceFile, structName);
  const names = functionValueMembers(sourceFile, structName);
  const decls = names.map(
    (name) =>
      emittedCallee(scope, name) ??
      forwardDeclaration(name, functionValueCaptures(sourceFile, structName, name), signature),
  );
  if (signature.rest !== undefined) {
    for (const [i, decl] of decls.entries()) {
      const captured = (layout.of.get(names[i]!) ?? []).length;
      if (refuseShortRestCall(node, decl, captured, sourceFile, diagnostics)) return undefined;
    }
  }
  const takes = decls.map((d, i) => d.params.length - (layout.of.get(names[i]!) ?? []).length);
  const least = Math.min(...takes);
  const hoisted =
    isElastic(signature) && node.arguments.length > least
      ? hoistedArguments(
          node.arguments,
          least,
          (i) => signature.params[i] ?? signature.rest,
          node.expression.getText(sourceFile),
          sourceFile,
          scope,
          diagnostics,
        )
      : null;
  if (hoisted === undefined) return undefined;
  const calls: Expr[] = [];
  for (const [i, decl] of decls.entries()) {
    if (decl === undefined) return undefined;
    const slots = layout.of.get(names[i]!) ?? [];
    const mine = functionValueCaptures(sourceFile, structName, names[i]!);
    const leading = slots.map((slot, j): Expr => {
      const read: Expr = {
        op: 'member',
        type: layout.slots[slot]!,
        base: held,
        field: `c${String(slot)}`,
      };
      const cell = mine[j]?.cell;
      return cell === undefined ? read : cellRead(cell, read);
    });
    const call = lowerUserCall(
      node,
      resultCopyOf(decl, signature.ret, sourceFile) ?? decl,
      sourceFile,
      scope,
      i === 0 ? diagnostics : [],
      {
        shown: decl.name,
        shape: signature,
        ...(leading.length > 0 ? { leading } : {}),
        ...(hoisted === null
          ? {}
          : {
              lowered: hoisted.slice(0, takes[i]),
              written: node.arguments.slice(0, takes[i]),
            }),
      },
    );
    if (call === undefined) return undefined;
    calls.push(call);
  }
  return calls;
}

export function lowerHeldCall(
  node: ts.CallExpression,
  held: Expr,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const signature = functionValueSignature(held.type)!;
  const calls = heldMemberCalls(node, held, sourceFile, scope, diagnostics);
  if (calls === undefined) return undefined;
  if (calls.length === 0) return { op: 'lit', type: signature.ret, value: 0 };
  if (calls.length === 1) return calls[0]!;
  const type = calls.every((c) => typeKey(c.type) === typeKey(calls[0]!.type))
    ? calls[0]!.type
    : signature.ret;
  return {
    op: 'matchExpr',
    type,
    scrutinee: { op: 'member', type: u32T, base: held, field: 'tag' },
    cases: calls.slice(0, -1).map((call, tag) => [tag, call] as const),
    default: calls[calls.length - 1]!,
  };
}

export function lowerHeldVoidCall(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly stmt: Stmt | undefined } | undefined {
  const held = heldCallee(node.expression, sourceFile, scope, []);
  if (held === undefined || functionValueSignature(held.type)!.ret.kind !== 'void') {
    return undefined;
  }
  const calls = heldMemberCalls(node, held, sourceFile, scope, diagnostics);
  if (calls === undefined) return { stmt: undefined };
  const bodies = calls.map((expr): Stmt[] => [{ s: 'call', expr }]);
  if (bodies.length === 1) return { stmt: { s: 'call', expr: calls[0]! } };
  return {
    stmt: {
      s: 'switch',
      scrut: { op: 'member', type: u32T, base: held, field: 'tag' },
      cases: bodies.slice(0, -1).map((body, tag) => ({ values: [tag], body })),
      defaultBody: bodies[bodies.length - 1]!,
    },
  };
}

function heldCallee(
  callee: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  receiver?: ReceiverRead,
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
    !ts.isConditionalExpression(callee) &&
    !ts.isElementAccessExpression(callee) &&
    !ts.isPropertyAccessExpression(callee)
  ) {
    return undefined;
  }
  const value = ts.isPropertyAccessExpression(callee)
    ? lowerPropertyAccess(callee, sourceFile, scope, [], receiver)
    : scope.lower.expression(callee, sourceFile, scope, []);
  return functionValueSignature(value?.type) === undefined ? undefined : value;
}

export function lowerHeldCallOf(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  receiver: ReceiverRead | undefined,
): { readonly expr: Expr | undefined } | undefined {
  const invoked = lowerInvokedFunction(node, sourceFile, scope, diagnostics);
  if (invoked !== undefined) return invoked;
  const value = heldCallee(node.expression, sourceFile, scope, diagnostics, receiver);
  if (value === undefined) return undefined;
  receiver?.(diagnostics);
  return { expr: lowerHeldCall(node, value, sourceFile, scope, diagnostics) };
}
