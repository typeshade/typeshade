import type { Node, SourceFile, Statement, WhileStatement } from 'typescript/ast';
import {
  isBreakStatement,
  isClassLikeDeclaration,
  isFunctionLike,
  isIterationStatement,
  isReturnStatement,
  isSwitchStatement,
} from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { i32T, isVec } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { foldConstNumber } from '../../loop-bound/fold-const.js';
import { openLoopError } from '../../loop-bound/open-loop.js';
import { isIntScalar } from '../../lit-coerce.js';
import { TS_CODES } from '../../codes.js';
import { optionalConditionSentence } from '../optional-values.js';
import { pushDiag } from '../push-diag.js';
import { lowerLoopTest, testedInBody } from '../loop-test.js';
import { lowerBody } from './body.js';

export function lowerWhile(
  node: WhileStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const optional = optionalConditionSentence(node.expression, scope, sourceFile);
  if (optional !== undefined) {
    pushDiag(diagnostics, sourceFile, node.expression, optional, TS_CODES.TYPE_MISMATCH);
    return undefined;
  }
  const test = lowerLoopTest(scope, () =>
    scope.lower.expression(node.expression, sourceFile, scope, diagnostics),
  );
  if (!test) return undefined;
  const { cond } = test;
  const written = node.expression.getText(sourceFile);
  if (typeKey(cond.type) !== 'bool') {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      whileConditionSentence(cond, written, scope),
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const err = openLoopError(cond, scope, bodyHasExit(node.statement), `while (${written})`);
  if (err) {
    pushDiag(diagnostics, sourceFile, node, err.message, err.code);
    return undefined;
  }
  scope.enterLoop();
  try {
    const name = scope.defineTemp('_w', i32T, true);
    const tested = testedInBody(
      test,
      lowerBody(node.statement, sourceFile, scope, diagnostics),
      node.expression,
      sourceFile,
    );
    const w = { op: 'varref' as const, type: i32T, name };
    return {
      s: 'for',
      init: { s: 'var', name, type: i32T, init: { op: 'lit', type: i32T, value: 0 } },
      cond: tested.cond,
      update: {
        s: 'assign',
        target: w,
        expr: { op: 'binop', type: i32T, bop: '+', a: w, b: { op: 'lit', type: i32T, value: 1 } },
      },
      body: tested.body,
    };
  } finally {
    scope.exitLoop();
  }
}

function whileConditionSentence(cond: Expr, written: string, scope: LoweringScope): string {
  const type = cond.type;
  const said = `while condition must be bool, got ${authorTypeText(type)}.`;
  if (foldConstNumber(cond, scope) !== undefined) return said;
  const operand = /^[\w$.]+$/.test(written) ? written : `(${written})`;
  if (type.kind === 'scalar' && (type.scalar === 'f32' || isIntScalar(type))) {
    return `${said} Compare it with zero: while (${operand} !== ${type.scalar === 'f32' ? '0.' : '0'}).`;
  }
  if (isVec(type) && type.elem === 'bool') {
    return `${said} Reduce it: while (any(${written})) or while (all(${written})).`;
  }
  return said;
}

export function bodyHasExit(body: Statement): boolean {
  const walk = (n: Node, ownsBreak: boolean): boolean => {
    if (isReturnStatement(n)) return true;
    if (isBreakStatement(n)) return ownsBreak && n.label === undefined;
    if (isFunctionLike(n) || isClassLikeDeclaration(n)) return false;
    const nested = isIterationStatement(n, false) || isSwitchStatement(n) ? false : ownsBreak;
    return n.forEachChild((c) => walk(c, nested) || undefined) === true;
  };
  return walk(body, true);
}
