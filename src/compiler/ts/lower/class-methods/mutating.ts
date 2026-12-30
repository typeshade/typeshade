import { peek } from '../peek.js';
import type { CallExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isNewExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { readOnlyPhrase, writableRemedy, type LoweringScope, writeRules } from '../../context.js';
import { lowerUserCall } from '../expression-misc.js';
import { withoutValueArguments } from '../../function-values/arguments.js';
import { captureArguments } from '../local-functions/captures.js';
import { heldRefusal } from '../pending-shares.js';
import {
  checkFunctionAccess,
  checkPrivateAccess,
  memberFunctionOf,
} from '../class-access/checks.js';
import { pushDiag } from './push-diag.js';
import { placeReplacedInChain } from '../../object-share/replaced-by-index.js';
import { TS_CODES } from '../../codes.js';
import { checkPlaceWritable } from '../statement/writable.js';
import {
  copiesByArguments,
  copiesByWidth,
  heldArgumentTypes,
  lowerDeferredArguments,
  lowerWidthArguments,
} from './width-arguments.js';
import type { ClassFunction } from './model.js';
import { unparen, declaringClassOf } from './model.js';
import { methodAtRunTime } from './run-time-copies.js';
import { writtenMethod } from './typed-copies.js';

export function lowerCopyCall(
  node: Expression,
  cf: ClassFunction,
  on: Expression | undefined,
  recv: Expr | undefined,
  asStatement: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  throughSuper = false,
  lowered?: readonly Expr[],
): Expr | undefined {
  const shown = writtenMethod(cf);
  const call = isCallExpression(node) || isNewExpression(node) ? node : undefined;
  if (copiesByWidth(cf) && call === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" reads the width of a number parameter from the arguments of a call, and ` +
        `a function value has no call: write the type of each parameter, or hand over an ` +
        `arrow function that calls it.`,
    );
    return undefined;
  }
  const byWidth =
    call !== undefined && copiesByArguments(cf)
      ? lowerWidthArguments(cf, call, sourceFile, scope, diagnostics)
      : undefined;
  if (call !== undefined && copiesByArguments(cf) && byWidth === undefined) return undefined;
  const made = scope.instantiateMember(
    cf,
    node,
    on,
    byWidth?.argTypes ?? heldArgumentTypes(cf, lowered ?? []),
    sourceFile,
    diagnostics,
  );
  if (made === undefined) return undefined;
  const { decl, writes } = made;
  const leading = captureArguments(decl, shown, node, sourceFile, scope, diagnostics);
  if (leading === undefined) return undefined;
  if (throughSuper && recv !== undefined) {
    leading.push(recv);
  } else if (on !== undefined && cf.kind === 'method') {
    if (writes) {
      if (!asStatement) {
        if (!scope.calleeReady(decl, node, sourceFile, diagnostics)) return undefined;
        if (typeKey(decl.ret) === 'void') {
          pushDiag(
            diagnostics,
            sourceFile,
            node,
            `"${shown}" changes its object and returns nothing; call it on its own line.`,
          );
          return undefined;
        }
      }
      const target = mutatingReceiver(node, on, shown, sourceFile, scope, diagnostics);
      if (!target) return undefined;
      leading.push(target);
    } else {
      const value = recv ?? scope.lower.expression(on, sourceFile, scope, diagnostics);
      if (!value) return undefined;
      leading.push(value);
    }
  }
  const fnAt = withoutValueArguments(cf.takesFunctions, node, sourceFile, scope);
  if (lowered !== undefined) {
    return lowerUserCall(node, decl, sourceFile, scope, diagnostics, {
      shown,
      leading,
      lowered,
      written: lowered.map(() => node),
    });
  }
  const written = (call?.arguments ?? []).filter((_, i) => !fnAt.has(i));
  const passed =
    byWidth &&
    lowerDeferredArguments(
      byWidth,
      decl.params.slice(leading.length).map((p) => p.type),
      sourceFile,
      scope,
      diagnostics,
    );
  if (byWidth !== undefined && passed === undefined) return undefined;
  return lowerUserCall(node, decl, sourceFile, scope, diagnostics, {
    shown,
    leading,
    written,
    ...(passed !== undefined ? { lowered: passed } : {}),
  });
}

