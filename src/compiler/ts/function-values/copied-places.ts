import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { copiedPlaceRefusal } from '../lower/references.js';

const PASSED = new WeakSet<Expr>();

export function asPassedPlace(e: Expr): Expr {
  PASSED.add(e);
  return e;
}

const isPassedPlace = (e: Expr): boolean => PASSED.has(e);

export function refuseCopiedPlaces(
  decl: FuncDecl,
  leading: number,
  copies: readonly Expr[],
  node: Node,
  shown: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const references = (scope.owner()?.params ?? []).filter((p) => p.mode === 'inout');
  for (const [i, copy] of copies.entries()) {
    const param = decl.params[leading + i];
    if (param?.mode !== 'inout' || copy.op !== 'param' || isPassedPlace(copy)) continue;
    if (references.some((p) => p.name === copy.name)) continue;
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        node,
        copiedPlaceRefusal(param, shown, copy.name),
        TS_CODES.REFERENCE,
      ),
    );
    return true;
  }
  return false;
}
