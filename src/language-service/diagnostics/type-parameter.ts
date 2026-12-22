import type ts from 'typescript';
import { typeParameterMistakes } from '../../compiler/ts/type-parameters/mistakes.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import type { DiagnosticFilterContext } from './types.js';

const CODES: ReadonlySet<number | string> = new Set([2339, 2313]);

export function sameTypeParameterMistake(
  { sourceFile }: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean | undefined {
  const code = ruleCodeOf(diagnostic.code);
  if (diagnostic.uri !== error.uri || !CODES.has(code)) return undefined;
  const starts = (span: { readonly start: number }, node: ts.Node): boolean =>
    node.getStart(sourceFile) === span.start;
  const mistake = typeParameterMistakes(sourceFile).find(
    (m) => m.code === error.code && starts(error.span, m.at),
  );
  if (mistake === undefined) return error.code === 'TS8002' ? false : undefined;
  return [mistake.at, ...mistake.also].some((node) => starts(diagnostic.span, node));
}
