import type { SourceFile } from 'typescript/ast';
import { exportedConstantNames } from '../abstract-const/exported.js';
import { withSourceUnit } from '../program/compile-unit.js';
import type { DivisionEditCheck } from '../remedies/contracts.js';
import type { HostedCompile, ProgramOptions } from './program-types.js';

export function divisionEditCheck(
  sourceFile: SourceFile,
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
      }).result.diagnostics.filter((d) => d.category === 'error'),
    );
}
