import { abstractTreeOf, markCarriedRead } from '../abstract-const.js';
import { markOverriddenStatic } from '../abstract-const/overridden-static.js';
import { readConstant } from './module-read.js';
import { markInferredRead } from '../use-inference.js';
import { inferredFieldUp, untypedFieldRead } from '../structs/untyped-field-read.js';
import { SyntaxKind } from 'typescript/ast';
import type { Node, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { f32T, type ShaderType } from '../../../core/ir/types.js';
import { irNameOf, writtenText, type LoweringScope } from '../context.js';
import { swizzle } from '../../../core/ir/lanes.js';
import { kernelStaticReadNames } from '../kernel-loops.js';
import {
  MATH_MEMBER_NAMES,
  resolveMathConst,
  resolveMathExpand,
  resolveMathFn,
} from '../math-alias.js';
import { isMathIdentifier } from '../math-binding.js';
import { emittedMemberName, isPrivateName } from '../class-names/member-names.js';
import { classFunctionOf } from './class-methods/model.js';
import { methodFnName } from '../joined-names.js';
import { lowerAccessorRead } from './class-access.js';
import { checkFieldAccess, checkStaticFieldAccess, visibleField } from './class-access/checks.js';
import { checkPrivateStatic } from './class-access/private-static.js';
import { lowerSuperAccessorRead } from './class-access/super-access.js';
import {
  inheritedPrivateStaticField,
  replacesStaticField,
  staticFieldRead,
  namespaceOwnerOf,
  staticOwnerOf,
} from './static-field-access.js';
import { refuseUnionUse } from '../union/read.js';
import { parseSwizzle } from '../swizzle.js';
import { declaredTypeNamesOf, isLibraryTypeName } from '../type-map.js';
import { recordKeyText, recordOf, type RecordKeys } from '../key-types.js';
import { lowerOptionalChain, lowerOptionalMember, refuseOptionalUse } from './optional-values.js';
import { refuseBareAtomic } from './atomics.js';
import { builtinResultType } from '../../../core/builtins/resolve.js';
import { isArrayMethod, otherArrayMethod } from './array-methods.js';
import { readsItsOwnReceiver, receiverOf, type ReceiverRead } from './receiver.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { namespaceStaticSentence } from './new-target/statics.js';
import { unreadStatic } from './class-access/unread-static.js';
import { pushDiag } from './push-diag.js';
import { TS_CODES } from '../codes.js';
import { enumMemberNames, staticMemberNames, unknownNameSentence } from '../unknown-names.js';
import { staticName, writtenOwner } from '../class-names/static-fields.js';
import { memberTypeRefused, staticFieldRefused } from '../refused-names.js';
import { unknownField } from './class-methods/static-messages.js';
import { lowerCollectionSize } from './collections.js';
import { lengthAfter, readFixedLength } from './fixed-length.js';
import { storageRooted } from './expression-prop/rooted.js';
import { JS_ARRAY_METHODS } from './expression-prop/js-array-methods.js';
import { carriedOf } from '../inferred-origin.js';
import { emittedCallee } from '../emitted-callee.js';

export function arrayLengthOf(
  base: Expr,
  node: Node,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (base.type.kind !== 'array' || base.type.size !== undefined) {
    throw new Error('arrayLengthOf takes an array with no size');
  }
  if (!storageRooted(base, scope)) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `".length" on an array with no size is not known at compile time. Give the type a size: array<f32, 3> rather than array<f32>.`,
      TS_CODES.UNSIZED_ARRAY_LENGTH,
    );
    return undefined;
  }
  const type = builtinResultType('arrayLength', [base.type]);
  if (type === undefined)
    throw new Error('arrayLength: core.def has no row for a runtime-sized array');
  return { op: 'call', type, fn: 'arrayLength', args: [base] };
}

export function lowerPropertyAccess(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  receiver: ReceiverRead = receiverOf(node, sourceFile, scope, diagnostics),
): Expr | undefined {
  if (readsItsOwnReceiver(node)) {
    return lowerOptionalChain(node, sourceFile, scope, diagnostics, () =>
      lowerPropertyAccessOf(
        node,
        sourceFile,
        scope,
        diagnostics,
        receiverOf(node, sourceFile, scope, diagnostics),
      ),
    );
  }
  return lowerPropertyAccessOf(node, sourceFile, scope, diagnostics, receiver);
}

