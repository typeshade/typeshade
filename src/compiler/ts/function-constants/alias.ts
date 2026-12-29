import type { SourceFile } from 'typescript/ast';
import { originOf, setOrigin } from '../function-values/identity/origin.js';
import { isVariableDeclaration } from 'typescript/ast/is';
import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey, voidT } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import {
  authorTypeText,
  refuseModuleName,
  refusedDeclarationsOf,
  type LoweringScope,
} from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { functionAsValueSentence } from '../function-values/named.js';
import { instanceOfGeneric } from '../function-values/generic-instance.js';
import {
  functionValueSignature,
  functionValueT,
  type FunctionSignature,
} from '../function-values/registry.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { misfit } from '../lower/function-types.js';
import { isElastic } from '../lower/omitted-arguments.js';
import {
  declaresParamDefault,
  recordCalledShape,
  recordOmittable,
} from '../lower/param-defaults.js';
import { recordNamespaceFunction } from '../namespaces.js';
import { numericMismatch } from '../numeric.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { contractType, type ConstantSite, type FunctionReference } from './reference.js';

export interface AliasSite {
  readonly decl: ConstantSite;
  readonly emitted: string;
  readonly reference: FunctionReference;
}

export interface Held {
  readonly target: FuncDecl;
  readonly added?: FuncDecl;
}

function refuseAlias(site: AliasSite, scope: LoweringScope, sourceFile: SourceFile): void {
  refusedDeclarationsOf(scope.calleeTable()).add(site.emitted);
  refuseModuleName(sourceFile, site.emitted);
}

export function aliasTarget(
  site: AliasSite,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Held | undefined {
  const { decl, reference } = site;
  const written = contractType(decl);
  const type =
    written === undefined ? undefined : mapTsTypeToShaderType(written, sourceFile, diagnostics);
  if (written !== undefined && type === undefined) {
    refuseAlias(site, scope, sourceFile);
    return undefined;
  }
  const signature = functionValueSignature(type);
  const said = diagnostics.length;
  const target = reference.generic
    ? instanceOfGeneric(
        reference.emitted,
        reference.at,
        signature!.params,
        sourceFile,
        scope,
        diagnostics,
      )
    : scope.calleeTable().get(reference.emitted);
  if (target === undefined || !scope.calleeReady(target, reference.at, sourceFile, diagnostics)) {
    const isMissing =
      target === undefined &&
      !scope.declarationRefused(reference.emitted) &&
      !diagnostics.some((d) => d.category === 'error');
    if (isMissing || (reference.generic && diagnostics.length === said)) {
      const sentence = functionAsValueSentence(reference.at.getText(sourceFile));
      diagnostics.push(makeDiagnostic(sourceFile, reference.at, sentence, TS_CODES.UNSUPPORTED));
    }
    refuseAlias(site, scope, sourceFile);
    return undefined;
  }
  if (type === undefined) return { target };
  const fit = signature === undefined ? undefined : fitOf(target, signature, authorTypeText(type));
  if (fit === undefined) {
    const own = functionValueT({ params: target.params.map((p) => p.type), ret: target.ret });
    const name = decl.name.getText(sourceFile);
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        decl,
        numericMismatch(`let/const ${name}`, type, own),
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    refuseAlias(site, scope, sourceFile);
    return undefined;
  }
  if (fit === 'alias') return { target };
  const added = forwarding(site, target, signature!, scope, sourceFile, diagnostics);
  return added === undefined ? undefined : { target: added, added };
}

function fitOf(
  target: FuncDecl,
  signature: FunctionSignature,
  text: string,
): 'alias' | 'forward' | undefined {
  const own = target.params.map((p) => p.type);
  const hasDefault = (i: number): boolean => declaresParamDefault(target, i);
  const shape = { ...signature, text };
  const whole =
    signature.rest === undefined && own.length === signature.params.length
      ? misfit(own, target.ret, shape, hasDefault) === undefined
      : false;
  if (whole) return 'alias';
  if (own.length > signature.params.length && signature.rest === undefined) return undefined;
  const { rest, ...fixed } = shape;
  const reached = { ...fixed, params: own.map((_, i) => signature.params[i] ?? rest!) };
  const fewer = own.length < signature.params.length || isElastic(signature);
  return fewer && misfit(own, target.ret, reached, hasDefault) === undefined
    ? 'forward'
    : undefined;
}

function forwarding(
  site: AliasSite,
  target: FuncDecl,
  signature: FunctionSignature,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): FuncDecl | undefined {
  const params = signature.params.map((type, i) => ({
    name: target.params[i]?.name ?? `_${String(i + 1)}`,
    type,
  }));
  const stub: FuncDecl = { name: site.emitted, params, ret: signature.ret, body: [] };
  setOrigin(stub, originOf(target));
  scope.setOwner(stub);
  scope.setReturnType(stub.ret);
  const passed = params
    .slice(0, target.params.length)
    .map((p): Expr => ({ op: 'param', type: p.type, name: p.name }));
  const call = lowerUserCall(site.reference.at, target, sourceFile, scope, diagnostics, {
    lowered: passed,
    written: passed.map(() => site.reference.at),
  });
  if (call === undefined) return undefined;
  const body: Stmt[] =
    typeKey(stub.ret) === typeKey(voidT)
      ? [{ s: 'call', expr: call }]
      : [{ s: 'return', expr: call }];
  (stub as { body: readonly Stmt[] }).body = body;
  if (signature.omittable?.some(Boolean)) recordOmittable(stub, signature.omittable);
  if (signature.rest !== undefined) recordCalledShape(stub, signature);
  if (isVariableDeclaration(site.decl)) recordNamespaceFunction(stub, site.decl);
  return stub;
}
