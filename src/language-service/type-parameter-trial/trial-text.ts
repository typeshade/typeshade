import type { ProjectedAnnotations } from '../../compiler/ts/source-file/program-types.js';
import type { TrialFunction } from './trial-function.js';

export type ProjectedSpans = ProjectedAnnotations | undefined;

interface PlacedTrial {
  readonly trial: TrialFunction;
  readonly start: number;
  readonly end: number;
}

export class TrialText {
  readonly text: string;
  private readonly placed: PlacedTrial[] = [];

  constructor(written: string, trials: readonly TrialFunction[]) {
    let text = '';
    let from = 0;
    for (const trial of [...trials].sort((a, b) => a.at - b.at)) {
      text += written.slice(from, trial.at);
      this.placed.push({ trial, start: text.length, end: text.length + trial.text.length });
      text += trial.text;
      from = trial.at;
    }
    this.text = text + written.slice(from);
  }

  projected(spans: ProjectedSpans): ProjectedSpans {
    const shifted = (at: number): number =>
      this.placed.reduce(
        (moved, { trial }) => (trial.at <= at ? moved + trial.text.length : moved),
        at,
      );
    return spans && { ...spans, starts: spans.starts.map(shifted) };
  }

  trialAt(start: number): TrialFunction | undefined {
    return this.placed.find((each) => each.start <= start && start < each.end)?.trial;
  }

  writtenStart(start: number): number | undefined {
    if (this.trialAt(start) !== undefined) return undefined;
    const before = this.placed.filter(({ end }) => end <= start);
    return before.reduce((at, { trial }) => at - trial.text.length, start);
  }
}
