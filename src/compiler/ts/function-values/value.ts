// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { noteMember } from './identity/members.js';
import { originOf } from './identity/origin.js';
import type { CallExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { asOneUnit, runningFirst } from '../sequence/moved.js';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, u32T, type ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { emittedCallee } from '../emitted-callee.js';
import { takesTheIds, valuesAhead } from './values-ahead.js';
import { resultCopyOf } from '../use-inference.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { recordLoweredExpression } from '../symbols.js';
import { hoistedArguments, dropsRest, refuseShortRestCall } from '../lower/omitted-arguments.js';
import { functionValueSignature, functionValueT } from './registry.js';
import { zeroOfInner } from '../optional/values.js';
import { refusesChoice } from './common-type.js';
import { withOneResult } from './one-result.js';
import { heldCaptureValues, type HeldCaptures } from './captured.js';
import { readsAnExpressionName } from '../lower/closures.js';
import { callsStaticSuper } from '../lower/class-methods/static-super-call.js';
import { readsStaticMember } from '../lower/static-field-access.js';
import { lowerInvokedFunction } from './invoked.js';
import { lowerPropertyAccess } from '../lower/expression-prop.js';
import { readsItsOwnReceiver, type ReceiverRead } from '../lower/receiver.js';
import { cellRead } from './cells/registry.js';
import { refuseCopiedPlaces } from './copied-places.js';
import { runBeforeChoice } from './before-choice.js';
import { afterCallee, calledThroughHelper, takenOnce, type HeldBody } from './held-once.js';
import { noteHeldCall, notedIfRefused } from './held-call-members.js';
import { callsRefusedHolder } from '../function-constants/held-writes.js';
import {
  functionValueCaptures,
  functionValueMembers,
  functionValueTag,
  slotLayoutOf,
  wantFunctionValue,
  noteOwnTypes,
  ownTypesOf,
  type OwnTypes,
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
  noteMember(sourceFile, structName, decl.name, originOf(decl));
  noteOwnTypes(sourceFile, decl.name, {
    params: decl.params.slice(captured.length).map((p) => p.type),
    ret: decl.ret,
  });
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
  signature: OwnTypes,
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

export interface Arm {
  readonly call: Expr;
  readonly setup: readonly Stmt[];
}

export function heldMemberCalls(
  node: Expression,
  held: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  lowered?: readonly Expr[],
  nodes: readonly Expression[] = lowered?.map(() => node) ?? [],
): Arm[] | undefined {
  const signature = functionValueSignature(held.type)!;
  const structName = (held.type as { name: string }).name;
  const layout = slotLayoutOf(sourceFile, structName);
  const names = functionValueMembers(sourceFile, structName);
  const decls = names.map(
    (name) =>
      emittedCallee(scope, name) ??
      forwardDeclaration(
        name,
        functionValueCaptures(sourceFile, structName, name),
        ownTypesOf(sourceFile, name) ?? signature,
      ),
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
      if (
        refuseCopiedPlaces(decl, captured, lowered, node, decl.name, sourceFile, scope, diagnostics)
      ) {
        return undefined;
      }
    }
  }
  const takes = decls.map((d, i) => d.params.length - (layout.of.get(names[i]!) ?? []).length);
  const least = Math.min(...takes);
  const ahead = (from: number, into: TsCompilerDiagnostic[]): readonly Expr[] | undefined | null =>
    hoistedArguments(
      written!.arguments,
      from,
      (i) => signature.params[i] ?? signature.rest,
      written!.expression.getText(sourceFile),
      sourceFile,
      scope,
      into,
    );
  const isDropped =
    written !== undefined &&
    dropsRest(signature, written.arguments.length) &&
    written.arguments.length > least;
  const readsACell = names.some((name) =>
    functionValueCaptures(sourceFile, structName, name).some((c) => c.cell !== undefined),
  );
  const isShared =
    written !== undefined &&
    names.length > 1 &&
    readsACell &&
    scope.canHoist() &&
    names.every((name) => takesTheIds(signature, ownTypesOf(sourceFile, name)));
  const hoisted = isDropped
    ? ahead(least, diagnostics)
    : isShared
      ? valuesAhead(signature, scope, (into) => ahead(0, into))
      : null;
  if (hoisted === undefined) return undefined;
  const calls: Arm[] = [];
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
    const mark = scope.hoistMark();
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
          ? { lowered: lowered.slice(0, takes[i]), written: nodes }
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
    const setup = decls.length > 1 ? scope.takeHoisted(mark) : [];
    const dropsOne = lowered !== undefined && takes[i]! < lowered.length;
    const ahead = dropsOne ? lowered.filter((arg) => scope.runsCode(arg)) : [];
    calls.push({ call: runningFirst(call, hoisted ?? ahead), setup });
  }
  return calls;
}

export const lowerHeldCall: typeof heldCall = (node, ...rest) =>
  notedIfRefused(node, heldCall(node, ...rest));

