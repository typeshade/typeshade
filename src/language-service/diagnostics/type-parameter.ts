import type { Node, SourceFile } from 'typescript/ast';
import {
  typeParameterMistakes,
  type TypeParameterMistake,
} from '../../compiler/ts/type-parameters/mistakes.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import type { DiagnosticFilterContext } from './types.js';

const CODES: ReadonlySet<number | string> = new Set([2339, 2313]);

const MISTAKES = new WeakMap<SourceFile, readonly TypeParameterMistake[]>();

function mistakesOf(sourceFile: SourceFile): readonly TypeParameterMistake[] {
  const known = MISTAKES.get(sourceFile) ?? typeParameterMistakes(sourceFile, true);
  MISTAKES.set(sourceFile, known);
  return known;
}

export function sameTypeParameterMistake(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean | undefined {
  const { sourceFile } = context;
  const code = ruleCodeOf(context, diagnostic);
  if (diagnostic.uri !== error.uri || !CODES.has(code)) return undefined;
  const starts = (span: { readonly start: number }, node: Node): boolean =>
    node.getStart(sourceFile) === span.start;
  const mistake = mistakesOf(sourceFile).find(
    (m) => m.code === error.code && starts(error.span, m.at),
  );
  if (mistake === undefined) return error.code === 'TS8002' ? false : undefined;
  return [mistake.at, ...mistake.also].some((node) => starts(diagnostic.span, node));
}
