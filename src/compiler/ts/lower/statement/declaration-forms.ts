import { markSuperCopy } from '../class-methods/construction-marks.js';
import type {
  CallExpression,
  Expression,
  Node,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import { isNewObject } from '../../new-object.js';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { f32T } from '../../../../core/ir/types.js';
import { resolveMathConst } from '../../math-alias.js';
import type { MathDeclaration } from '../../math-binding.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { LoweringScope, refusedDeclarationsOf, irNameOf } from '../../context.js';
import { lowerUserCall } from '../expression-misc.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { defineLocal } from './define-local.js';
import { emittedCallee } from '../../emitted-callee.js';

export function buildsFreshValue(init: Expression, lowered: Expr): boolean {
  return lowered.op === 'construct' || isNewObject(init, init.getSourceFile(), lowered.type);
}

export function lowerSuperCall(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] | undefined {
  const self = scope.resolve('this');
  if (!self) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      '"super(...)" belongs in a constructor; there is no object being built here.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const sup = scope.superCtor();
  if (sup === undefined) {
    if (node.arguments.length === 0) return scope.takeAfterSuper();
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      '"super(...)" passes arguments to a base constructor, and nothing this class extends ' +
        'declares one. Assign the fields here instead.',
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const decl = emittedCallee(scope, sup.fn);
  if (!decl) {
    if (scope.declarationRefused(sup.fn)) return undefined;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"super(...)" calls "${sup.fn}", which this module does not emit.`,
      TS_CODES.UNKNOWN_NAME,
    );
    return undefined;
  }
  const call = lowerUserCall(node, decl, sourceFile, scope, diagnostics, { shown: 'super' });
  if (!call) return undefined;
  const ir = scope.defineTemp('_sup', sup.type);
  const out: Stmt[] = [{ s: 'let', name: ir, expr: call }];
  const base: Expr = { op: 'varref', type: sup.type, name: ir };
  const selfExpr: Expr =
    self.kind === 'param'
      ? { op: 'param', type: self.type, name: irNameOf(self) }
      : { op: 'varref', type: self.type, name: irNameOf(self) };
  for (const f of sup.fields) {
    out.push({
      s: 'assign',
      target: markSuperCopy({ op: 'member', type: f.type, base: selfExpr, field: f.name }, decl),
      expr: { op: 'member', type: f.type, base, field: f.name },
    });
  }
  out.push(...scope.takeAfterSuper());
  return out;
}

export function lowerMathDeclaration(
  made: MathDeclaration,
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  spanNode: Node,
): Stmt[] | undefined {
  if (made.refusals.length > 0) {
    diagnostics.push(...made.refusals);
    for (const name of made.names) refusedDeclarationsOf(scope.calleeTable()).add(name);
    return undefined;
  }
  if (made.isConst) return [];
  const out: Stmt[] = [];
  for (const { name, member } of made.bound) {
    const value = resolveMathConst(member);
    if (value === undefined) continue;
    const bound = defineLocal(
      name.text,
      f32T,
      true,
      undefined,
      decl,
      sourceFile,
      scope,
      diagnostics,
      undefined,
      name,
    );
    if (!bound) return undefined;
    out.push(
      withSpan(
        {
          s: 'var',
          name: irNameOf(bound),
          type: f32T,
          init: { op: 'lit', type: f32T, value },
        } as Stmt,
        sourceFile,
        spanNode,
      ),
    );
  }
  return out;
}