function heldCall(
  node: Expression,
  callee: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  args?: readonly Expr[],
  nodes?: readonly Expression[],
): Expr | undefined {
  const direct = args === undefined && isCallExpression(node) ? node : undefined;
  noteHeldCall(node, (callee.type as { name: string }).name);
  const body: HeldBody = (held, passed, into) => {
    const value = lowerHeldCall(node, held, sourceFile, scope, into, passed, direct?.arguments);
    return value && [{ s: 'return', expr: value }];
  };
  const helped =
    direct && calledThroughHelper(direct, callee, body, sourceFile, scope, diagnostics);
  if (helped !== undefined) return helped.call;
  const taken = takenOnce(node, callee, sourceFile, scope);
  const before = direct && runBeforeChoice(direct, taken, body, sourceFile, scope, diagnostics);
  if (before !== undefined && 'call' in before) return before.call;
  const { held, given } = before ?? { held: taken, given: args };
  const written = before === undefined ? nodes : direct?.arguments;
  const signature = functionValueSignature(held.type)!;
  const arms = heldMemberCalls(node, held, sourceFile, scope, diagnostics, given, written);
  if (arms === undefined) return undefined;
  const calls = withOneResult(arms, signature.ret, node, sourceFile, scope, diagnostics);
  if (calls === undefined) return undefined;
  if (calls.length === 0) return { op: 'lit', type: signature.ret, value: 0 };
  if (calls.length === 1) return afterCallee(calls[0]!.call, held, scope);
  const type = calls.every((c) => typeKey(c.call.type) === typeKey(calls[0]!.call.type))
    ? calls[0]!.call.type
    : signature.ret;
  return scope.matchWithSetup(
    node,
    { op: 'member', type: u32T, base: held, field: 'tag' },
    type,
    calls.map(({ call, setup }) => ({ value: call, setup })),
  );
}

export function lowerHeldCallStatement(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): { readonly stmt: Stmt | undefined } | undefined {
  const found = scope.tentatively(() => heldCallee(node.expression, sourceFile, scope, []));
  const { value } = found;
  if (value === undefined) {
    found.drop();
    return undefined;
  }
  const body: HeldBody = (held, args, into) => {
    const calls = heldMemberCalls(node, held, sourceFile, scope, into, args, node.arguments);
    return calls?.every(({ call }) => call.op === 'call') ? [heldSwitch(held, calls)] : undefined;
  };
  const statement = (call: Expr | undefined): { readonly stmt: Stmt | undefined } => ({
    stmt: call && { s: 'call', expr: call },
  });
  const helped = calledThroughHelper(node, value, body, sourceFile, scope, diagnostics);
  if (helped !== undefined) return statement(helped.call);
  const taken = takenOnce(node, value, sourceFile, scope);
  const before = runBeforeChoice(node, taken, body, sourceFile, scope, diagnostics);
  if (before !== undefined && 'call' in before) return statement(before.call);
  const { held, given } = before ?? { held: taken };
  const calls = heldMemberCalls(
    node,
    held,
    sourceFile,
    scope,
    diagnostics,
    given,
    given && node.arguments,
  );
  if (calls === undefined) return { stmt: undefined };
  if (calls.length === 0 || calls.some(({ call }) => call.op !== 'call')) {
    found.drop();
    return undefined;
  }
  if (calls.length > 1) return { stmt: heldSwitch(held, calls) };
  const call = afterCallee(calls[0]!.call, held, scope);
  recordLoweredExpression(sourceFile, node, call);
  return { stmt: { s: 'call', expr: call } };
}

export function heldSwitch(held: Expr, calls: readonly Arm[]): Stmt {
  if (calls.length === 1) return { s: 'call', expr: calls[0]!.call };
  const bodies = calls.map(({ call, setup }) => asOneUnit(setup, [{ s: 'call', expr: call }]));
  return {
    s: 'switch',
    scrut: { op: 'member', type: u32T, base: held, field: 'tag' },
    cases: bodies.slice(0, -1).map((body, tag) => ({ values: [tag], body })),
    defaultBody: bodies[bodies.length - 1]!,
  };
}

function heldCallee(
  callee: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  receiver?: ReceiverRead,
): Expr | undefined {
  if (isParenthesizedExpression(callee))
    return heldCallee(callee.expression, sourceFile, scope, diagnostics);
  if (isIdentifier(callee)) {
    if (readsAnExpressionName(callee)) return undefined;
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
  if (isPropertyAccessExpression(callee) && callsStaticSuper(callee, sourceFile, scope)) {
    return undefined;
  }
  const isHeld = (value: Expr | undefined): boolean =>
    functionValueSignature(value?.type) !== undefined;
  const said: TsCompilerDiagnostic[] = [];
  const read = (): Expr | undefined =>
    isPropertyAccessExpression(callee)
      ? lowerPropertyAccess(callee, sourceFile, scope, [], receiver)
      : scope.lower.expression(callee, sourceFile, scope, said);
  const receiverIsShared = receiver !== undefined && !readsItsOwnReceiver(callee);
  const value = receiverIsShared ? read() : scope.keepingIf(read, isHeld);
  if (isHeld(value)) return value;
  if (isConditionalExpression(callee)) diagnostics.push(...said);
  return undefined;
}

export function lowerHeldCallOf(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  receiver: ReceiverRead | undefined,
): { readonly expr: Expr | undefined } | undefined {
  if (callsRefusedHolder(node.expression, scope)) return { expr: undefined };
  const invoked = lowerInvokedFunction(node, sourceFile, scope, diagnostics);
  if (invoked !== undefined) return invoked;
  const before = diagnostics.length;
  const value = heldCallee(node.expression, sourceFile, scope, diagnostics, receiver);
  if (value === undefined) {
    const isRefused =
      diagnostics.length > before || refusesChoice(node.expression, sourceFile, scope, diagnostics);
    return isRefused ? { expr: undefined } : undefined;
  }
  if (!readsStaticMember(node.expression, scope)) receiver?.(diagnostics);
  return { expr: lowerHeldCall(node, value, sourceFile, scope, diagnostics) };
}
