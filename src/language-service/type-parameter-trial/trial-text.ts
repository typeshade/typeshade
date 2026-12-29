import type { ProjectedAnnotations } from '../../compiler/ts/source-file/program-types.js';
import type { TypeshadeTextSpan } from '../types.js';
import type { TrialFunction } from './trial-function.js';

export type ProjectedSpans = ProjectedAnnotations | undefined;

export type WrittenPlace =
  | { readonly kind: 'written'; readonly start: number }
  | { readonly kind: 'trial'; readonly trial: TrialFunction };

export class TrialText {
  readonly text: string;
  private readonly trials: readonly TrialFunction[];

  constructor(written: string, trials: readonly TrialFunction[]) {
    this.trials = [...trials].sort((a, b) => a.at - b.at);
    let text = '';
    let from = 0;
    for (const trial of this.trials) {
      text += written.slice(from, trial.at) + trial.text;
      from = trial.at;
    }
    this.text = text + written.slice(from);
  }

  projected(spans: ProjectedSpans): ProjectedSpans {
    return spans && { ...spans, starts: spans.starts.map((at) => this.shifted(at)) };
  }

  shifted(at: number): number {
    return this.trials.reduce(
      (moved, trial) => (trial.at <= at ? moved + trial.text.length : moved),
      at,
    );
  }

  placeOf({ start }: Pick<TypeshadeTextSpan, 'start'>): WrittenPlace {
    let inserted = 0;
    for (const trial of this.trials) {
      const at = trial.at + inserted;
      if (start < at) break;
      if (start < at + trial.text.length) return { kind: 'trial', trial };
      inserted += trial.text.length;
    }
    return { kind: 'written', start: start - inserted };
  }
}
