import type { Identifier, Node } from 'typescript/ast';
import { isFunctionDeclaration, isIdentifier } from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import type { DiagnosticFilterContext } from './types.js';

const IMPLEMENTATION_NAME = 2389;

const NEEDS_A_BODY = (name: string): string => `Function "${name}" needs a body.`;

function signatureBefore(context: DiagnosticFilterContext, name: Identifier): string | undefined {
  const { statements } = context.sourceFile;
  const at = statements.findIndex((st) => st === name.parent);
  const isApart = statements.some(
    (st, i) => i !== at && isFunctionDeclaration(st) && st.name?.text === name.text,
  );
  if (isApart) return undefined;
  const before = statements[at - 1];
  return at > 0 && before !== undefined && isFunctionDeclaration(before)
    ? before.name?.text
    : undefined;
}

type Said = (name: string) => string;

const SUPPLIED: Said = (name) => `"${name}" is supplied by the host`;
const DUPLICATE: Said = (name) => `Duplicate function "${name}".`;
const SECOND_SIGNATURE: Said = (name) => `Host function "${name}" has a second signature`;
const TWICE_GLOBAL: Said = (name) => `Duplicate global "${name}".`;
const SECOND_TYPE: Said = (name) => `Host global "${name}" is declared with a second type`;
const BOTH_KINDS: Said = (name) => `"${name}" is declared as a function and as a global`;
const OVERLOADS: readonly Said[] = [SUPPLIED, DUPLICATE, SECOND_SIGNATURE];

const SAID_BY: ReadonlyMap<number, readonly Said[]> = new Map([
  [2300, [SUPPLIED, BOTH_KINDS, (name) => `Duplicate parameter "${name}" in this scope.`]],
  [2339, [(name) => `"${name}" is declared with "declare" inside a namespace`]],
  [2383, OVERLOADS],
  [2384, OVERLOADS],
  [2394, OVERLOADS],
  [2395, [SUPPLIED]],
  [2440, [SUPPLIED]],
  [2451, [SUPPLIED, TWICE_GLOBAL, SECOND_TYPE]],
  [2567, [SUPPLIED]],
  [2813, [SUPPLIED]],
  [2814, [SUPPLIED]],
]);

const OPTIONAL_FIRST = 1016;

function optionalHostParameter(name: Node, errors: readonly TypeshadeDiagnostic[]): boolean {
  const declaration = name.parent.parent;
  if (declaration === undefined || !isFunctionDeclaration(declaration)) return false;
  const start = `Host function "${declaration.name?.text ?? ''}" has an optional parameter`;
  return errors.some((e) => e.message.startsWith(start));
}

export function repeatsHostRefusal(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const code = Number(ruleCodeOf(context, diagnostic));
  const said = SAID_BY.get(code);
  if (said === undefined && code !== IMPLEMENTATION_NAME && code !== OPTIONAL_FIRST) return false;
  const name = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  if (!isIdentifier(name)) return false;
  if (code === OPTIONAL_FIRST) return optionalHostParameter(name, compilerErrors);
  const declared = said === undefined ? signatureBefore(context, name) : name.text;
  if (declared === undefined) return false;
  const starts = (said ?? [NEEDS_A_BODY]).map((text) => text(declared));
  return compilerErrors.some((e) => starts.some((start) => e.message.startsWith(start)));
}
