import { ts } from '../../compiler/ts/api/index.js';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { binaryExpressionSpanning } from './gpu-brand.js';
import type { DiagnosticFilterContext } from './types.js';
import { assignedExpressionAt, argumentAt, calleeCallAt } from './call-sites.js';
import { ruleCodeOf } from './rule-code.js';

export function subjectOf(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
): ts.Expression | undefined {
  switch (ruleCodeOf(diagnostic.code)) {
    case 2322:
      return assignedExpressionAt(context, diagnostic.span);
    case 2345:
    case 2769:
      return (
        argumentAt(context, diagnostic.span)?.argument ?? calleeCallAt(context, diagnostic.span)
      );
    case 2365:
    case 2367:
      return binaryExpressionSpanning(context, diagnostic.span);
    case 2339:
    case 2551: {
      let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.span.start);
      while (node !== undefined && !ts.isPropertyAccessExpression(node)) node = node.parent;
      return node !== undefined && node.name.getStart(context.sourceFile) === diagnostic.span.start
        ? node.expression
        : undefined;
    }
    case 7053: {
      let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.span.start);
      while (node !== undefined && !ts.isElementAccessExpression(node)) node = node.parent;
      return node !== undefined && node.getStart(context.sourceFile) === diagnostic.span.start
        ? node.expression
        : undefined;
    }
    default:
      return undefined;
  }
}
