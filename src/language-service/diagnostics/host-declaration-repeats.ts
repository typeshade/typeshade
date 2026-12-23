import type { Node } from 'typescript/ast';
import { isFunctionDeclaration, isIdentifier } from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import type { DiagnosticFilterContext } from './types.js';

const IMPLEMENTATION_NAME = 2389;

const NEEDS_A_BODY = (name: string): string => `Function "${name}" needs a body.`;

function signatureBefore(context: DiagnosticFilterContext, name: Node): string | undefined {
  const { statements } = context.sourceFile;
  const at = statements.findIndex((st) => st === name.parent);
  const before = statements[at - 1];
  return at > 0 && before !== undefined && isFunctionDeclaration(before)
    ? before.name?.text
    : undefined;
}

const SAID_BY: ReadonlyMap<number, (name: string) => string> = new Map([
  [2300, (name) => `"${name}" is supplied by the host`],
  [2451, (name) => `"${name}" is supplied by the host`],
  [2813, (name) => `"${name}" is supplied by the host`],
  [2814, (name) => `"${name}" is supplied by the host`],
  [2384, (name) => `Duplicate function "${name}".`],
  [2391, NEEDS_A_BODY],
]);

export function repeatsHostRefusal(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const code = Number(ruleCodeOf(context, diagnostic));
  const said = SAID_BY.get(code);
  if (said === undefined && code !== IMPLEMENTATION_NAME) return false;
  const name = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  if (!isIdentifier(name)) return false;
  const declared = said === undefined ? signatureBefore(context, name) : name.text;
  if (declared === undefined) return false;
  const start = (said ?? NEEDS_A_BODY)(declared);
  return compilerErrors.some((e) => e.message.startsWith(start));
}
