// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Identifier, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { captureArguments } from '../lower/local-functions/captures.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { misfit, type FunctionShape } from '../lower/function-types.js';
import { declaresParamDefault } from '../lower/param-defaults.js';
import { refuseCopiedPlaces } from './copied-places.js';
import { argumentNames, type MadeBody, type MadeFunction } from './made-function.js';
import { nodeRunTable } from '../source-file/run-state.js';
import type { ShaderType } from '../../../core/ir/types.js';

const wrappers = nodeRunTable<Identifier, Map<number, MadeFunction>>();

function fitsDroppingTheRest(
  decl: FuncDecl,
  captured: number,
  shape: FunctionShape,
  ret: ShaderType,
): boolean {
  const own = decl.params.slice(captured).map((p) => p.type);
  if (shape.rest !== undefined || shape.omittable?.some(Boolean) === true) return false;
  if (own.length >= shape.params.length) return false;
  const shorter = { ...shape, params: shape.params.slice(0, own.length) };
  return misfit(own, ret, shorter, (i) => declaresParamDefault(decl, captured + i)) === undefined;
}

export function takingFewer(
  node: Identifier,
  decl: FuncDecl,
  captured: number,
  shape: FunctionShape,
  ret: ShaderType,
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
    value: ({ scope, sourceFile, diagnostics, param }) =>
      callDropping(node, names, scope, sourceFile, diagnostics, param),
  };
  byCount.set(shape.params.length, made);
  return made;
}

function callDropping(
  node: Identifier,
  names: readonly string[],
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  param: MadeBody['param'],
): Expr | undefined {
  const decl = scope.resolveCallee(node.text);
  if (decl === undefined) return undefined;
  const leading = captureArguments(decl, node.text, node, sourceFile, scope, diagnostics);
  if (leading === undefined) return undefined;
  const taken = names.slice(0, decl.params.length - leading.length).map(param);
  if (
    refuseCopiedPlaces(decl, leading.length, taken, node, node.text, sourceFile, scope, diagnostics)
  ) {
    return undefined;
  }
  return lowerUserCall(node, decl, sourceFile, scope, diagnostics, {
    leading,
    shown: node.text,
    lowered: taken,
    written: taken.map(() => node),
  });
}
