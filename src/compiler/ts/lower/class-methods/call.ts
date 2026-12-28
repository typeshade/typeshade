import {
  genericStatic,
  heldStatic,
  reachesGeneric,
  reachesHeld,
} from '../../function-constants/static-holders.js';
import { receiverOf, type ReceiverRead } from '../receiver.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  PropertyAccessExpression,
  SourceFile,
} from 'typescript/ast';
import { isIdentifier, isPropertyAccessExpression } from 'typescript/ast/is';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, classOfStruct, irNameOf, type LoweringScope } from '../../context.js';
import { methodNames, namespaceFunctionNames, unknownNameSentence } from '../../unknown-names.js';
import { lowerGenericCall, lowerUserCall } from '../expression-misc.js';
import { buildsCallerClass } from '../../class-names/static-this.js';
import { emittedMemberName, writtenMemberName } from '../../class-names/member-names.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { checkFunctionAccess, memberFunctionOf, visibleField } from '../class-access/checks.js';
import { lowerCopyCall, mutatingReceiver } from './mutating.js';
import { reachesInstanceMember, reachesStaticMember } from './member-access.js';
import {
  methodFnName,
  isCollidedFunction,
  classFunctionOf,
  MISSING_HALF,
  NO_SUPER,
  unparen,
} from './model.js';
import { pushDiag } from './push-diag.js';
import { emptyContractCall, methodOrFirst } from '../../tagged/dispatch.js';
import { accessorHalf, memberFunctionsOf } from './member-lookup.js';
import { noStaticFunction, replacedStaticText, staticOnValue } from './static-messages.js';
import { memberNameOf } from '../../structs/field-function.js';
import { methodAtRunTime } from './run-time-copies.js';
import { emittedCallee } from '../../emitted-callee.js';

const refusedMember = (name: string, member: string, scope: LoweringScope): boolean =>
  [name, ...scope.ancestorsOf(name)].some((c) =>
    scope.declarationRefused(methodFnName(c, emittedMemberName(member))),
  );

export const abstractBuilderText = (
  shown: string,
  member: string,
  through: string | undefined,
): string =>
  `"${shown}.${member}()" builds its value with "new this()", and "${shown}" is abstract, so ` +
  `there is no instance of it to build. Call it through a class that extends it` +
  (through === undefined ? '' : `, "${through}.${member}()"`);

function abstractBuilderSentence(
  owner: string,
  member: string,
  scope: LoweringScope,
): string | undefined {
  if (!scope.isAbstractStruct(owner)) return undefined;
  const classes = scope.classOrigins();
  for (const c of [owner, ...scope.ancestorsOf(owner)]) {
    const struct = classes.find((s) => s.decl.name === c);
    const written =
      struct === undefined
        ? undefined
        : memberFunctionsOf(struct).find(
            (m) =>
              isStaticMember(m) &&
              accessorHalf(m) === undefined &&
              writtenMemberName(memberNameOf(m)) === member,
          );
    if (written === undefined) continue;
    if (!buildsCallerClass(written)) return undefined;
    const through = classes.find(
      (s) => !s.abstract && s.binding === undefined && scope.extendsStruct(s.decl.name, owner),
    );
    return `${abstractBuilderText(
      classOfStruct(owner).written,
      member,
      through === undefined ? undefined : classOfStruct(through.decl.name).written,
    )}.`;
  }
  return undefined;
}

export function flattenedOwner(expr: Expression, scope: LoweringScope): string | undefined {
  const parts: string[] = [];
  let node: Expression = expr;
  for (;;) {
    if (isIdentifier(node)) {
      parts.unshift(node.text);
      break;
    }
    if (isPropertyAccessExpression(node)) {
      parts.unshift(node.name.text);
      node = node.expression;
      continue;
    }
    return undefined;
  }
  const [root, ...members] = parts as [string, ...string[]];
  if (scope.resolve(root) !== undefined) return undefined;
  const emitted = [scope.declaredName(root) ?? root, ...members].join('_');
  return emitted === root || scope.isNamespace(emitted) ? emitted : undefined;
}

