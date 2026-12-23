import type { Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isImportSpecifier,
  isNamespaceImport,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { identifiersIn } from '../../compiler/ts/link/identifiers.js';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { functionOf, readsPlainValue } from './plain-cause.js';
import { ruleCodeOf } from './rule-code.js';
import { spanOfNode, within } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

const VALUE_CODES: ReadonlySet<number> = new Set([
  2322, 2339, 2345, 2349, 2351, 2503, 2540, 2554, 2588, 2632, 2693, 2749, 2769, 7053,
]);

export function statedAt(context: DiagnosticFilterContext, diagnostic: TypeshadeDiagnostic): Node {
  const start = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  const owner = functionOf(start);
  for (let node = start; node.parent !== undefined; node = node.parent) {
    if (functionOf(node) !== owner) break;
    if (isReturnStatement(node) || isVariableDeclaration(node) || isBinaryExpression(node)) {
      return node;
    }
  }
  return start;
}

function refusedImportName(node: Node): string | undefined {
  const binding = node.parent;
  const bound = isImportSpecifier(binding) || isNamespaceImport(binding);
  return bound && isIdentifier(node) ? binding.name.text : undefined;
}

export function repeatsPlainValueRefusal(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  errors: readonly TypeshadeDiagnostic[],
): boolean {
  const code = ruleCodeOf(context, diagnostic);
  if (typeof code !== 'number' || !VALUE_CODES.has(code)) return false;
  const stated = statedAt(context, diagnostic);
  const covered = spanOfNode(stated, context.sourceFile);
  const owner = functionOf(stated);
  const read = new Set(
    identifiersIn(stated)
      .filter((id) => functionOf(id) === owner)
      .map((id) => id.text),
  );
  return errors.some((error) => {
    if (error.code !== TS_CODES.IMPORT || error.uri !== diagnostic.uri) return false;
    const node = nodeAtPosition(context.sourceFile, error.span.start);
    if (!readsPlainValue(context, node)) return false;
    const name = refusedImportName(node);
    if (name !== undefined) return read.has(name) || within(error.span, diagnostic.span);
    if (functionOf(node) !== owner) return false;
    const same = within(error.span, covered) || within(error.span, diagnostic.span);
    return same || within(diagnostic.span, error.span);
  });
}