function lowerPropertyAccessOf(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  receiver: ReceiverRead,
): Expr | undefined {
  const obj = node.expression;
  const prop = node.name.text;
  if (isMathIdentifier(obj)) {
    const value = resolveMathConst(prop);
    if (value !== undefined) return { op: 'lit', type: f32T, value };
    if (resolveMathFn(prop) || resolveMathExpand(prop)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `"Math.${prop}" is a function alias. Call it.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    pushDiag(
      diagnostics,
      sourceFile,
      node.name,
      unknownNameSentence(`"Math.${prop}" is not a TypeShade alias.`, prop, [MATH_MEMBER_NAMES]),
      TS_CODES.UNKNOWN_NAME,
    );
    return undefined;
  }
  if (obj.kind === SyntaxKind.SuperKeyword) {
    return lowerSuperAccessorRead(node, sourceFile, scope, diagnostics);
  }
  const owner = staticOwnerOf(obj, scope) ?? namespaceOwnerOf(node, scope);
  if (owner !== undefined) {
    const shown = writtenOwner(owner, sourceFile);
    const read = staticFieldRead(owner, node, scope, sourceFile);
    const binding = read?.binding;
    if (read !== undefined && binding !== undefined) {
      if (!checkPrivateStatic(owner, prop, node.name, sourceFile, diagnostics, scope)) {
        return undefined;
      }
      const staleRead = binding.abstract === undefined && abstractTreeOf(node) !== undefined;
      if (staleRead) markOverriddenStatic(node);
      const at = node.name;
      if (!checkStaticFieldAccess(read.declaredOn, prop, at, sourceFile, scope, diagnostics)) {
        return undefined;
      }
      const ref: Expr =
        binding.kind === 'modvar'
          ? markInferredRead(
              markCarriedRead(
                { op: 'varref', type: binding.type, name: irNameOf(binding) },
                node,
                carriedOf(undefined, binding.inferred),
              ),
              node,
              binding.inferred,
            )
          : readConstant(binding, node);
      kernelStaticReadNames.set(ref, writtenText(node).replace(/\s+/g, ' ').trim());
      return ref;
    }
    const unread = unreadStatic(owner, `${shown}.${prop}`, node, scope, sourceFile);
    if (unread !== undefined) {
      pushDiag(diagnostics, sourceFile, node, unread, TS_CODES.CLASS_MEMBER);
      return undefined;
    }
    if (scope.structByName(owner) !== undefined) {
      if (replacesStaticField(owner, prop, scope, sourceFile)) markOverriddenStatic(node);
      const read = lowerAccessorRead(node, owner, undefined, sourceFile, scope, diagnostics);
      if (read !== 'none') return read;
    }
    if (
      obj.kind === SyntaxKind.ThisKeyword &&
      scope.fieldType(owner, emittedMemberName(prop)) !== undefined
    ) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `In a static member, "this" is the class "${shown}", and "${prop}" is a field of each ` +
          `${shown} value, not of the class. Take the value as a parameter, or make the member ` +
          `an instance method.`,
        TS_CODES.CLASS_MEMBER,
      );
      return undefined;
    }
    const inheritedPrivate = inheritedPrivateStaticField(owner, prop, scope, sourceFile);
    if (inheritedPrivate !== undefined) {
      pushDiag(diagnostics, sourceFile, node, inheritedPrivate, TS_CODES.CLASS_MEMBER);
      return undefined;
    }
    if (scope.declarationRefused(staticName(owner, prop, sourceFile))) return undefined;
    if (scope.structByName(owner) !== undefined) {
      const owners = [owner, ...scope.ancestorsOf(owner)];
      if (
        memberTypeRefused(owners, prop, sourceFile) ||
        owners.some((c) => staticFieldRefused(c, prop, sourceFile, diagnostics))
      ) {
        return undefined;
      }
      const fn = emittedCallee(scope, methodFnName(sourceFile, owner, emittedMemberName(prop)));
      const asFunction = fn !== undefined && classFunctionOf(fn)?.member === prop;
      const inNamespace = isIdentifier(obj) && scope.declaredName(obj.text) !== obj.text;
      pushDiag(
        diagnostics,
        sourceFile,
        asFunction ? node : node.name,
        asFunction
          ? inNamespace
            ? namespaceStaticSentence(shown, shown, prop)
            : `"${shown}.${prop}" is a function; call it: ${shown}.${prop}(...).`
          : unknownNameSentence(`"${shown}" has no static field "${prop}".`, prop, [
              [owner, ...scope.ancestorsOf(owner)].flatMap((c) => staticMemberNames(c, sourceFile)),
            ]),
        TS_CODES.UNKNOWN_NAME,
      );
      return undefined;
    }
    if (scope.isEnum(owner)) {
      pushDiag(
        diagnostics,
        sourceFile,
        node.name,
        unknownNameSentence(`"${owner}" has no member "${prop}".`, prop, [
          enumMemberNames(owner, sourceFile),
        ]),
        TS_CODES.UNKNOWN_NAME,
      );
      return undefined;
    }
  }
  const base = receiver(diagnostics);
  if (refuseOptionalUse(base, obj, sourceFile, diagnostics)) return undefined;
  if (refuseUnionUse(base, obj, sourceFile, scope, diagnostics)) return undefined;
  if (!base) return undefined;
  const size = lowerCollectionSize(node, base, sourceFile, diagnostics);
  if (size !== 'not-a-collection') return size;
  const rec = recordOf(base.type);
  if (rec !== undefined) return recordMember(node, base, rec, prop, sourceFile, diagnostics);
  if (prop === 'length' && base.type.kind === 'array') {
    const fixed = readFixedLength(base.type, scope);
    if (fixed === undefined) return arrayLengthOf(base, node, sourceFile, scope, diagnostics);
    return scope.runsCode(base) ? lengthAfter(base, fixed, scope) : fixed;
  }
  if (JS_ARRAY_METHODS.has(prop) && base.type.kind === 'array') {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      isArrayMethod(prop)
        ? `".${prop}" is a method of the array, and a shader has no function values: call it ` +
            `where its value is needed, "${node.expression.getText(sourceFile)}.${prop}(…)".`
        : otherArrayMethod(prop),
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (base.type.kind === 'struct') {
    const ft = visibleField(base.type.name, prop, node.name, scope);
    if (!ft) {
      const read = lowerAccessorRead(node, base.type.name, base, sourceFile, scope, diagnostics);
      if (read !== 'none') return read;
      if (scope.isWithheld(base.type.name, emittedMemberName(prop))) return undefined;
      if (
        scope.structByName(base.type.name) === undefined &&
        !declaredTypeNamesOf(sourceFile).has(base.type.name) &&
        !isLibraryTypeName(base.type.name)
      ) {
        return undefined;
      }
      if (scope.ancestorsOf(base.type.name).some((a) => scope.structByName(a) === undefined)) {
        return undefined;
      }
      const hidden = isPrivateName(prop)
        ? scope.privateField(base.type.name, emittedMemberName(prop))
        : undefined;
      const owner = hidden?.owner.name?.text ?? base.type.name;
      const holders = [base.type.name, ...scope.ancestorsOf(base.type.name)];
      if (memberTypeRefused(holders, prop, sourceFile)) return undefined;
      pushDiag(
        diagnostics,
        sourceFile,
        hidden !== undefined ? node : node.name,
        hidden !== undefined && hidden.written === prop
          ? `"${prop}" is private to "${owner}", and this code is outside its class body. Reach ` +
              `it through a member "${owner}" declares without the "#".`
          : unknownField(
              node,
              base.type.name,
              publicFieldNames(base.type.name, scope),
              scope,
              sourceFile,
            ),
        hidden !== undefined ? TS_CODES.CLASS_MEMBER : TS_CODES.UNKNOWN_NAME,
      );
      return undefined;
    }
    if (!checkFieldAccess(base.type.name, prop, node.name, sourceFile, scope, diagnostics)) {
      return undefined;
    }
    if (refuseBareAtomic(ft, node, sourceFile, scope, diagnostics)) return undefined;
    const field = emittedMemberName(prop);
    const inferred = inferredFieldUp(base.type.name, field, sourceFile, scope);
    return lowerOptionalMember(
      node,
      untypedFieldRead(
        markCarriedRead(
          { op: 'member', type: ft, base, field },
          node,
          carriedOf(undefined, inferred),
        ),
        base.type.name,
        field,
        node,
        inferred,
      ),
      sourceFile,
    );
  }
  const sw = parseSwizzle(base.type, prop);
  if (!sw.ok) {
    pushDiag(diagnostics, sourceFile, node, sw.message, TS_CODES.UNKNOWN_NAME);
    return undefined;
  }
  return swizzle(base, sw.lanes, `.${prop}`);
}

export function publicFieldNames(struct: string, scope: LoweringScope): string[] {
  return (scope.structByName(struct)?.fields ?? [])
    .filter((f) => scope.privateField(struct, f.name) === undefined)
    .map((f) => f.name);
}

function recordMember(
  node: PropertyAccessExpression,
  base: Expr,
  rec: RecordKeys,
  prop: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const id = rec.keys.indexOf(prop);
  if (id < 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.name,
      `"${prop}" is not a key of this Record, whose keys are ${recordKeyText(rec)}.`,
      TS_CODES.UNKNOWN_NAME,
    );
    return undefined;
  }
  const elem = (base.type as { elem: ShaderType }).elem;
  return { op: 'index', type: elem, base, idx: { op: 'lit', type: rec.key, value: id } };
}
