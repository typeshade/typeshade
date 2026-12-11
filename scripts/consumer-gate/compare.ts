import { RATCHETED_OPTIONS, type FailingFiles, type RatchetedOption, type Setting } from './run.js';

export type Baseline = Record<RatchetedOption, readonly string[]>;

export function failuresOf(
  measured: Record<Setting, FailingFiles>,
  baseline: Baseline,
  checkStale = true,
): string[] {
  const failures: string[] = [];
  for (const file of Object.keys(measured.strict)) {
    failures.push(`${file}: errors under strict, verbatimModuleSyntax and isolatedModules`);
  }
  for (const option of RATCHETED_OPTIONS) {
    const failing = new Set(Object.keys(measured[option]));
    const listed = new Set(baseline[option]);
    for (const file of failing) {
      if (!listed.has(file))
        failures.push(`${file}: new errors under ${option}; it is not in the baseline`);
    }
    for (const file of checkStale ? listed : []) {
      if (!failing.has(file))
        failures.push(`${file}: no errors under ${option}; remove it from the baseline`);
    }
  }
  return failures;
}

export function baselineOf(measured: Record<Setting, FailingFiles>): Baseline {
  const baseline = {} as Record<RatchetedOption, readonly string[]>;
  for (const option of RATCHETED_OPTIONS) baseline[option] = Object.keys(measured[option]).sort();
  return baseline;
}

export function totalOf(baseline: Baseline): number {
  return RATCHETED_OPTIONS.reduce((sum, option) => sum + baseline[option].length, 0);
}
