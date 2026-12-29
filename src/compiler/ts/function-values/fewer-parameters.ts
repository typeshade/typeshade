// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { originOf } from './identity/origin.js';
import type { Identifier, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { captureArguments } from '../lower/local-functions/captures.js';
import { keepsIds, signatureFlow } from '../key-flow.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { misfit, type FunctionShape } from '../lower/function-types.js';
import { declaresParamDefault } from '../lower/param-defaults.js';
import { refuseCopiedPlaces } from './copied-places.js';
import { argumentNames, type MadeBody, type MadeFunction } from './made-function.js';
import { nodeRunTable } from '../source-file/run-state.js';
import type { ShaderType } from '../../../core/ir/types.js';

type NamedNode = Identifier | PropertyAccessExpression;

const wrappers = nodeRunTable<NamedNode, Map<number, MadeFunction>>();

function fitsDroppingTheRest(
  decl: FuncDecl,
  captured: number,
  shape: FunctionShape,
  ret: ShaderType,
): boolean {
  const own = decl.params.slice(captured).map((p) => p.type);
  if (shape.rest !== undefined || shape.omittable?.some(Boolean) === true) return false;
  if (own.length === shape.params.length) return false;
  const hasDefault = (i: number): boolean => declaresParamDefault(decl, captured + i);
  const taken = Math.min(own.length, shape.params.length);
  if (!own.every((_, i) => i < taken || hasDefault(i))) return false;
  if (!keepsIds(signatureFlow({ params: own, ret }, { ...shape, ret: shape.ret ?? ret })))
    return false;
  const shorter = { ...shape, params: shape.params.slice(0, taken) };
  return misfit(own.slice(0, taken), ret, shorter, hasDefault) === undefined;
}

export function takingFewer(
  node: NamedNode,
  decl: FuncDecl,
  captured: number,
  shape: FunctionShape,
  ret: ShaderType,
  calleeAt = (within: LoweringScope): FuncDecl | undefined =>
    isIdentifier(node) ? within.resolveCallee(node.text) : undefined,
): MadeFunction | undefined {
  if (!fitsDroppingTheRest(decl, captured, shape, ret)) return undefined;
  const byCount = wrappers.get(node) ?? new Map<number, MadeFunction>();
  wrappers.set(node, byCount);
  const had = byCount.get(shape.params.length);
  if (had !== undefined) return had;
  const names = argumentNames(shape.params.length).map(
    (name, i) => decl.params[captured + i]?.name ?? name,
  );
  const made: MadeFunction = {
    kind: 'made-function',
    site: node,
    parameters: names,
    reads: [node],
    stands: (scope) => {
      const target = calleeAt(scope);
      return target && originOf(target);
    },
    value: ({ scope, sourceFile, diagnostics, param }) =>
      callDropping(node, calleeAt(scope), names, scope, sourceFile, diagnostics, param),
  };
  byCount.set(shape.params.length, made);
  return made;
}

function callDropping(
  node: NamedNode,
  decl: FuncDecl | undefined,
  names: readonly string[],
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  param: MadeBody['param'],
): Expr | undefined {
  if (decl === undefined) return undefined;
  const shown = isIdentifier(node) ? node.text : node.getText(sourceFile);
  const leading = captureArguments(decl, shown, node, sourceFile, scope, diagnostics);
  if (leading === undefined) return undefined;
  const taken = names.slice(0, decl.params.length - leading.length).map(param);
  if (
    refuseCopiedPlaces(decl, leading.length, taken, node, shown, sourceFile, scope, diagnostics)
  ) {
    return undefined;
  }
  return lowerUserCall(node, decl, sourceFile, scope, diagnostics, {
    leading,
    shown,
    lowered: taken,
    written: taken.map(() => node),
  });
}
