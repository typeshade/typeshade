import { markInferredRead } from '../use-inference.js';
import { peekingReads } from '../abstract-const.js';
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isInterfaceDeclaration,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { irNameOf, type LoweringScope } from '../context.js';
import { TS_CODES } from '../codes.js';
import { withSpan } from '../span.js';
import { accessorFnName } from '../class-names/member-names.js';
import { staticName, writtenOwner } from '../class-names/static-fields.js';
import {
  classFunctionOf,
  declaringClassOf,
  isCollidedFunction,
  type ClassFunction,
} from './class-methods/model.js';
import { mutatingReceiver } from './class-methods/mutating.js';
import {
  inheritedPrivateStaticField,
  inheritedStaticWrite,
  constantWrite,
  ownStaticBinding,
  staticFieldRead,
  namespaceOwnerOf,
  staticOwnerOf,
  unparen,
} from './static-field-access.js';
import {
  checkFunctionAccess,
  checkPrivateAccess,
  checkStaticFieldAccess,
  classLabel,
  memberFunctionOf,
  pushDiag,
  visibleField,
} from './class-access/checks.js';
import { getterOf } from '../tagged/dispatch.js';
import { memberPicked } from '../tagged/lost-classes.js';
import { contractGetterRead } from '../tagged/contract-member.js';
import { optionalMemberTest } from '../tagged/optional-member.js';
import { contractSetterTarget } from '../tagged/contract-setter.js';
import { checkPrivateStatic, checkInheritedPrivateStatic } from './class-access/private-static.js';
import { callOf } from './class-access/accessor-call.js';
import type { AccessorTarget } from './class-access/accessor-target.js';
import { superAccessorTarget } from './class-access/super-access.js';
import { emittedCallee } from '../emitted-callee.js';

export function lowerAccessorRead(
  node: PropertyAccessExpression,
  struct: string,
  base: Expr | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'none' {
  const written = node.name.text;
  const isStatic = base === undefined;
  if (base !== undefined) {
    const viaContract = contractGetterRead(node, struct, base, sourceFile, scope, diagnostics);
    if (viaContract !== 'none') return viaContract;
    const test = optionalMemberTest(node, struct, base, scope);
    if (test !== 'none') return test;
  }
  const getter = getterOf(struct, written, node, sourceFile, scope, diagnostics);
  const setter = memberFunctionOf(struct, written, 'set', scope);
  const pick = (f: { cf: ClassFunction } | undefined): boolean =>
    f !== undefined && (f.cf.kind === 'static') === isStatic;
  const found = pick(getter) ? getter : pick(setter) ? setter : undefined;
  if (found === undefined) {
    const taken = emittedCallee(scope, accessorFnName(struct, 'get', written));
    return taken !== undefined && isCollidedFunction(taken) ? undefined : 'none';
  }
  const shown = `${writtenOwner(struct, sourceFile)}.${written}`;
  if (
    !checkPrivateAccess(
      written,
      declaringClassOf(found.cf),
      struct,
      node.name,
      sourceFile,
      diagnostics,
    ) ||
    !checkInheritedPrivateStatic(found.cf, struct, node, sourceFile, diagnostics)
  ) {
    return undefined;
  }
  if (found !== getter) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" has a setter and no getter, so there is nothing to read. Declare ` +
        `"get ${written}()" beside the setter.`,
    );
    return undefined;
  }
  if (
    !checkFunctionAccess(
      getter.cf,
      isStatic ? undefined : struct,
      node.name,
      sourceFile,
      scope,
      diagnostics,
    )
  ) {
    return undefined;
  }
  if (!scope.calleeReady(getter.decl, node, sourceFile, diagnostics)) return undefined;
  if (isStatic) return callOf(getter.decl, [], sourceFile, node);
  if (getter.cf.mutates) {
    const place = mutatingReceiver(node, node.expression, shown, sourceFile, scope, diagnostics);
    return place === undefined ? undefined : callOf(getter.decl, [place], sourceFile, node);
  }
  return callOf(getter.decl, [base], sourceFile, node);
}

