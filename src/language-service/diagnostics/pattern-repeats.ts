import type { Node } from 'typescript/ast';
import { isIdentifier, isParameterDeclaration, isVariableDeclaration } from 'typescript/ast/is';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import { spanEnd, spanOfNode } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

type Repeats = ReadonlyMap<number, ReadonlySet<string>>;

const PARAMETER_REFUSALS: ReadonlySet<string> = new Set([
  TS_CODES.UNKNOWN_TYPE,
  TS_CODES.FUNCTION_SHAPE,
]);

const OF_PARAMETER: Repeats = new Map(
  [7031, 2463, 1187].map((code) => [code, PARAMETER_REFUSALS] as const),
);

const NO_MEMBER: ReadonlySet<string> = new Set([TS_CODES.UNKNOWN_NAME, TS_CODES.IMPORT]);
const NO_LIST: ReadonlySet<string> = new Set([
  TS_CODES.UNSUPPORTED,
  TS_CODES.TOP_LEVEL,
  TS_CODES.UNKNOWN_NAME,
]);
const NO_SOURCE: ReadonlySet<string> = new Set([TS_CODES.UNSUPPORTED, TS_CODES.TOP_LEVEL]);

const OF_VARIABLE: Repeats = new Map([
  [2339, NO_MEMBER],
  [2551, NO_MEMBER],
  [2353, new Set([...NO_MEMBER, TS_CODES.TOP_LEVEL])],
  [2448, NO_MEMBER],
  [7022, NO_MEMBER],
  [2461, NO_LIST],
  [1182, NO_SOURCE],
  [7031, NO_SOURCE],
  [2493, new Set([TS_CODES.ARITY_MISMATCH])],
]);

export function repeatsPatternRefusal(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const code = Number(ruleCodeOf(context, diagnostic));
  if (!OF_PARAMETER.has(code) && !OF_VARIABLE.has(code)) return false;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  while (node !== undefined && !isParameterDeclaration(node) && !isVariableDeclaration(node))
    node = node.parent;
  if (node === undefined || isIdentifier(node.name)) return false;
  const refusals = (isParameterDeclaration(node) ? OF_PARAMETER : OF_VARIABLE).get(code);
  const span = spanOfNode(node, context.sourceFile);
  return compilerErrors.some(
    (e) =>
      e.uri === diagnostic.uri &&
      refusals?.has(String(e.code)) === true &&
      e.span.start >= span.start &&
      spanEnd(e.span) <= spanEnd(span),
  );
}
