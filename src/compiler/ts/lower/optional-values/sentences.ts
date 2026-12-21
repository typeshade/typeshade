import { skipParens, isMemberPath } from './bindings.js';
import { ts } from '../../api/index.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText } from '../../context.js';
import { absentRemedyValue, optionalInner, presenceTest } from '../../optional.js';

export function positionPhrase(node: ts.Node, sourceFile: ts.SourceFile): string {
  let at: ts.Node = node;
  while (ts.isParenthesizedExpression(at.parent)) at = at.parent;
  const p = at.parent;
  if (ts.isBinaryExpression(p)) return `"${p.operatorToken.getText(sourceFile)}" takes`;
  if (ts.isPrefixUnaryExpression(p)) return `"${ts.tokenToString(p.operator) ?? ''}" takes`;
  if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
    const i = [...(p.arguments ?? [])].indexOf(at as ts.Expression);
    const callee = ts.isCallExpression(p)
      ? p.expression.getText(sourceFile)
      : p.expression.getText(sourceFile);
    return i >= 0 ? `argument ${String(i + 1)} of "${callee}" takes` : `"${callee}" takes`;
  }
  if (ts.isReturnStatement(p)) return 'the result here is';
  if (ts.isVariableDeclaration(p)) return `"${p.name.getText(sourceFile)}" is declared`;
  if (ts.isPropertyAccessExpression(p) && p.expression === at) return `".${p.name.text}" needs`;
  if (ts.isElementAccessExpression(p) && p.expression === at) return 'an index needs';
  if (ts.isElementAccessExpression(p)) return 'an index is';
  if (ts.isPropertyAssignment(p)) return `the field "${p.name.getText(sourceFile)}" is`;
  if (
    ts.isConditionalExpression(p) ||
    ts.isIfStatement(p) ||
    ts.isWhileStatement(p) ||
    ts.isForStatement(p)
  )
    return 'a condition is';
  return 'this position takes';
}

export function unnarrowedReadSentence(
  node: ts.Node,
  type: ShaderType,
  sourceFile: ts.SourceFile,
): string {
  const inner = optionalInner(type)!;
  const written = node.getText(sourceFile);
  const x = skipParens(node as ts.Expression);
  const zero = absentRemedyValue(inner, authorTypeText);
  const head = `"${written}" is "${authorTypeText(type)}" here, and ${positionPhrase(node, sourceFile)} ${anOf(authorTypeText(inner))}.`;
  if (ts.isElementAccessExpression(x)) {
    return (
      `${head} Take it in a const first, "const x = ${written}; if (${presenceTest('x', type)})", or give ` +
      `the absent case a value, "${written} ?? ${zero}".`
    );
  }
  const name = ts.isIdentifier(x) || isMemberPath(x) ? written : 'it';
  return (
    `${head} Test it first, "if (${presenceTest(name, type)})", or give the absent case a value, ` +
    `"${name} ?? ${zero}".`
  );
}

export const anOf = (t: string): string => (/^[aeiofAEIOF]/.test(t) ? `an ${t}` : `a ${t}`);
