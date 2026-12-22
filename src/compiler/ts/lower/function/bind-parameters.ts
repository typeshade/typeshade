import ts from 'typescript';
import type { FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { TS_CODES } from '../../codes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { setParameterLocals } from '../../../../core/ir/parameter-locals.js';
import { inferenceConflict } from '../../use-inference.js';
import { declarationOf } from '../closures.js';
import { pushDiag } from '../push-diag.js';
import { skipParens } from './return-checks.js';
import { bodyDecidedValue, isBodyDecided } from '../function-signature/body-decided.js';

export function bindParameters(
  stub: FuncDecl,
  node: ts.FunctionLikeDeclaration,
  declaredParams: readonly (ts.ParameterDeclaration | undefined)[],
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  // Verifies: Rule 8.8. A whole write rebinds a value local, never the caller's argument.
  const rebound = new Set<ts.Node>();
  const seeTarget = (target: ts.Expression): void => {
    target = skipParens(target);
    if (ts.isIdentifier(target)) {
      const declared = declarationOf(target);
      if (declared !== undefined && declaredParams.includes(declared as ts.ParameterDeclaration))
        rebound.add(declared);
    }
  };
  const seeWrites = (at: ts.Node): void => {
    if (ts.isTypeNode(at)) return;
    let target: ts.Expression | undefined;
    if (
      ts.isBinaryExpression(at) &&
      at.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      at.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    )
      target = at.left;
    if (
      (ts.isPrefixUnaryExpression(at) || ts.isPostfixUnaryExpression(at)) &&
      (at.operator === ts.SyntaxKind.PlusPlusToken || at.operator === ts.SyntaxKind.MinusMinusToken)
    )
      target = at.operand;
    if (target !== undefined) seeTarget(target);
    ts.forEachChild(at, seeWrites);
  };
  if (node.body !== undefined) seeWrites(node.body);
  const parameterLocals: Stmt[] = [];
  const copied: { declared: ts.ParameterDeclaration; param: FuncDecl['params'][number] }[] = [];
  const offset = stub.params.length - declaredParams.length;
  for (const { name, type } of stub.params.slice(0, offset)) {
    if (name === 'self_') continue;
    scope.define({ kind: 'param', name: `#hidden_${name}`, irName: name, type, mutable: true });
  }
  const parameterNames = new Set<string>();
  stub.params.forEach((p, i) => {
    if (i < offset) return;
    const declared = declaredParams[i - offset];
    if (declared === undefined) {
      scope.define({
        kind: 'param',
        name: `#${p.name}`,
        irName: p.name,
        type: p.type,
        mutable: true,
      });
      return;
    }
    if (parameterNames.has(p.name) || scope.hasInCurrent(p.name)) {
      pushDiag(
        diagnostics,
        sourceFile,
        declared.name,
        `Duplicate parameter "${p.name}" in this scope.`,
        TS_CODES.DUPLICATE_SYMBOL,
      );
      return;
    }
    parameterNames.add(p.name);
    // Implements: Rule 8.23
    const storage = stub.kernel === true && p.type.kind === 'array' && p.type.size === undefined;
    if (p.mode === 'inout' && !storage) {
      const place = scope.define(
        { kind: 'local', name: p.name, type: p.type, mutable: true, reference: true },
        false,
        true,
      );
      scope.bindDeclaration(declared, place);
      return;
    }
    const copy =
      rebound.has(declared) && !storage && p.type.kind !== 'texture' && p.type.kind !== 'sampler';
    const value = isBodyDecided(p) ? bodyDecidedValue(declared, p, sourceFile) : undefined;
    if (value !== undefined) {
      const conflict = inferenceConflict(sourceFile, declared);
      if (conflict !== undefined)
        pushDiag(diagnostics, sourceFile, declared.name, conflict, TS_CODES.TYPE_MISMATCH);
    }
    const stored = scope.define({
      kind: 'param',
      name: copy ? `#input_${p.name}` : p.name,
      ...(copy ? { irName: p.name } : {}),
      type: p.type,
      mutable: true,
      ...(storage ? { space: 'storage' as const } : {}),
      ...(value !== undefined ? { inferred: value } : {}),
    });
    scope.bindDeclaration(declared, stored);
    if (copy) copied.push({ declared, param: p });
  });
  const localNames = new Map<string, string>();
  for (const { declared, param } of copied) {
    const local = scope.define(
      { kind: 'local', name: param.name, type: param.type, mutable: true },
      true,
    );
    scope.bindDeclaration(declared, local);
    localNames.set(param.name, local.irName ?? local.name);
    parameterLocals.push({
      s: 'var',
      name: local.irName ?? local.name,
      type: param.type,
      init: { op: 'varref', name: param.name, type: param.type },
    });
  }
  setParameterLocals(stub, localNames);
  return parameterLocals;
}
