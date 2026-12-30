// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { once, readsOnce } from '../lower/optional-values/operands.js';
import { optionalHelper } from '../optional/helpers.js';
import { fullMask } from './classes.js';
import { heldTest, tagIn } from './key-test.js';
import { peek } from '../lower/peek.js';
import { noteGetterTest } from './getter-tests.js';
import { discriminantTest, tagTest, isEquality, typeofWord } from './condition.js';
import { refuseAbsentTest, refuseUnionUse, storedReadingOf } from './read.js';
import { unionMembers, unionTagCount } from './registry.js';

export function lowerUnionTest(
  node: BinaryExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-a-union-test' {
  if (!isEquality(node.operatorToken.kind)) return 'not-a-union-test';
  const typeofTest = typeofWord(node);
  const field = typeofTest === undefined ? discriminantTest(node) : undefined;
  if (typeofTest === undefined && field === undefined) return 'not-a-union-test';
  const operand = typeofTest?.operand ?? field!.base;
  const peeked = peek(operand, sourceFile, scope);
  if (unionMembers(peeked?.type) === undefined) {
    if (typeofTest === undefined) return 'not-a-union-test';
    const tested = operand.getText(sourceFile);
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"typeof ${tested}" has no shader form: a value's type is fixed where it is declared. ` +
        `Test an optional value with "${tested} === undefined" or "${tested} !== undefined".`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const value = scope.lower.expression(operand, sourceFile, scope, diagnostics);
  if (value === undefined) return undefined;
  if (field && refuseAbsentTest(value, operand, sourceFile, scope, diagnostics)) return undefined;
  const test = tagTest(node, storedReadingOf(value.type, scope));
  if (test === undefined) {
    refuseUnionUse(value, operand, sourceFile, scope, diagnostics);
    return undefined;
  }
  if (field) noteGetterTest(value, field.name, operand, sourceFile, scope);
  const settled = once(value, operand, sourceFile, scope, diagnostics);
  if (settled === undefined) return undefined;
  return heldTest(settled, test.held, field, isUnequal(node), scope);
}

export function unionAbsentTest(
  node: BinaryExpression,
  value: Expr,
  operand: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const { held } = tagTest(node, storedReadingOf(value.type, scope))!;
  const count = unionTagCount(value.type);
  const chosen = isUnequal(node) ? fullMask(count) & ~held.may : held.may;
  if (!readsOnce(value) && !scope.canHoist())
    return optionalHelper(`test_${chosen}`, [value], ([v]) => tagIn(v!, chosen, count));
  const settled = once(value, operand, sourceFile, scope, diagnostics);
  return settled && tagIn(settled, chosen, count);
}

const isUnequal = (node: BinaryExpression): boolean =>
  node.operatorToken.kind === SyntaxKind.ExclamationEqualsEqualsToken ||
  node.operatorToken.kind === SyntaxKind.ExclamationEqualsToken;