function lowerSuperMethodCall(
  node: CallExpression,
  callee: PropertyAccessExpression,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const self = scope.resolve('this');
  if (!self && scope.staticClass() !== undefined) {
    return lowerStaticSuperCall(node, callee, member, sourceFile, scope, diagnostics);
  }
  if (!self || self.type.kind !== 'struct') {
    pushDiag(diagnostics, sourceFile, callee, NO_SUPER);
    return undefined;
  }
  const fn = scope.superMethods()?.get(member);
  const decl = fn === undefined ? undefined : emittedCallee(scope, fn);
  if (!decl) {
    pushDiag(
      diagnostics,
      sourceFile,
      callee,
      `Nothing above this class declares a method "${member}", so "super.${member}" names no body.`,
    );
    return undefined;
  }
  const cf = classFunctionOf(decl);
  if (
    cf !== undefined &&
    !checkFunctionAccess(cf, self.type.name, callee.name, sourceFile, scope, diagnostics)
  ) {
    return undefined;
  }
  const leading: Expr[] = [
    self.kind === 'param'
      ? { op: 'param', type: self.type, name: irNameOf(self) }
      : { op: 'varref', type: self.type, name: irNameOf(self) },
  ];
  if (cf?.takesFunctions !== undefined) {
    return lowerCopyCall(
      node,
      cf,
      callee.expression,
      leading[0],
      true,
      sourceFile,
      scope,
      diagnostics,
      true,
    );
  }
  return lowerUserCall(node, decl, sourceFile, scope, diagnostics, {
    leading,
    shown: `super.${member}`,
  });
}

function lowerStaticSuperCall(
  node: CallExpression,
  callee: PropertyAccessExpression,
  member: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const fn = scope.superMethods()?.get(member);
  const decl = fn === undefined || fn === MISSING_HALF ? undefined : emittedCallee(scope, fn);
  if (!decl) {
    pushDiag(
      diagnostics,
      sourceFile,
      callee,
      replacedStaticText(member, scope) ??
        `Nothing above this class declares a static function "${member}", so "super.${member}" ` +
          `names no body.`,
    );
    return undefined;
  }
  const cf = classFunctionOf(decl);
  if (
    cf !== undefined &&
    !checkFunctionAccess(cf, undefined, callee.name, sourceFile, scope, diagnostics)
  ) {
    return undefined;
  }
  if (cf?.takesFunctions !== undefined) {
    return lowerCopyCall(node, cf, undefined, undefined, false, sourceFile, scope, diagnostics);
  }
  return lowerUserCall(node, decl, sourceFile, scope, diagnostics, { shown: `super.${member}` });
}

