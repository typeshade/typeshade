import type { SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../core/ir/nodes.js';
import { askersOf } from '../../compiler/ts/function-askers.js';
import { isRefusedInstance } from '../../compiler/ts/lower/function/instance-said.js';
import type { CompileTsSourceResult, TsCompilerDiagnostic } from '../../compiler/ts/source-file.js';
import type { GenericOwner } from './generic-owners.js';
import type { TrialFunction } from './trial-function.js';
import { TrialText, type ProjectedSpans } from './trial-text.js';

export interface TrialProgram {
  readonly sourceFile: SourceFile;
  readonly fileName: string;
  readonly analysis: CompileTsSourceResult;
  readonly projected: ProjectedSpans;
  readonly analyse: (text: string, projected: ProjectedSpans) => CompileTsSourceResult;
}

interface SourcePlace {
  readonly file: string;
  readonly start: number;
}

export interface TrialOutcome {
  readonly accepted: ReadonlySet<GenericOwner>;
  readonly bodies: ReadonlySet<number>;
}

const keyOf = (diagnostic: TsCompilerDiagnostic, start: number): string =>
  [diagnostic.fileName, start, diagnostic.code, diagnostic.message].join('\0');

const errorsOf = (analysis: CompileTsSourceResult): readonly TsCompilerDiagnostic[] =>
  analysis.diagnostics.filter((diagnostic) => diagnostic.category === 'error');

export const loweredBodies = (
  analysis: CompileTsSourceResult,
  fileName: string,
  startOf: (place: SourcePlace) => number | undefined = ({ start }) => start,
): ReadonlySet<number> =>
  new Set(
    analysis.funcs.flatMap(({ span }) => {
      const start = span?.file === fileName ? startOf(span) : undefined;
      return start === undefined ? [] : [start];
    }),
  );

const holds = (owner: GenericOwner, start: number): boolean =>
  owner.getStart() <= start && start < owner.getEnd();

const writes = ({ span }: FuncDecl, { fileName, start }: TsCompilerDiagnostic): boolean =>
  span?.file === fileName && span.start <= start && start < span.start + span.length;

const siteOf = (error: TsCompilerDiagnostic): SourcePlace => ({
  file: error.fileName,
  start: error.start,
});

export function runTrials(program: TrialProgram, trials: readonly TrialFunction[]): TrialOutcome {
  if (trials.length === 0) return { accepted: new Set(), bodies: new Set() };
  const { fileName } = program;
  const trialText = new TrialText(program.sourceFile.text, trials);
  const analysis = program.analyse(trialText.text, trialText.projected(program.projected));
  const writtenStart = ({ file, start }: SourcePlace): number | undefined =>
    file === fileName ? trialText.writtenStart(start) : start;
  const ownersAt = (place: SourcePlace): readonly GenericOwner[] => {
    if (place.file !== fileName) return [];
    const trial = trialText.trialAt(place.start);
    if (trial !== undefined) return [trial.owner];
    const start = writtenStart(place)!;
    return trials.flatMap(({ owner }) => (holds(owner, start) ? [owner] : []));
  };
  const ownersThatAsk = (func: FuncDecl, seen = new Set<FuncDecl>()): readonly GenericOwner[] => {
    if (seen.has(func)) return [];
    seen.add(func);
    const around = func.span === undefined ? [] : ownersAt(func.span);
    if (around.length > 0) return around;
    return askersOf(func).flatMap((asker) => ownersThatAsk(asker, seen));
  };
  const isKnown = (error: TsCompilerDiagnostic): boolean => {
    const start = writtenStart(siteOf(error));
    return start !== undefined && known.has(keyOf(error, start));
  };

  const known = new Set(errorsOf(program.analysis).map((error) => keyOf(error, error.start)));
  const refused = new Set<GenericOwner>();
  const refusedFor = (owners: readonly GenericOwner[]): boolean => {
    for (const owner of owners) refused.add(owner);
    return owners.length > 0;
  };
  const instances = analysis.funcs
    .filter(isRefusedInstance)
    .filter((instance) => refusedFor(ownersThatAsk(instance)));
  const hasStray = errorsOf(analysis)
    .filter((error) => !isKnown(error))
    .filter((error) => !refusedFor(ownersAt(siteOf(error))))
    .some((error) => !instances.some((instance) => writes(instance, error)));
  const judged = hasStray ? [] : trials.map(({ owner }) => owner);
  return {
    accepted: new Set(judged.filter((owner) => !refused.has(owner))),
    bodies: loweredBodies(analysis, fileName, writtenStart),
  };
}
