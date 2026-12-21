import type { ts } from '../../api/index.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { classFunctionOf, type ClassFunction } from '../class-methods/model.js';
import { callOf } from './accessor-call.js';
import { checkFunctionAccess, memberFunctionOf, pushDiag } from './checks.js';

export function destructuredGetter(
  struct: string,
  field: string,
  base: Expr,
  at: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'none' {
  const getter = memberFunctionOf(struct, field, 'get', scope);
  if (getter === undefined || getter.cf.kind === 'static') return 'none';
  if (!checkFunctionAccess(getter.cf, struct, at, sourceFile, scope, diagnostics)) return undefined;
  if (getter.cf.mutates) {
    pushDiag(
      diagnostics,
      sourceFile,
      at,
      `"${struct}.${field}" changes its object, and a pattern reads a copy of it that is ` +
        `dropped. Read it as a member instead, "const ${field} = v.${field}".`,
    );
    return undefined;
  }
  if (!scope.calleeReady(getter.decl, at, sourceFile, diagnostics)) return undefined;
  return callOf(getter.decl, [base], sourceFile, at);
}

export function getterInChain(e: Expr): ClassFunction | undefined {
  let at: Expr = e;
  for (;;) {
    if (at.op === 'member' || at.op === 'index') {
      at = at.base;
      continue;
    }
    if (at.op === 'call' && at.declRef !== undefined) {
      const cf = classFunctionOf(at.declRef);
      return cf?.accessor === 'get' ? cf : undefined;
    }
    return undefined;
  }
}

export function refuseWriteThroughGetter(
  node: ts.Node,
  cf: ClassFunction,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${node.getText(sourceFile)}" writes into what the getter "${cf.shown}" returns, which is ` +
      `a copy, so the write would be lost. Assign the whole property, or add a method that ` +
      `changes the field.`,
    TS_CODES.ASSIGN_TARGET,
  );
}
