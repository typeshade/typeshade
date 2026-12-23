// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import type { CallExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { runningFirst } from '../sequence/moved.js';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, u32T, type ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { emittedCallee } from '../emitted-callee.js';
import { resultCopyOf } from '../use-inference.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { hoistedArguments, isElastic, refuseShortRestCall } from '../lower/omitted-arguments.js';
import { functionValueSignature, functionValueT, type FunctionSignature } from './registry.js';
import { zeroOfInner } from '../optional/values.js';
import { heldCaptureValues, type HeldCaptures } from './captured.js';
import { lowerInvokedFunction } from './invoked.js';
import { lowerPropertyAccess } from '../lower/expression-prop.js';
import { argumentsOnce } from './arguments-once.js';
import { cellRead } from './cells/registry.js';
import { refuseCopiedPlaces } from './copied-places.js';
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
  node: Node,
  sourceFile: SourceFile,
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
    const value = captured[j];
    const fits = value !== undefined && typeKey(value.type) === typeKey(slot);
    args.push(fits ? value : zeroOfInner(slot, (n) => scope.structByName(n)));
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

export function heldMemberCalls(
  node: Expression,
  held: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  lowered?: readonly Expr[],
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
  const written = lowered === undefined && isCallExpression(node) ? node : undefined;
  const passed = lowered?.length ?? written?.arguments.length;
  if (signature.rest !== undefined && passed !== undefined) {
    for (const [i, decl] of decls.entries()) {
      const captured = (layout.of.get(names[i]!) ?? []).length;
      if (refuseShortRestCall(node, passed, decl, captured, sourceFile, diagnostics)) {
        return undefined;
      }
    }
  }
  if (lowered !== undefined) {
    for (const [i, decl] of decls.entries()) {
      const captured = (layout.of.get(names[i]!) ?? []).length;
      if (refuseCopiedPlaces(decl, captured, lowered, node, decl.name, sourceFile, diagnostics)) {
        return undefined;
      }
    }
  }
  const takes = decls.map((d, i) => d.params.length - (layout.of.get(names[i]!) ?? []).length);
  const least = Math.min(...takes);
  const once =
    written === undefined || decls.length < 2
      ? undefined
      : argumentsOnce(
          written.arguments,
          (i) => signature.params[i] ?? signature.rest,
          (i) => decls.some((d, k) => d.params[d.params.length - takes[k]! + i]?.mode === 'inout'),
          sourceFile,
          scope,
        );
  const hoisted =
    once !== undefined
      ? once
      : written !== undefined && isElastic(signature) && written.arguments.length > least
        ? hoistedArguments(
            written.arguments,
            least,
            (i) => signature.params[i] ?? signature.rest,
            written.expression.getText(sourceFile),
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
    const own: TsCompilerDiagnostic[] = [];
    const call = lowerUserCall(
      node,
      resultCopyOf(decl, signature.ret, sourceFile) ?? decl,
      sourceFile,
      scope,
      i === 0 ? diagnostics : own,
      {
        shown: decl.name,
        shape: signature,
        ...(leading.length > 0 ? { leading } : {}),
        ...(lowered !== undefined
          ? { lowered: lowered.slice(0, takes[i]), written: lowered.map(() => node) }
          : hoisted === null
            ? {}
            : {
                lowered: hoisted.slice(0, takes[i]),
                written: written!.arguments.slice(0, takes[i]),
              }),
      },
    );
    if (call === undefined) {
      diagnostics.push(...own);
      return undefined;
    }
    calls.push(runningFirst(call, hoisted ?? []));
  }
  return calls;
}

export function lowerHeldCall(
  node: Expression,
  held: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  lowered?: readonly Expr[],
): Expr | undefined {
  const signature = functionValueSignature(held.type)!;
  const calls = heldMemberCalls(node, held, sourceFile, scope, diagnostics, lowered);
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
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly stmt: Stmt | undefined } | undefined {
  const givesNothing = (value: Expr | undefined): value is Expr =>
    functionValueSignature(value?.type)?.ret.kind === 'void';
  const held = scope.keepingIf(
    () => heldCallee(node.expression, sourceFile, scope, []),
    givesNothing,
  );
  if (!givesNothing(held)) return undefined;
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
  callee: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (isParenthesizedExpression(callee))
    return heldCallee(callee.expression, sourceFile, scope, diagnostics);
  if (isIdentifier(callee)) {
    const held = scope.resolve(callee.text);
    if (held === undefined || functionValueSignature(held.type) === undefined) return undefined;
    return scope.lower.expression(callee, sourceFile, scope, diagnostics);
  }
  if (
    !isCallExpression(callee) &&
    !isConditionalExpression(callee) &&
    !isElementAccessExpression(callee) &&
    !isPropertyAccessExpression(callee)
  ) {
    return undefined;
  }
  const isHeld = (value: Expr | undefined): boolean =>
    functionValueSignature(value?.type) !== undefined;
  const value = scope.keepingIf(
    () =>
      isPropertyAccessExpression(callee)
        ? lowerPropertyAccess(callee, sourceFile, scope, [])
        : scope.lower.expression(callee, sourceFile, scope, []),
    isHeld,
  );
  return isHeld(value) ? value : undefined;
}

export function lowerHeldCallOf(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly expr: Expr | undefined } | undefined {
  const invoked = lowerInvokedFunction(node, sourceFile, scope, diagnostics);
  if (invoked !== undefined) return invoked;
  const value = heldCallee(node.expression, sourceFile, scope, diagnostics);
  if (value === undefined) return undefined;
  return { expr: lowerHeldCall(node, value, sourceFile, scope, diagnostics) };
}
