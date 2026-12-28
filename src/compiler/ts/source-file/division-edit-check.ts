import { exportedConstantNames } from '../abstract-const/exported.js';
import { withSourceUnit } from '../program/compile-unit.js';
import type { ParsedSource } from '../program/compile-unit.js';
import type { DivisionEditCheck } from '../remedies/contracts.js';
import type { HostedCompile, ProgramOptions } from './program-types.js';

export function editCheckOf(
  { sourceFile }: ParsedSource,
  { numbering }: ProgramOptions,
  compile: (source: string, options: ProgramOptions) => HostedCompile,
): DivisionEditCheck {
  const exportedConstants = exportedConstantNames(sourceFile);
  return (text, starts) =>
    withSourceUnit(sourceFile.fileName, text, (edited) =>
      compile(text, {
        unit: edited,
        emit: false,
        projection: starts === undefined ? undefined : { starts },
        exportedConstants,
        numbering,
      }).result.diagnostics.filter((d) => d.category === 'error'),
    );
}