function readsOnly(e: Expr): boolean {
  switch (e.op) {
    case 'varref':
    case 'param':
    case 'constref':
    case 'overrideref':
    case 'lit':
      return true;
    case 'member':
      return readsOnly(e.base);
    case 'index':
      return readsOnly(e.base) && readsOnly(e.idx);
    default:
      return false;
  }
}

export function lowerAccessorTarget(
  left: Expression,
  reads: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): AccessorTarget | undefined | 'not-an-accessor' {
  const node = unparen(left);
  if (!isPropertyAccessExpression(node)) return 'not-an-accessor';
  if (node.expression.kind === SyntaxKind.SuperKeyword) {
    return superAccessorTarget(node, reads, sourceFile, scope, diagnostics);
  }
  const written = node.name.text;
  const obj = node.expression;
  const owner = staticOwnerOf(obj, scope);
  let struct: string;
  if (owner !== undefined) {
    if (staticFieldRead(owner, node, scope, sourceFile) !== undefined) return 'not-an-accessor';
    struct = owner;
  } else {
    const peek = peekingReads(() => scope.lower.expression(obj, sourceFile, scope, []));
    if (peek === undefined || peek.type.kind !== 'struct') return 'not-an-accessor';
    if (visibleField(peek.type.name, written, node.name, scope) !== undefined) {
      return 'not-an-accessor';
    }
    struct = peek.type.name;
  }
  const isStatic = owner !== undefined;
  if (!isStatic) {
    const viaContract = contractSetterTarget(node, struct, reads, sourceFile, scope, diagnostics);
    if (viaContract !== 'not-an-accessor') return viaContract;
  }
  const getter = memberFunctionOf(struct, written, 'get', scope);
  const setter = memberFunctionOf(struct, written, 'set', scope);
  if (!isStatic) memberPicked(struct, written, 'set', sourceFile, scope);
  const usable = (
    f: { cf: ClassFunction } | undefined,
  ): f is { decl: FuncDecl; cf: ClassFunction } =>
    f !== undefined && (f.cf.kind === 'static') === isStatic;
  const get = usable(getter) ? getter : undefined;
  const set = usable(setter) ? setter : undefined;
  const either = set ?? get;
  if (either === undefined) return 'not-an-accessor';
  const shown = `${writtenOwner(struct, sourceFile)}.${written}`;
  if (
    !checkPrivateAccess(
      written,
      declaringClassOf(either.cf),
      struct,
      node.name,
      sourceFile,
      diagnostics,
    ) ||
    !checkInheritedPrivateStatic(either.cf, struct, node, sourceFile, diagnostics)
  ) {
    return undefined;
  }
  if (set === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" has a getter and no setter, so it cannot be assigned. Declare ` +
        `"set ${written}(value)" beside the getter.`,
    );
    return undefined;
  }
  if (reads && get === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${shown}" has a setter and no getter, so there is nothing for this assignment to ` +
        `read. Declare "get ${written}()" beside the setter, or assign it with "=".`,
    );
    return undefined;
  }
  const recvStruct = isStatic ? undefined : struct;
  if (!checkFunctionAccess(set.cf, recvStruct, node.name, sourceFile, scope, diagnostics)) {
    return undefined;
  }
  if (
    reads &&
    get !== undefined &&
    !checkFunctionAccess(get.cf, recvStruct, node.name, sourceFile, scope, diagnostics)
  ) {
    return undefined;
  }
  if (!scope.calleeReady(set.decl, node, sourceFile, diagnostics)) return undefined;
  const type = set.decl.params[set.decl.params.length - 1]!.type;
  const receiverFor = (f: { cf: ClassFunction }): Expr[] | undefined => {
    if (isStatic) return [];
    if (f.cf.mutates) {
      const place = mutatingReceiver(node, obj, shown, sourceFile, scope, diagnostics);
      return place === undefined ? undefined : [place];
    }
    const recv = scope.lower.expression(obj, sourceFile, scope, diagnostics);
    return recv === undefined ? undefined : [recv];
  };
  const setArgs = receiverFor(set);
  if (setArgs === undefined) return undefined;
  let read: Expr | undefined;
  if (reads && get !== undefined) {
    const getArgs = receiverFor(get);
    if (getArgs === undefined) return undefined;
    if (!isStatic && !readsOnly(setArgs[0]!)) {
      pushDiag(
        diagnostics,
        sourceFile,
        obj,
        `"${node.getText(sourceFile)}" reads through the getter and writes through the setter, ` +
          `so "${obj.getText(sourceFile)}" would run twice. Bind it to a let first.`,
      );
      return undefined;
    }
    if (!scope.calleeReady(get.decl, node, sourceFile, diagnostics)) return undefined;
    read = callOf(get.decl, getArgs, sourceFile, node);
  }
  return {
    type,
    read,
    write: (v: Expr): Stmt => ({
      s: 'call',
      expr: callOf(set.decl, [...setArgs, v], sourceFile, node),
    }),
  };
}

