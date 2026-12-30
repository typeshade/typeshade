import { SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  FunctionLikeDeclaration,
  Node,
  ParameterDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isTypeNode,
} from 'typescript/ast/is';
import type { FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { TS_CODES } from '../../codes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { inferenceConflict } from '../../use-inference.js';
import { declarationOf } from '../closures.js';
import { authoredParamName } from '../authored-param-name.js';
import { holdParameters } from '../held-parameters.js';
import { pushDiag } from '../push-diag.js';
import { skipParens } from './return-checks.js';
import { bodyDecidedValue, isBodyDecided } from '../function-signature/body-decided.js';
import { SELF } from '../../receiver-name.js';

export function bindParameters(
  stub: FuncDecl,
  node: FunctionLikeDeclaration,
  declaredParams: readonly (ParameterDeclaration | undefined)[],
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  // Verifies: Rule 8.8. A whole write rebinds a value local, never the caller's argument.
  const rebound = new Set<Node>();
  const seeTarget = (target: Expression): void => {
    target = skipParens(target);
    if (isIdentifier(target)) {
      const declared = declarationOf(target);
      if (declared !== undefined && declaredParams.includes(declared as ParameterDeclaration))
        rebound.add(declared);
    }
  };
  const seeWrites = (at: Node): void => {
    if (isTypeNode(at)) return;
    let target: Expression | undefined;
    if (
      isBinaryExpression(at) &&
      at.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      at.operatorToken.kind <= SyntaxKind.LastAssignment
    )
      target = at.left;
    if (
      (isPrefixUnaryExpression(at) || isPostfixUnaryExpression(at)) &&
      (at.operator === SyntaxKind.PlusPlusToken || at.operator === SyntaxKind.MinusMinusToken)
    )
      target = at.operand;
    if (target !== undefined) seeTarget(target);
    at.forEachChild(seeWrites);
  };
  if (node.body !== undefined) seeWrites(node.body);
  const parameterLocals: Stmt[] = [];
  const copied: { declared: ParameterDeclaration; param: FuncDecl['params'][number] }[] = [];
  const offset = stub.params.length - declaredParams.length;
  for (const { name, type } of stub.params.slice(0, offset)) {
    if (name === SELF) continue;
    scope.define({ kind: 'param', name: `#hidden_${name}`, irName: name, type, mutable: true });
  }
  holdParameters(stub, offset, scope);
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
    const name = authoredParamName(p);
    if (parameterNames.has(name) || scope.hasInCurrent(name)) {
      pushDiag(
        diagnostics,
        sourceFile,
        declared.name,
        `Duplicate parameter "${name}" in this scope.`,
        TS_CODES.DUPLICATE_SYMBOL,
      );
      return;
    }
    parameterNames.add(name);
    // Implements: Rule 8.23
    const storage = stub.kernel === true && p.type.kind === 'array' && p.type.size === undefined;
    if (p.mode === 'inout' && !storage) {
      const place = scope.define(
        { kind: 'local', name, irName: p.name, type: p.type, mutable: true, reference: true },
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
      name: copy ? `#input_${name}` : name,
      ...(copy || name !== p.name ? { irName: p.name } : {}),
      type: p.type,
      mutable: true,
      ...(storage ? { space: 'storage' as const } : {}),
      ...(value !== undefined ? { inferred: value } : {}),
    });
    scope.bindDeclaration(declared, stored);
    if (copy) copied.push({ declared, param: p });
  });
  for (const { declared, param } of copied) {
    const local = scope.define(
      { kind: 'local', name: authoredParamName(param), type: param.type, mutable: true },
      true,
    );
    scope.bindDeclaration(declared, local);
    parameterLocals.push({
      s: 'var',
      name: local.irName ?? local.name,
      type: param.type,
      init: { op: 'param', name: param.name, type: param.type },
    });
  }
  return parameterLocals;
}
