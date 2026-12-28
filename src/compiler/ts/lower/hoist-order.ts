// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isAwaitExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isDeleteExpression,
  isElementAccessExpression,
  isForStatement,
  isFunctionLike,
  isIdentifier,
  isNewExpression,
  isNumericLiteral,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isStatement,
} from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { hoistsInLoopTest } from './loop-test.js';
import { pushDiag } from './push-diag.js';

const isWrite = (n: Node): boolean =>
  isAwaitExpression(n) ||
  isDeleteExpression(n) ||
  (isBinaryExpression(n) &&
    n.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    n.operatorToken.kind <= SyntaxKind.LastAssignment) ||
  ((isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
    (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken));

const holds = (x: Node, found: (n: Node) => boolean): boolean =>
  found(x) || x.forEachChild((c) => holds(c, found) || undefined) === true;

export const hasEffect = (x: Node): boolean =>
  holds(x, (n) => isWrite(n) || isCallExpression(n) || isNewExpression(n));

export const isLiteralNode = (x: Node): boolean =>
  isNumericLiteral(x) || x.kind === SyntaxKind.TrueKeyword || x.kind === SyntaxKind.FalseKeyword;

export const isConstantArithmetic = (x: Node): boolean =>
  !isLiteralNode(x) && !hasEffect(x) && !holds(x, isIdentifier);

const isMath = (x: Node): boolean => isIdentifier(x) && x.text === 'Math';

function changesUnder(n: Node, scope: LoweringScope): boolean {
  if (isWrite(n) || isNewExpression(n) || n.kind === SyntaxKind.ThisKeyword) return true;
  if (isElementAccessExpression(n)) return true;
  if (isPropertyAccessExpression(n)) return !isMath(n.expression);
  if (isCallExpression(n)) {
    const callee = n.expression;
    if (isPropertyAccessExpression(callee)) return !isMath(callee.expression);
    return !isIdentifier(callee) || scope.resolveCallee(callee.text) !== undefined;
  }
  if (!isIdentifier(n)) return false;
  const held = scope.resolve(n.text);
  return held !== undefined && (held.mutable || held.type.kind !== 'scalar');
}

function calleeChanges(call: Node, scope: LoweringScope): Node | undefined {
  if (!isCallExpression(call)) return undefined;
  const callee = call.expression;
  const changes = isIdentifier(callee)
    ? scope.resolve(callee.text)?.mutable === true
    : holds(callee, (n) => changesUnder(n, scope));
  return changes ? callee : undefined;
}

const isGuard = (n: Node): boolean =>
  isConditionalExpression(n) ||
  (isBinaryExpression(n) &&
    (n.operatorToken.kind === SyntaxKind.AmpersandAmpersandToken ||
      n.operatorToken.kind === SyntaxKind.BarBarToken ||
      n.operatorToken.kind === SyntaxKind.QuestionQuestionToken));

function writtenAhead(call: Node, scope: LoweringScope): Node | undefined {
  for (let at = call; !isStatement(at); at = at.parent) {
    const up = at.parent;
    if (up === undefined || isForStatement(up) || isFunctionLike(up)) return undefined;
    if (isGuard(up)) continue;
    let ahead: Node | undefined;
    up.forEachChild((c) => {
      if (c.pos >= at.pos) return true;
      if (holds(c, (n) => changesUnder(n, scope))) ahead = c;
      return ahead === undefined ? undefined : true;
    });
    if (ahead !== undefined) return ahead;
  }
  return undefined;
}

export const canRunAhead = (scope: LoweringScope): boolean =>
  scope.canHoist() || hoistsInLoopTest(scope);

export function refuseOvertaking(
  call: Node,
  moved: Node,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const ahead = calleeChanges(call, scope) ?? writtenAhead(call, scope);
  if (ahead === undefined) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    moved,
    `"${moved.getText(sourceFile)}" runs in a statement of its own before "${call.getText(sourceFile)}", ` +
      `and "${ahead.getText(sourceFile)}" is written before it in the same expression, so it would run ` +
      `late: that is not supported yet (change 0162). Take "${ahead.getText(sourceFile)}" in a const first.`,
    TS_CODES.UNSUPPORTED,
  );
  return true;
}

export function refuseCopiedObject(
  arg: Node,
  call: Node,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (isIdentifier(arg) && scope.resolve(arg.text)?.mutable === false) return false;
  pushDiag(
    diagnostics,
    sourceFile,
    arg,
    `"${arg.getText(sourceFile)}" passes an object to "${call.getText(sourceFile)}", whose dropped ` +
      `argument runs first: in a loop's test that is supported only for a const so far (change 0162). ` +
      `Take the call out of the test.`,
    TS_CODES.UNSUPPORTED,
  );
  return true;
}