export function lowerClassCall(
  node: CallExpression,
  callee: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  seen: { recv?: Expr } = {},
  receiver: ReceiverRead = receiverOf(callee, sourceFile, scope, diagnostics),
): Expr | undefined | 'not-a-class-call' {
  const obj = callee.expression;
  const member = callee.name.text;
  if (obj.kind === SyntaxKind.SuperKeyword) {
    return lowerSuperMethodCall(node, callee, member, sourceFile, scope, diagnostics);
  }
  const staticThis =
    unparen(obj).kind === SyntaxKind.ThisKeyword && scope.resolve('this') === undefined
      ? scope.staticClass()
      : undefined;
  const owner = staticThis ?? flattenedOwner(obj, scope);
  if (
    owner !== undefined &&
    (scope.structByName(owner) !== undefined || scope.isNamespace(owner))
  ) {
    const name = owner;
    const shown = `${name}.${member}`;
    const decl = emittedCallee(scope, methodFnName(name, emittedMemberName(member)));
    const held = heldStatic(name, member, sourceFile, scope);
    if (held !== undefined) {
      return reachesHeld(callee, held, sourceFile, scope, diagnostics)
        ? lowerUserCall(node, held, sourceFile, scope, diagnostics, { shown })
        : undefined;
    }
    const generic = genericStatic(name, member, sourceFile, scope);
    if (generic !== undefined) {
      return reachesGeneric(callee, generic, sourceFile, scope, diagnostics)
        ? lowerGenericCall(node, generic, shown, sourceFile, scope, diagnostics)
        : undefined;
    }
    const cf = decl === undefined ? undefined : classFunctionOf(decl);
    if (cf === undefined) {
      if (scope.isNamespace(name)) {
        if (decl !== undefined)
          return lowerUserCall(node, decl, sourceFile, scope, diagnostics, { shown });
        const qualified = methodFnName(name, emittedMemberName(member));
        if (scope.isGenericDeclaration(qualified)) {
          return lowerGenericCall(node, qualified, shown, sourceFile, scope, diagnostics);
        }
        if (scope.declarationRefused(qualified)) return undefined;
        pushDiag(
          diagnostics,
          sourceFile,
          callee.name,
          unknownNameSentence(`"${name}" has no function "${member}".`, member, [
            namespaceFunctionNames(name, sourceFile),
          ]),
        );
        return undefined;
      }
      if (scope.isWithheld(name, emittedMemberName(member))) return undefined;
      if (refusedMember(name, member, scope)) return undefined;
      const builder = abstractBuilderSentence(name, member, scope);
      if (builder !== undefined) {
        pushDiag(diagnostics, sourceFile, node, builder);
        return undefined;
      }
      pushDiag(
        diagnostics,
        sourceFile,
        callee.name,
        noStaticFunction(name, member, scope, sourceFile),
      );
      return undefined;
    }
    if (cf.member !== member || cf.accessor !== undefined) {
      if (isCollidedFunction(decl!)) return undefined;
      pushDiag(
        diagnostics,
        sourceFile,
        callee.name,
        noStaticFunction(name, member, scope, sourceFile),
      );
      return undefined;
    }
    if (!reachesStaticMember(cf, name, callee, sourceFile, scope, diagnostics)) return undefined;
    if (cf.kind !== 'static') {
      if (scope.isWithheld(name, emittedMemberName(member))) return undefined;
      pushDiag(
        diagnostics,
        sourceFile,
        callee,
        `"${shown}" is a method; call it on a ${name} value: v.${member}(...).`,
      );
      return undefined;
    }
    if (cf.takesFunctions !== undefined) {
      return lowerCopyCall(node, cf, undefined, undefined, false, sourceFile, scope, diagnostics);
    }
    return lowerUserCall(node, decl!, sourceFile, scope, diagnostics, { shown });
  }
  const receiverMark = scope.hoistMark();
  const recv = receiver(diagnostics);
  if (!recv) return undefined;
  if (recv.type.kind !== 'struct') {
    seen.recv = recv;
    return 'not-a-class-call';
  }
  const name = recv.type.name;
  const written = authorTypeText(recv.type);
  const shown = `${written}.${member}`;
  const found = methodOrFirst(name, member, sourceFile, scope);
  const withheld = scope.isWithheld(name, emittedMemberName(member));
  if (found === undefined) {
    const empty = emptyContractCall(name, member, scope);
    if (empty !== undefined) return empty;
    if (withheld) return undefined;
    if (scope.ancestorsOf(name).some((a) => scope.structByName(a) === undefined)) {
      return undefined;
    }
    const taken = emittedCallee(scope, methodFnName(name, emittedMemberName(member)));
    if (taken !== undefined && isCollidedFunction(taken)) return undefined;
    if (refusedMember(name, member, scope)) return undefined;
    const accessor =
      memberFunctionOf(name, member, 'get', scope) ?? memberFunctionOf(name, member, 'set', scope);
    const field = visibleField(name, member, callee.name, scope) !== undefined;
    const cls = classOfStruct(name);
    const onClass =
      cls.base === name ? undefined : memberFunctionOf(cls.base, member, 'method', scope);
    if (onClass?.cf.kind === 'static') {
      pushDiag(diagnostics, sourceFile, callee, staticOnValue(name, member));
      return undefined;
    }
    const declaredMethods = [name, ...scope.ancestorsOf(name)].flatMap((c) =>
      methodNames(classOfStruct(c).base, sourceFile),
    );
    if (
      !field &&
      accessor === undefined &&
      scope.isAbstractStruct(name) &&
      declaredMethods.includes(member)
    ) {
      pushDiag(
        diagnostics,
        sourceFile,
        callee.name,
        `"${written}" is abstract, so there is no instance of it on which "${member}" could run. ` +
          `Construct a concrete class that extends it and call "${member}" on that value.`,
      );
      return undefined;
    }
    pushDiag(
      diagnostics,
      sourceFile,
      accessor !== undefined || field ? callee : callee.name,
      accessor !== undefined
        ? `"${shown}" is an accessor, not a method; read or assign it without the call: ` +
            `v.${member}.`
        : field
          ? `"${member}" is a field of ${written}, not a method.`
          : unknownNameSentence(`"${written}" has no method "${member}".`, member, [
              declaredMethods,
            ]),
    );
    return undefined;
  }
  const { cf } = found;
  const decl = methodAtRunTime(found, obj, name, node, callee.name, sourceFile, scope, diagnostics);
  if (decl === undefined) return undefined;
  if (!reachesInstanceMember(cf, name, callee, sourceFile, scope, diagnostics)) return undefined;
  if (cf.kind === 'static') {
    if (withheld) return undefined;
    pushDiag(diagnostics, sourceFile, callee, staticOnValue(name, member));
    return undefined;
  }
  if (cf.takesFunctions !== undefined) {
    const again = scope.takeHoisted(receiverMark).length > 0;
    const once = again ? undefined : recv;
    return lowerCopyCall(node, cf, obj, once, false, sourceFile, scope, diagnostics);
  }
  if (cf.mutates) {
    if (!scope.calleeReady(decl, node, sourceFile, diagnostics)) return undefined;
    if (typeKey(cf.stub.ret) === 'void') {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"${shown}" changes its object and returns nothing; call it on its own line.`,
      );
      return undefined;
    }
    scope.takeHoisted(receiverMark);
    const target = mutatingReceiver(node, obj, shown, sourceFile, scope, diagnostics);
    if (!target) return undefined;
    return lowerUserCall(node, decl, sourceFile, scope, diagnostics, { shown, leading: [target] });
  }
  return lowerUserCall(node, decl, sourceFile, scope, diagnostics, { shown, leading: [recv] });
}