export function mutatingReceiver(
  node: Node,
  obj: Expression,
  shown: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const bare = unparen(obj);
  const alias = scope.chainAlias(bare);
  if (alias !== undefined) {
    const place = alias();
    return checkPlaceWritable(place, node, sourceFile, scope, diagnostics) ? place : undefined;
  }
  if (isIdentifier(bare)) {
    const found = scope.resolve(bare.text);
    const b = found === undefined ? undefined : writeRules(found);
    if (b !== undefined && b.kind === 'param') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${shown}" changes its object, and "${bare.text}" is a parameter, which a function ` +
          `cannot write; copy it into a let first.`,
      );
      return undefined;
    }
    if (b !== undefined && !b.mutable && b.toVar !== undefined) b.toVar();
    if (
      b !== undefined &&
      !b.mutable &&
      b.kind === 'local' &&
      b.type.kind === 'struct' &&
      heldRefusal(diagnostics, bare.text, b.type)
    )
      return undefined;
    if (b !== undefined && !b.mutable) {
      const copy = b.kind === 'local' && b.type.kind === 'struct';
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        copy
          ? `"${shown}" changes its object, and "${bare.text}" is a const whose value may be ` +
              `one something else holds, which TypeScript would change with it and a copy here ` +
              `would not. Declare it with let to change a copy, or call it on the value itself.`
          : b.kind === 'binding'
            ? `"${shown}" changes its object, and "${bare.text}" is ` +
              `${readOnlyPhrase(b.kind)}.${writableRemedy(b, sourceFile)}`
            : `"${shown}" changes its object, and "${bare.text}" is ${readOnlyPhrase(b.kind)}; ` +
              `declare it with let.`,
      );
      return undefined;
    }
  }
  if (isCallExpression(bare) && isPropertyAccessExpression(bare.expression)) {
    const receiver = bare.expression.expression;
    const inner = peek(receiver, sourceFile, scope);
    const link =
      inner?.type.kind === 'struct'
        ? memberFunctionOf(inner.type.name, bare.expression.name.text, 'method', scope)
        : undefined;
    const replaced = link?.cf.returnsThis && placeReplacedInChain(bare, sourceFile);
    if (replaced) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${shown}" changes the object that "${bare.getText(sourceFile)}" gives back, and that ` +
          `call may put another object in "${replaced.getText(sourceFile)}". That is not supported yet ` +
          `(change 0142, stage 2). Put the other object there in a statement of its own, before ` +
          `or after this one.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (link?.cf.returnsThis === true) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${shown}" changes its object, and inside this expression it would change the copy ` +
          `"${bare.getText(sourceFile)}" hands back. Make the chain a statement of its own, ` +
          `or call each method on the object itself.`,
      );
      return undefined;
    }
  }
  if (isCallExpression(bare) || isNewExpression(bare)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" changes its object, and this one is a value that is dropped; keep it in a ` +
        `let and call the method on that.`,
    );
    return undefined;
  }
  return scope.lower.lvalue(obj, sourceFile, scope, diagnostics, true);
}

export function lowerMutatingCall(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined | 'not-a-mutating-call' {
  const callee = node.expression;
  if (!isPropertyAccessExpression(callee)) return 'not-a-mutating-call';
  const obj = callee.expression;
  const member = callee.name.text;
  const seen = peek(obj, sourceFile, scope);
  if (!seen || seen.type.kind !== 'struct') return 'not-a-mutating-call';
  const name = seen.type.name;
  const found = memberFunctionOf(name, member, 'method', scope);
  if (
    found === undefined ||
    found.cf.kind === 'static' ||
    (!found.cf.mutates && found.cf.takesFunctions === undefined)
  ) {
    return 'not-a-mutating-call';
  }
  const { cf } = found;
  const decl = methodAtRunTime(found, obj, name, node, callee.name, sourceFile, scope, diagnostics);
  if (decl === undefined) return undefined;
  if (!checkPrivateAccess(member, declaringClassOf(cf), name, callee.name, sourceFile, diagnostics))
    return undefined;
  if (!checkFunctionAccess(cf, name, callee.name, sourceFile, scope, diagnostics)) return undefined;
  if (cf.takesFunctions !== undefined) {
    const copied = lowerCopyCall(node, cf, obj, undefined, true, sourceFile, scope, diagnostics);
    return copied === undefined ? undefined : { s: 'call', expr: copied };
  }
  const shown = cf.shown;
  const target = mutatingReceiver(node, obj, shown, sourceFile, scope, diagnostics);
  if (!target) return undefined;
  const call = lowerUserCall(node, decl, sourceFile, scope, diagnostics, {
    shown,
    leading: [target],
  });
  if (!call) return undefined;
  return { s: 'call', expr: call };
}
