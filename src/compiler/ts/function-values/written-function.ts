// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { liftWritten } from '../lower/function-args.js';
import { lowerPropertyAccess } from '../lower/expression-prop.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { classFunctionOf, methodFnName } from '../lower/class-methods/model.js';
import type { ClassFunction } from '../lower/class-methods/model.js';
import { functionTypeOf } from '../lower/function-types.js';
import { emittedMemberName } from '../class-names/member-names.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { arrowCalling } from './method-wrapper.js';
import { lowerHeldReceiver } from './held-receiver.js';
import { mutatingReceiver } from '../lower/class-methods/mutating.js';
import { markValueRefusals } from './value-refusals.js';
import { containsCall } from '../expression-calls.js';
import { functionValueEligible, lowerFunctionValue } from './value.js';
import { functionValueSignature, functionValueT } from './registry.js';
import { namespaceMemberCallee, namespaceMemberName } from '../file-function.js';
import { functionAsValueSentence, lowerNamedFunctionValue, saidWhyNoResult } from './named.js';
import { emittedCallee } from '../emitted-callee.js';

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

const wrappers = new WeakMap<ts.PropertyAccessExpression, Map<string, ts.ArrowFunction | null>>();

function wrapperOf(
  node: ts.PropertyAccessExpression,
  count: number,
  passes: number,
  scope: LoweringScope,
): ts.ArrowFunction | undefined {
  const byCount = wrappers.get(node) ?? new Map<string, ts.ArrowFunction | null>();
  wrappers.set(node, byCount);
  const key = `${String(count)}/${String(passes)}`;
  const had = byCount.get(key);
  if (had !== undefined) return had ?? undefined;
  const made = arrowCalling(node, count, scope, passes);
  byCount.set(key, made ?? null);
  return made;
}

interface MethodValue {
  readonly decl: FuncDecl;
  readonly cf: ClassFunction;
  readonly receivers: number;
  readonly receiver?: { readonly value: Expr; readonly diagnostics: TsCompilerDiagnostic[] };
}

function staticMethodOf(
  node: ts.PropertyAccessExpression,
  scope: LoweringScope,
): MethodValue | undefined {
  const on = node.expression;
  if (!ts.isIdentifier(on) || node.questionDotToken !== undefined) return undefined;
  if (scope.resolve(on.text) !== undefined || scope.structByName(on.text) === undefined) {
    return undefined;
  }
  if (scope.declaredName(on.text) !== on.text) return undefined;
  const decl = emittedCallee(scope, methodFnName(on.text, emittedMemberName(node.name.text)));
  const cf = decl === undefined ? undefined : classFunctionOf(decl);
  return decl !== undefined && cf?.kind === 'static' && cf.member === node.name.text
    ? { decl, cf, receivers: 0 }
    : undefined;
}

function instanceMethodOf(
  node: ts.PropertyAccessExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): MethodValue | undefined {
  if (node.questionDotToken !== undefined) return undefined;
  const diagnostics: TsCompilerDiagnostic[] = [];
  const receiver = scope.lower.expression(node.expression, sourceFile, scope, diagnostics);
  const owner = receiver?.type.kind === 'struct' ? receiver.type.name : undefined;
  const found =
    owner === undefined ? undefined : memberFunctionOf(owner, node.name.text, 'method', scope);
  return found !== undefined &&
    found.cf.kind === 'method' &&
    memberFunctionOf(owner!, node.name.text, 'get', scope) === undefined
    ? { ...found, receivers: 1, receiver: { value: receiver!, diagnostics } }
    : undefined;
}

function parameterTypes(
  method: MethodValue,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): ShaderType[] | undefined {
  const written = method.cf.node?.parameters ?? [];
  const own = method.decl.params.slice(method.receivers);
  const types: ShaderType[] = [];
  let next = 0;
  for (const [i, p] of written.entries()) {
    const functionType = method.cf.takesFunctions?.has(i) ? functionTypeOf(p.type) : undefined;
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
  node: ts.PropertyAccessExpression,
  contextual: ShaderType | undefined,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  if (namespaceMemberCallee(node) !== undefined) {
    const reported = diagnostics.length;
    const held = lowerNamedFunctionValue(node, contextual, sourceFile, scope, diagnostics);
    if (held !== undefined || diagnostics.length > reported) return held;
    if (
      scope.declarationRefused(namespaceMemberName(node)!) ||
      saidWhyNoResult(node, sourceFile, scope)
    ) {
      return undefined;
    }
    const message = functionAsValueSentence(node.getText(sourceFile));
    diagnostics.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNSUPPORTED));
    return undefined;
  }
  const method = staticMethodOf(node, scope) ?? instanceMethodOf(node, sourceFile, scope);
  if (method === undefined || method.cf.node === undefined) {
    return lowerPropertyAccess(node, sourceFile, scope, diagnostics);
  }
  const written = method.cf.node.parameters;
  const signature = functionValueSignature(contextual);
  if (
    signature === undefined &&
    written.some(
      (p) => p.questionToken !== undefined || p.initializer !== undefined || p.dotDotDotToken,
    )
  ) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        node,
        `"${node.getText(sourceFile)}" has an optional, default or rest parameter, so its function ` +
          `type has one, and that type is not supported yet (change 0162): hand it where a function ` +
          `type that names the parameters it is called with is written, such as "(a: f32) => f32".`,
        TS_CODES.UNSUPPORTED,
      ),
    );
    return undefined;
  }
  if (method.cf.infers === true && !scope.calleeReady(method.decl, node, sourceFile, diagnostics)) {
    return undefined;
  }
  const types = parameterTypes(method, sourceFile, diagnostics);
  if (types === undefined) return undefined;
  const count = signature?.params.length ?? types.length;
  const passes = written.some((p) => p.dotDotDotToken !== undefined)
    ? count
    : Math.min(count, types.length);
  const type =
    signature !== undefined ? contextual : functionValueT({ params: types, ret: method.decl.ret });
  const receiver = method.receiver;
  const writesItsObject = method.decl.params[0]?.mode === 'inout';
  if (receiver !== undefined && containsCall(receiver.value)) {
    diagnostics.push(...receiver.diagnostics);
    if (!writesItsObject) {
      return lowerHeldReceiver(
        node,
        receiver.value,
        type!,
        count,
        passes,
        sourceFile,
        scope,
        diagnostics,
      );
    }
    const shown = method.cf.shown;
    const before = diagnostics.length;
    if (
      mutatingReceiver(node, node.expression, shown, sourceFile, scope, diagnostics) === undefined
    ) {
      markValueRefusals(diagnostics.slice(before));
      return undefined;
    }
  }
  const arrow = wrapperOf(node, count, passes, scope);
  const before = diagnostics.length;
  const value =
    arrow === undefined
      ? undefined
      : lowerWrittenFunctionValue(arrow, type, sourceFile, scope, diagnostics);
  return value !== undefined || diagnostics.length > before
    ? value
    : lowerPropertyAccess(node, sourceFile, scope, diagnostics);
}
