import { isIdentifier } from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import type { DiagnosticFilterContext } from './types.js';

const SAID_BY: ReadonlyMap<number, (name: string) => string> = new Map([
  [2300, (name) => `"${name}" is supplied by the host`],
  [2451, (name) => `"${name}" is supplied by the host`],
  [2813, (name) => `"${name}" is supplied by the host`],
  [2814, (name) => `"${name}" is supplied by the host`],
  [2384, (name) => `Duplicate function "${name}".`],
  [2391, (name) => `Function "${name}" needs a body.`],
]);

export function repeatsHostRefusal(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const said = SAID_BY.get(Number(ruleCodeOf(context, diagnostic)));
  if (said === undefined) return false;
  const name = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  if (!isIdentifier(name)) return false;
  return compilerErrors.some((e) => e.message.startsWith(said(name.text)));
}
