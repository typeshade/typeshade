import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import { isBinaryExpression, isIdentifier, isVariableDeclaration } from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { readsPlainValue } from './plain-cause.js';
import { statedAt } from './plain-value-repeats.js';
import { ruleCodeOf } from './rule-code.js';
import { spanOfNode, within } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

const COMPARISON = 2367;
const NOT_ASSIGNABLE = 2322;
const POSSIBLY_UNDEFINED: ReadonlySet<number> = new Set([2532, 18048]);

function assignsInferred(context: DiagnosticFilterContext, target: Node): boolean {
  if (!isIdentifier(target)) return false;
  const declaration = context.checker?.getSymbolAtLocation(target)?.declarations[0]?.resolve();
  return (
    declaration !== undefined &&
    isVariableDeclaration(declaration) &&
    declaration.type === undefined &&
    readsPlainValue(context, declaration)
  );
}

function caused(context: DiagnosticFilterContext, code: number, node: Node): boolean {
  if (code === NOT_ASSIGNABLE) {
    const parent = node.parent;
    const assigned =
      isBinaryExpression(parent) &&
      parent.left === node &&
      parent.operatorToken.kind === SyntaxKind.EqualsToken;
    return assigned && assignsInferred(context, node);
  }
  if (code === COMPARISON) {
    for (let at = node; at.parent !== undefined; at = at.parent) {
      if (!isBinaryExpression(at)) continue;
      return readsPlainValue(context, at.left) || readsPlainValue(context, at.right);
    }
    return false;
  }
  return readsPlainValue(context, node);
}

export function isPlainLiteralType(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  errors: readonly TypeshadeDiagnostic[],
): boolean {
  const code = ruleCodeOf(context, diagnostic);
  if (typeof code !== 'number') return false;
  if (code !== COMPARISON && code !== NOT_ASSIGNABLE && !POSSIBLY_UNDEFINED.has(code)) return false;
  const covered = spanOfNode(statedAt(context, diagnostic), context.sourceFile);
  if (errors.some((e) => e.uri === diagnostic.uri && within(e.span, covered))) return false;
  return caused(context, code, nodeAtPosition(context.sourceFile, diagnostic.span.start));
}