export function finishAccessorWrite(
  stmt: Stmt | undefined,
  target: AccessorTarget | 'not-an-accessor',
): Stmt | undefined {
  if (stmt === undefined || target === 'not-an-accessor') return stmt;
  if (stmt.s === 'assign') return target.write(stmt.expr);
  if (stmt.s === 'assignOp') {
    return target.write({
      op: 'binop',
      type: target.type,
      bop: stmt.bop,
      a: target.read!,
      b: stmt.expr,
    });
  }
  return stmt;
}

export function refuseReadonlyWrite(
  target: Expr,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (target.op !== 'member' || target.base.type.kind !== 'struct') return false;
  const cls = scope.readonlyField(target.base.type.name, target.field);
  if (cls === undefined) return false;
  const owner = scope.owner();
  const cf = owner === undefined ? undefined : classFunctionOf(owner);
  if (cf?.kind === 'ctor' && cf.node !== undefined && cf.node.parent === cls) return false;
  const reason = isClassLikeDeclaration(cls)
    ? `so only the constructor of "${classLabel(cls, target.base.type.name)}" may assign it`
    : `and ${isInterfaceDeclaration(cls) ? 'an interface' : 'an object type'} has no constructor that may assign it`;
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `Cannot assign to "${node.getText(sourceFile)}" — "${target.field}" is readonly, ${reason}.`,
    TS_CODES.CONST_ASSIGN,
  );
  return true;
}

export function lowerStaticFieldTarget(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  into = false,
): Expr | 'refused' | undefined {
  const staticOwner = staticOwnerOf(node.expression, scope) ?? namespaceOwnerOf(node, scope);
  if (staticOwner === undefined) return undefined;
  const written = node.name.text;
  const read = into ? staticFieldRead(staticOwner, node, scope, sourceFile) : undefined;
  const owner = read?.declaredOn ?? staticOwner;
  const b = read?.binding ?? ownStaticBinding(owner, node, scope, sourceFile);
  if (b === undefined) {
    if (scope.declarationRefused(staticName(owner, written, sourceFile))) return 'refused';
    const inherited = inheritedStaticWrite(owner, node, scope, sourceFile);
    if (inherited !== undefined) {
      pushDiag(diagnostics, sourceFile, node, inherited, TS_CODES.CONST_ASSIGN);
      return 'refused';
    }
    const inheritedPrivate = inheritedPrivateStaticField(owner, written, scope, sourceFile);
    if (inheritedPrivate === undefined) return undefined;
    pushDiag(diagnostics, sourceFile, node, inheritedPrivate);
    return 'refused';
  }
  if (!checkPrivateStatic(owner, written, node.name, sourceFile, diagnostics, scope)) {
    return 'refused';
  }
  if (!checkStaticFieldAccess(owner, written, node.name, sourceFile, scope, diagnostics)) {
    return 'refused';
  }
  if (b.kind !== 'modvar') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      constantWrite(node, owner, sourceFile),
      TS_CODES.CONST_ASSIGN,
    );
    return 'refused';
  }
  return markInferredRead(
    withSpan({ op: 'varref', type: b.type, name: irNameOf(b) } as Expr, sourceFile, node),
    node,
    b.inferred,
  );
}
