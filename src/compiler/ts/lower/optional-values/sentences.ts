import { skipParens, isMemberPath } from './bindings.js';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isForStatement,
  isIdentifier,
  isIfStatement,
  isNewExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isReturnStatement,
  isVariableDeclaration,
  isWhileStatement,
} from 'typescript/ast/is';
import { tokenToString } from 'typescript/ast/scanner';
import type { ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText } from '../../context.js';
import { absentRemedyValue, optionalInner, presenceTest } from '../../optional.js';

export function positionPhrase(node: Node, sourceFile: SourceFile): string {
  let at: Node = node;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const p = at.parent;
  if (isBinaryExpression(p)) return `"${p.operatorToken.getText(sourceFile)}" takes`;
  if (isPrefixUnaryExpression(p)) return `"${tokenToString(p.operator) ?? ''}" takes`;
  if (isCallExpression(p) || isNewExpression(p)) {
    const i = [...(p.arguments ?? [])].indexOf(at as Expression);
    const callee = isCallExpression(p)
      ? p.expression.getText(sourceFile)
      : p.expression.getText(sourceFile);
    return i >= 0 ? `argument ${String(i + 1)} of "${callee}" takes` : `"${callee}" takes`;
  }
  if (isReturnStatement(p)) return 'the result here is';
  if (isVariableDeclaration(p)) return `"${p.name.getText(sourceFile)}" is declared`;
  if (isPropertyAccessExpression(p) && p.expression === at) return `".${p.name.text}" needs`;
  if (isElementAccessExpression(p) && p.expression === at) return 'an index needs';
  if (isElementAccessExpression(p)) return 'an index is';
  if (isPropertyAssignment(p)) return `the field "${p.name.getText(sourceFile)}" is`;
  if (isConditionalExpression(p) || isIfStatement(p) || isWhileStatement(p) || isForStatement(p))
    return 'a condition is';
  return 'this position takes';
}

export function unnarrowedReadSentence(
  node: Node,
  type: ShaderType,
  sourceFile: SourceFile,
): string {
  const inner = optionalInner(type)!;
  const written = node.getText(sourceFile);
  const x = skipParens(node as Expression);
  const zero = absentRemedyValue(inner, authorTypeText);
  const head = `"${written}" is "${authorTypeText(type)}" here, and ${positionPhrase(node, sourceFile)} ${anOf(authorTypeText(inner))}.`;
  if (isElementAccessExpression(x)) {
    return (
      `${head} Take it in a const first, "const x = ${written}; if (${presenceTest('x', type)})", or give ` +
      `the absent case a value, "${written} ?? ${zero}".`
    );
  }
  const name = isIdentifier(x) || isMemberPath(x) ? written : 'it';
  return (
    `${head} Test it first, "if (${presenceTest(name, type)})", or give the absent case a value, ` +
    `"${name} ?? ${zero}".`
  );
}

export function absentCallSentence(
  callee: Expression,
  type: ShaderType,
  sourceFile: SourceFile,
): string {
  const written = callee.getText(sourceFile);
  const x = skipParens(callee);
  const isTestable = isIdentifier(x) || isMemberPath(x);
  const test = `if (${presenceTest(isTestable ? written : 'f', type)})`;
  const remedy = isTestable
    ? `Test it first, "${test}", and call it there.`
    : `Take it in a const first, "const f = ${written}; ${test}", and call it there.`;
  return `"${written}" is "${authorTypeText(type)}" here, and a call needs a function. ${remedy}`;
}

export const anOf = (t: string): string => (/^[aeiofAEIOF]/.test(t) ? `an ${t}` : `a ${t}`);
