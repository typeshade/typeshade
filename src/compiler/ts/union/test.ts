// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { boolT, u32T } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { once, readsOnce } from '../lower/optional-values/operands.js';
import { optionalHelper } from '../optional/helpers.js';
import { fullMask, tagsOf } from './classes.js';
import { peek } from '../lower/peek.js';
import {
  absentTest,
  discriminantTest,
  heldMask,
  isEquality,
  pathKey,
  typeofWord,
} from './condition.js';
import { readingOf } from './read.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { absentTagOf, unionMembers, unionTagCount } from './registry.js';

const literal = (value: boolean): Expr => ({ op: 'lit', type: boolT, value });

export function tagIn(value: Expr, mask: number, count: number): Expr {
  const tags = tagsOf(mask, count);
  if (tags.length === 0) return literal(false);
  if (tags.length === count) return literal(true);
  const tag: Expr = { op: 'member', type: u32T, base: value, field: 'tag' };
  return tags
    .map<Expr>((k) => ({
      op: 'compare',
      type: boolT,
      cop: '==',
      a: tag,
      b: { op: 'lit', type: u32T, value: k },
    }))
    .reduce((a, b) => ({ op: 'logical', type: boolT, lop: '||', a, b }));
}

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
  const key = pathKey(operand);
  const mask = key === undefined ? undefined : heldMask(node, key, readingOf(value.type, scope));
  if (mask === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${node.getText(sourceFile)}" tests a union with a form that has no member to match.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const settled = once(value, operand, sourceFile, scope, diagnostics);
  if (settled === undefined) return undefined;
  const count = unionTagCount(value.type);
  const chosen = isUnequal(node) ? fullMask(count) & ~mask : mask;
  return tagIn(settled, chosen, count);
}

export function unionAbsentTest(
  node: BinaryExpression,
  value: Expr,
  operand: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const key = pathKey(operand);
  const mask = key === undefined ? undefined : heldMask(node, key, readingOf(value.type, scope));
  const count = unionTagCount(value.type);
  const held = mask ?? absentMaskOf(node, value.type);
  const chosen = isUnequal(node) ? fullMask(count) & ~held : held;
  if (!readsOnce(value) && !scope.canHoist())
    return optionalHelper(`test_${chosen}`, [value], ([v]) => tagIn(v!, chosen, count));
  const settled = once(value, operand, sourceFile, scope, diagnostics);
  return settled && tagIn(settled, chosen, count);
}

function absentMaskOf(node: BinaryExpression, union: ShaderType): number {
  const absent = absentTest(node)!;
  const bit = (tag: number | undefined): number => (tag === undefined ? 0 : 1 << tag);
  return (
    (absent.undefined ? bit(absentTagOf(union, 'undefined')) : 0) |
    (absent.null ? bit(absentTagOf(union, 'null')) : 0)
  );
}

const isUnequal = (node: BinaryExpression): boolean =>
  node.operatorToken.kind === SyntaxKind.ExclamationEqualsEqualsToken ||
  node.operatorToken.kind === SyntaxKind.ExclamationEqualsToken;
