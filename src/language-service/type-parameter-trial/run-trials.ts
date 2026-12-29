import type { SourceFile } from 'typescript/ast';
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
  startOf: (span: { readonly start: number }) => number | undefined = ({ start }) => start,
): ReadonlySet<number> =>
  new Set(
    analysis.funcs.flatMap(({ span }) => {
      const start = span?.file === fileName ? startOf(span) : undefined;
      return start === undefined ? [] : [start];
    }),
  );

const holds = (owner: GenericOwner, start: number): boolean =>
  owner.getStart() <= start && start < owner.getEnd();

function runTogether(
  program: TrialProgram,
  trials: readonly TrialFunction[],
): TrialOutcome & { readonly strayed: boolean } {
  const trialText = new TrialText(program.sourceFile.text, trials);
  const analysis = program.analyse(trialText.text, trialText.projected(program.projected));
  const known = new Set(errorsOf(program.analysis).map((error) => keyOf(error, error.start)));
  const refused = new Set<GenericOwner>();
  let strayed = false;
  for (const error of errorsOf(analysis)) {
    const own = error.fileName === program.fileName;
    const place = own
      ? trialText.placeOf(error)
      : ({ kind: 'written', start: error.start } as const);
    if (place.kind === 'trial') {
      refused.add(place.trial.owner);
      continue;
    }
    if (known.has(keyOf(error, place.start))) continue;
    const around = own ? trials.filter(({ owner }) => holds(owner, place.start)) : [];
    for (const { owner } of around) refused.add(owner);
    strayed ||= around.length === 0;
  }
  const bodies = loweredBodies(analysis, program.fileName, (span) => {
    const place = trialText.placeOf(span);
    return place.kind === 'written' ? place.start : undefined;
  });
  const accepted = trials.map(({ owner }) => owner).filter((owner) => !refused.has(owner));
  return { accepted: new Set(accepted), bodies, strayed };
}

function groupsOf(trials: readonly TrialFunction[]): TrialFunction[][] {
  const groups: TrialFunction[][] = [];
  for (const trial of [...trials].sort((a, b) => a.owner.getStart() - b.owner.getStart())) {
    const last = groups[groups.length - 1];
    if (last !== undefined && holds(last[0]!.owner, trial.owner.getStart())) last.push(trial);
    else groups.push([trial]);
  }
  return groups;
}

function outcomesOf(program: TrialProgram, groups: readonly TrialFunction[][]): TrialOutcome[] {
  if (groups.length === 0) return [];
  const outcome = runTogether(program, groups.flat());
  if (!outcome.strayed) return [outcome];
  if (groups.length === 1) return [];
  const half = groups.length >> 1;
  return [
    ...outcomesOf(program, groups.slice(0, half)),
    ...outcomesOf(program, groups.slice(half)),
  ];
}

export function runTrials(program: TrialProgram, trials: readonly TrialFunction[]): TrialOutcome {
  const outcomes = outcomesOf(program, groupsOf(trials));
  return {
    accepted: new Set(outcomes.flatMap(({ accepted }) => [...accepted])),
    bodies: new Set(outcomes.flatMap(({ bodies }) => [...bodies])),
  };
}
