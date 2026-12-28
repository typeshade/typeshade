import type { Node } from 'typescript/ast';
import { isIdentifier, isParameterDeclaration } from 'typescript/ast/is';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import { spanEnd, spanOfNode } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

const PATTERN_CODES: ReadonlySet<number> = new Set([7031, 2463, 1187]);

const REFUSALS: ReadonlySet<string> = new Set([TS_CODES.UNKNOWN_TYPE, TS_CODES.FUNCTION_SHAPE]);

export function repeatsPatternRefusal(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  if (!PATTERN_CODES.has(Number(ruleCodeOf(context, diagnostic)))) return false;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  while (node !== undefined && !isParameterDeclaration(node)) node = node.parent;
  if (node === undefined || isIdentifier(node.name)) return false;
  const span = spanOfNode(node, context.sourceFile);
  return compilerErrors.some(
    (e) =>
      e.uri === diagnostic.uri &&
      REFUSALS.has(String(e.code)) &&
      e.span.start >= span.start &&
      spanEnd(e.span) <= spanEnd(span),
  );
}
