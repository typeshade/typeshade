// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { originOf, type Origin } from './identity/origin.js';
import type { ParameterDeclaration, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { voidT, type ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { liftWritten } from '../lower/function-args.js';
import { lowerPropertyAccess } from '../lower/expression-prop.js';
import { readsItsOwnReceiver, receiverOf, type ReceiverRead } from '../lower/receiver.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { classFunctionOf } from '../lower/class-methods/model.js';
import { methodFnName } from '../joined-names.js';
import type { ClassFunction } from '../lower/class-methods/model.js';
import { functionTypeOf } from '../lower/function-types.js';
import { readsInheritedAccessor } from '../class-names/static-chain.js';
import { emittedMemberName } from '../class-names/member-names.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { methodCalling } from './method-wrapper.js';
import { isMadeFunction, type FunctionArgument, type MadeFunction } from './made-function.js';
import { lowerHeldReceiver } from './held-receiver.js';
import { staticOwnerOf } from '../lower/static-field-access.js';
import { mutatingReceiver } from '../lower/class-methods/mutating.js';
import { markValueRefusals } from './value-refusals.js';
import { containsCall } from '../expression-calls.js';
import { functionValueEligible, lowerFunctionValue } from './value.js';
import { isOptional, mayBeOptional, optionalInner, optionalT } from '../optional.js';
import { isElastic } from '../lower/omitted-arguments.js';
import { keepsIds, signatureFlow } from '../key-flow.js';
import { sameButForKeys, staysOneFunction } from './adapts.js';
import { refusalOfMethod } from './refused-for-now.js';
import { functionValueSignature, functionValueT } from './registry.js';
import { wantedFunctionType } from './wanted.js';
import { isFieldFunction, ownParameters } from '../structs/field-function.js';
import { namespaceMemberCallee, emittedMemberAt } from '../file-function.js';
import { functionAsValueSentence, lowerNamedFunctionValue, saidWhyNoResult } from './named.js';
import { emittedCallee } from '../emitted-callee.js';
import { nodeRunTable } from '../source-file/run-state.js';
import { parametersOf } from '../lower/param-defaults.js';
import {
  genericMemberAt,
  heldMemberAt,
  reachesGeneric,
  reachesHeld,
} from '../function-constants/static-holders.js';

export function lowerWrittenFunctionValue(
  node: FunctionArgument,
  expected: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const contextual = wantedFunctionType(expected);
  const signature = functionValueSignature(contextual);
  if (signature === undefined) return undefined;
  const shape = { ...signature, text: authorTypeText(contextual!) };
  const lifted = liftWritten(node, shape, 'value', scope, sourceFile, diagnostics);
  if (lifted === undefined || !functionValueEligible(lifted)) return undefined;
  const site = isMadeFunction(node) ? node.site : node;
  const mine = {
    params: lifted.params.slice(scope.capturesOf(lifted.name).length).map((p) => p.type),
    ret: lifted.ret ?? voidT,
  };
  const direct = sameButForKeys(mine, signature);
  return lowerFunctionValue(
    lifted,
    site,
    sourceFile,
    scope,
    diagnostics,
    isElastic(signature) || direct ? contextual : undefined,
  );
}

export function lowerArrowExpression(
  ...args: Parameters<typeof lowerWrittenFunctionValue>
): { readonly expr: Expr | undefined } | undefined {
  const diagnostics = args[4];
  const before = diagnostics.length;
  const expr = lowerWrittenFunctionValue(...args);
  return expr !== undefined || diagnostics.length > before ? { expr } : undefined;
}

function writtenOf(method: MethodValue): readonly (ParameterDeclaration | undefined)[] {
  const node = method.cf.node;
  return node === undefined ? [] : parametersOf(method.decl, ownParameters(node));
}

function omittedParameters(
  written: readonly (ParameterDeclaration | undefined)[],
  types: readonly ShaderType[],
): { readonly params: ShaderType[]; readonly omittable?: boolean[] } | null {
  const omittable = written.map(
    (p) => p?.questionToken !== undefined || p?.initializer !== undefined,
  );
  const params: ShaderType[] = [];
  for (const [i, t] of types.entries()) {
    if (!omittable[i] || isOptional(t)) params.push(t);
    else if (mayBeOptional(t)) params.push(optionalT(t));
    else return null;
  }
  return omittable.some(Boolean) ? { params, omittable } : { params };
}

const wrappers = nodeRunTable<PropertyAccessExpression, Map<string, MadeFunction | null>>();

function wrapperOf(
  node: PropertyAccessExpression,
  count: number,
  passes: number,
  scope: LoweringScope,
  stands: Origin | undefined,
): MadeFunction | undefined {
  const byCount = wrappers.get(node) ?? new Map<string, MadeFunction | null>();
  wrappers.set(node, byCount);
  const key = `${String(count)}/${String(passes)}`;
  const had = byCount.get(key);
  if (had !== undefined) return had ?? undefined;
  const made = methodCalling(node, count, scope, passes, stands);
  byCount.set(key, made ?? null);
  return made;
}

interface MethodValue {
  readonly decl: FuncDecl;
  readonly cf: ClassFunction;
  readonly receivers: number;
  readonly receiver?: { readonly value: Expr; readonly diagnostics: TsCompilerDiagnostic[] };
}

export function staticMethodOf(
  node: PropertyAccessExpression,
  scope: LoweringScope,
): MethodValue | undefined {
  const on = node.expression;
  const owner = staticOwnerOf(on, scope);
  if (owner === undefined || node.questionDotToken !== undefined) return undefined;
  if (scope.structByName(owner) === undefined) return undefined;
  if (isIdentifier(on) && owner !== on.text) return undefined;
  const decl = emittedCallee(
    scope,
    methodFnName(node.getSourceFile(), owner, emittedMemberName(node.name.text)),
  );
  const cf = decl === undefined ? undefined : classFunctionOf(decl);
  return decl !== undefined && cf?.kind === 'static' && cf.member === node.name.text
    ? { decl, cf, receivers: 0 }
    : undefined;
}

function instanceMethodOf(
  node: PropertyAccessExpression,
  scope: LoweringScope,
  readReceiver: ReceiverRead,
): MethodValue | undefined {
  if (node.questionDotToken !== undefined) return undefined;
  const diagnostics: TsCompilerDiagnostic[] = [];
  const methodOn = (): MethodValue | undefined => {
    const receiver = readReceiver(diagnostics);
    if (receiver?.type.kind !== 'struct') return undefined;
    const owner = receiver.type.name;
    const found = memberFunctionOf(owner, node.name.text, 'method', scope);
    return found?.cf.kind === 'method' &&
      memberFunctionOf(owner, node.name.text, 'get', scope) === undefined
      ? { ...found, receivers: 1, receiver: { value: receiver, diagnostics } }
      : undefined;
  };
  return readsItsOwnReceiver(node)
    ? scope.keepingIf(methodOn, (method) => method !== undefined)
    : methodOn();
}

function parameterTypes(
  method: MethodValue,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): ShaderType[] | undefined {
  const written = writtenOf(method);
  const own = method.decl.params.slice(method.receivers);
  const types: ShaderType[] = [];
  let next = 0;
  for (const [i, p] of written.entries()) {
    const functionType = method.cf.takesFunctions?.has(i) ? functionTypeOf(p?.type) : undefined;
    const type =
      functionType === undefined
        ? own[next++]?.type
        : mapTsTypeToShaderType(functionType, sourceFile, diagnostics);
    if (type === undefined) return undefined;
    types.push(type);
  }
  return types;
}

export function lowerMethod(
  node: PropertyAccessExpression,
  contextual: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const held = heldMemberAt(node, sourceFile, scope);
  if (held !== undefined) {
    if (!reachesHeld(node, held, sourceFile, scope, diagnostics)) return undefined;
    return lowerNamedFunctionValue(node, contextual, sourceFile, scope, diagnostics);
  }
  const generic = genericMemberAt(node, sourceFile, scope);
  if (generic !== undefined && !reachesGeneric(node, generic, sourceFile, scope, diagnostics)) {
    return undefined;
  }
  const isMember = namespaceMemberCallee(node) !== undefined && !readsInheritedAccessor(node);
  if (generic !== undefined || isMember) {
    const reported = diagnostics.length;
    const held = lowerNamedFunctionValue(node, contextual, sourceFile, scope, diagnostics);
    if (held !== undefined || diagnostics.length > reported) return held;
    if (
      scope.declarationRefused(generic ?? emittedMemberAt(node)!) ||
      saidWhyNoResult(node, sourceFile, scope)
    ) {
      return undefined;
    }
    const message = functionAsValueSentence(node.getText(sourceFile));
    diagnostics.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED));
    return undefined;
  }
  const readReceiver = receiverOf(node, sourceFile, scope, diagnostics);
  const method = staticMethodOf(node, scope) ?? instanceMethodOf(node, scope, readReceiver);
  if (method === undefined || method.cf.node === undefined) {
    return lowerPropertyAccess(node, sourceFile, scope, diagnostics, readReceiver);
  }
  const written = writtenOf(method);
  const wanted = wantedFunctionType(contextual);
  const signature = functionValueSignature(wanted);
  if (method.cf.infers === true && !scope.calleeReady(method.decl, node, sourceFile, diagnostics)) {
    return undefined;
  }
  const types = parameterTypes(method, sourceFile, diagnostics);
  if (types === undefined) return undefined;
  const count = signature?.params.length ?? types.length;
  const passes = written.some((p) => p?.dotDotDotToken !== undefined)
    ? count
    : Math.min(count, types.length);
  if (signature !== undefined) {
    const mine = { params: types, ret: method.decl.ret };
    if (!keepsIds(signatureFlow(mine, signature))) {
      if (staysOneFunction(mine, signature)) {
        return lowerMethod(node, undefined, sourceFile, scope, diagnostics);
      }
      const given = functionValueT(mine);
      const hasDefault = (i: number): boolean => written[i]?.initializer !== undefined;
      const apart = refusalOfMethod(given, wanted!, hasDefault);
      const mismatch = `Type mismatch: ${authorTypeText(given)} to ${authorTypeText(wanted!)}.`;
      const code = apart === undefined ? TS_CODES.TYPE_MISMATCH : TS_CODES.UNSUPPORTED;
      diagnostics.push(makeDiagnostic(sourceFile, node, apart ?? mismatch, code));
      return undefined;
    }
  }
  const own = signature === undefined ? omittedParameters(written, types) : undefined;
  if (own === null) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        node,
        `"${node.getText(sourceFile)}" has a default parameter whose type cannot be optional, ` +
          `so its function type cannot name it: hand it where a function type that omits it is written.`,
        TS_CODES.UNSUPPORTED,
      ),
    );
    return undefined;
  }
  const lifted =
    signature !== undefined &&
    !isElastic(signature) &&
    optionalInner(signature.ret) !== undefined &&
    optionalInner(method.decl.ret) === undefined;
  const type = lifted
    ? functionValueT({ params: signature.params, ret: method.decl.ret })
    : signature !== undefined
      ? wanted
      : functionValueT({ ...own!, ret: method.decl.ret });
  const receiver = method.receiver;
  const writesItsObject = method.decl.params[0]?.mode === 'inout';
  if (receiver !== undefined && containsCall(receiver.value)) {
    if (!writesItsObject) {
      const held = scope.lower.expression(node.expression, sourceFile, scope, diagnostics);
      if (held === undefined) return undefined;
      return lowerHeldReceiver(node, held, type!, count, passes, sourceFile, scope, diagnostics);
    }
    diagnostics.push(...receiver.diagnostics);
    const shown = method.cf.shown;
    const before = diagnostics.length;
    if (
      mutatingReceiver(node, node.expression, shown, sourceFile, scope, diagnostics) === undefined
    ) {
      markValueRefusals(diagnostics.slice(before));
      return undefined;
    }
  }
  const stands =
    method.receivers === 0 || isFieldFunction(method.cf.node) ? originOf(method.decl) : undefined;
  const arrow = wrapperOf(node, count, passes, scope, stands);
  const before = diagnostics.length;
  const value =
    arrow === undefined
      ? undefined
      : lowerWrittenFunctionValue(arrow, type, sourceFile, scope, diagnostics);
  return value !== undefined || diagnostics.length > before
    ? value
    : lowerPropertyAccess(node, sourceFile, scope, diagnostics);
}
