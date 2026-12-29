// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { isIdentifier } from 'typescript/ast/is';
import type { Identifier, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { f32T, type ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { emittedCallee } from '../emitted-callee.js';
import { emittedMemberAt } from '../file-function.js';
import { askResultOf, isCallerDecidedResult } from '../use-inference.js';
import { genericInstanceFor } from './generic-instance.js';
import { functionValueSignature, functionValueT, type FunctionSignature } from './registry.js';
import { parameterFlow } from '../key-flow.js';
import { logicalTypeKey as typeKey } from '../optional.js';
import { isElastic } from '../lower/omitted-arguments.js';
import { misfit } from '../lower/function-types.js';
import { declaresParamDefault } from '../lower/param-defaults.js';
import { functionValueEligible, lowerFunctionValue } from './value.js';
import { namedCallee } from '../lower/local-functions/named-callee.js';
import { givesResult, staysOneFunction } from './adapts.js';
import { takingFewer } from './fewer-parameters.js';
import { wantedFunctionType } from './wanted.js';
import { readsInheritedAccessor } from '../class-names/static-chain.js';
import { heldMemberAt } from '../function-constants/static-holders.js';
import { lowerWrittenFunctionValue } from './written-function.js';

function fitsSignature(
  own: FuncDecl['params'],
  decl: FuncDecl,
  captured: number,
  signature: FunctionSignature,
  ret: ShaderType,
): boolean {
  const params = own.map((p) => p.type);
  return (
    parameterFlow({ params, ret }, signature) !== 'none' &&
    givesResult(ret, signature.ret) &&
    misfit(params, ret, { ...signature, text: '' }, (i) =>
      declaresParamDefault(decl, captured + i),
    ) === undefined
  );
}

const sameTypes = (own: FuncDecl['params'], ret: ShaderType, to: FunctionSignature): boolean =>
  own.length === to.params.length &&
  own.every((p, i) => typeKey(p.type) === typeKey(to.params[i]!)) &&
  typeKey(ret) === typeKey(to.ret);

const standsIn = (own: FuncDecl['params'], ret: ShaderType, to: FunctionSignature): boolean =>
  own.length < to.params.length && staysOneFunction({ params: own.map((p) => p.type), ret }, to);

export const functionAsValueSentence = (name: string): string =>
  `"${name}" is a function, and a shader has no function values: nothing at run ` +
  `time can hold one, return one or choose between two. Call it where its value is ` +
  `needed, "${name}(...)", or hand it to a parameter that takes a function ` +
  `(Rule 8.18).`;

export function calleeNamed(
  node: Identifier | PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): FuncDecl | undefined {
  if (isIdentifier(node)) return namedCallee(node, scope);
  const held = heldMemberAt(node, sourceFile, scope);
  if (held !== undefined) return held;
  if (readsInheritedAccessor(node)) return undefined;
  const emitted = emittedMemberAt(node);
  return emitted === undefined ? undefined : emittedCallee(scope, emitted);
}

export function saidWhyNoResult(
  node: Identifier | PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  const decl = calleeNamed(node, sourceFile, scope);
  return decl !== undefined && !scope.calleeReady(decl, node, sourceFile, []);
}

export function lowerNamedFunctionValue(
  node: Identifier | PropertyAccessExpression,
  expected: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const contextual = wantedFunctionType(expected);
  const signature = functionValueSignature(contextual);
  const shown = isIdentifier(node) ? node.text : node.getText(sourceFile);
  const decl =
    calleeNamed(node, sourceFile, scope) ??
    (signature === undefined
      ? undefined
      : genericInstanceFor(node, signature.params, sourceFile, scope, diagnostics));
  if (decl === undefined || !scope.calleeReady(decl, node, sourceFile, diagnostics)) {
    return undefined;
  }
  if (!functionValueEligible(decl)) return undefined;
  const captured = scope.capturesOf(decl.name).length;
  const own = decl.params.slice(captured);
  if (signature !== undefined && calleeNamed(node, sourceFile, scope) === decl) {
    const asked = askResultOf(decl, node, sourceFile, signature.ret);
    const shape = { ...signature, text: authorTypeText(contextual!) };
    const fewer = takingFewer(
      node,
      decl,
      captured,
      shape,
      asked ? signature.ret : decl.ret!,
      (within) =>
        isIdentifier(node)
          ? within.resolveCallee(node.text)
          : calleeNamed(node, sourceFile, within),
    );
    if (fewer !== undefined && scope.owner() !== undefined) {
      return lowerWrittenFunctionValue(fewer, contextual, sourceFile, scope, diagnostics);
    }
  }
  const fits = (wanted: FunctionSignature): boolean => {
    const asked = askResultOf(decl, node, sourceFile, wanted.ret);
    return fitsSignature(own, decl, captured, wanted, asked ? wanted.ret : decl.ret!);
  };
  if (
    signature !== undefined &&
    fits(signature) &&
    askResultOf(decl, node, sourceFile, signature.ret)
  ) {
    return lowerFunctionValue(decl, node, sourceFile, scope, diagnostics, contextual, shown);
  }
  return lowerFunctionValue(
    decl,
    node,
    sourceFile,
    scope,
    diagnostics,
    isCallerDecidedResult(decl, sourceFile)
      ? functionValueT({ params: own.map((p) => p.type), ret: f32T })
      : signature !== undefined &&
          (standsIn(own, decl.ret!, signature) ||
            ((isElastic(signature) || sameTypes(own, decl.ret!, signature)) && fits(signature)))
        ? contextual
        : undefined,
    shown,
  );
}
