import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { keepsAbsent } from '../../binding-model.js';
import type { LoweringScope } from '../../context.js';
import { narrowingAt } from '../../narrowing.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { absentLiteral, isOptional, optionalHolding } from '../../optional.js';
import { peeking } from '../peek.js';
import { isMemberPath } from './bindings.js';
import { isCertainlyThere } from './certain-value.js';
import { lowerOptionalOperand } from './operands.js';

export function hasKnownState(
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  const seen = new Set<Node>();
  const holdsAFlag = (place: Expression): boolean => {
    const name = isIdentifier(place) ? scope.resolve(place.text) : undefined;
    if (name !== undefined && keepsAbsent(name)) return true;
    const read = peeking(scope, (unsaid) => lowerOptionalOperand(place, sourceFile, scope, unsaid));
    return read !== undefined && (isOptional(read.type) || optionalHolding(read) !== undefined);
  };
  const isKnown = (value: Expression): boolean => {
    const e = underAssertions(value);
    if (seen.has(e)) return true;
    seen.add(e);
    if (absentLiteral(e) !== undefined || isCertainlyThere(e, sourceFile)) return true;
    if (isConditionalExpression(e)) return isKnown(e.whenTrue) && isKnown(e.whenFalse);
    if (isBinaryExpression(e))
      return (
        e.operatorToken.kind === SyntaxKind.QuestionQuestionToken &&
        isKnown(e.left) &&
        isKnown(e.right)
      );
    if (isIdentifier(e) || isMemberPath(e)) {
      if (!holdsAFlag(e)) return false;
      const narrowing = narrowingAt(sourceFile, e);
      if (typeof narrowing !== 'object') return true;
      return narrowing.sources.every((source) => source === null || isKnown(source));
    }
    let at = e;
    while (isPropertyAccessExpression(at) || isElementAccessExpression(at)) {
      if (at.questionDotToken !== undefined) return true;
      at = underAssertions(at.expression);
    }
    return false;
  };
  return isKnown(node);
}
