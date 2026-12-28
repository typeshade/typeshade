import type { Node, SourceFile } from 'typescript/ast';
import { typeParameterMistakes } from '../../compiler/ts/type-parameters/mistakes.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { ruleCodeOf } from './rule-code.js';
import type { DiagnosticFilterContext } from './types.js';

const CODES: ReadonlySet<number | string> = new Set([2339, 2313]);

const ARGUMENT_CODES: ReadonlySet<number | string> = new Set([2345, 2769]);

interface Said {
  readonly calls: boolean;
  readonly ranges: readonly (readonly [number, number])[];
  readonly starts: ReadonlySet<number>;
}

const MISTAKES = new WeakMap<SourceFile, ReadonlyMap<string, Said>>();

const keyOf = (code: number | string, start: number): string => `${code} ${start}`;

function mistakesOf(sourceFile: SourceFile): ReadonlyMap<string, Said> {
  const known = MISTAKES.get(sourceFile);
  if (known !== undefined) return known;
  const startOf = (node: Node): number => node.getStart(sourceFile);
  const read = new Map(
    typeParameterMistakes(sourceFile, true).map((m): [string, Said] => [
      keyOf(m.code, startOf(m.at)),
      {
        calls: m.calls.length > 0,
        ranges: m.calls.map(({ call }) => [call.expression.getEnd(), call.getEnd()] as const),
        starts: new Set([m.at, ...m.also].map(startOf)),
      },
    ]),
  );
  MISTAKES.set(sourceFile, read);
  return read;
}

const saidBy = (sourceFile: SourceFile, error: TypeshadeDiagnostic): Said | undefined =>
  mistakesOf(sourceFile).get(keyOf(error.code, error.span.start));

const RANGES = new WeakMap<readonly TypeshadeDiagnostic[], Map<string, Said['ranges']>>();

function argumentRanges(
  sourceFile: SourceFile,
  uri: string,
  compilerErrors: readonly TypeshadeDiagnostic[],
): Said['ranges'] {
  const known = RANGES.get(compilerErrors) ?? new Map<string, Said['ranges']>();
  RANGES.set(compilerErrors, known);
  const ranges =
    known.get(uri) ??
    compilerErrors
      .flatMap((error) => (error.uri === uri ? (saidBy(sourceFile, error)?.ranges ?? []) : []))
      .sort(([a], [b]) => a - b);
  known.set(uri, ranges);
  return ranges;
}

export function repeatsTypeParameterArgument(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  if (!ARGUMENT_CODES.has(ruleCodeOf(context, diagnostic))) return false;
  const { start, length } = diagnostic.span;
  const ranges = argumentRanges(context.sourceFile, diagnostic.uri, compilerErrors);
  let low = 0;
  let high = ranges.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (ranges[middle]![0] <= start) low = middle + 1;
    else high = middle;
  }
  const around = ranges[low - 1];
  return around !== undefined && start + length <= around[1];
}

export function sameTypeParameterMistake(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean | undefined {
  const { sourceFile } = context;
  const code = ruleCodeOf(context, diagnostic);
  if (ARGUMENT_CODES.has(code)) return saidBy(sourceFile, error)?.calls ? false : undefined;
  if (diagnostic.uri !== error.uri || !CODES.has(code)) return undefined;
  const mistake = saidBy(sourceFile, error);
  if (mistake === undefined) return error.code === 'TS8002' ? false : undefined;
  return mistake.starts.has(diagnostic.span.start);
}
