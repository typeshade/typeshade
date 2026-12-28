import type { SourceFile } from 'typescript/ast';
import { markProjectedAnnotations } from '../abstract-const.js';
import { markExportedConstants } from '../abstract-const/exported.js';
import { forgetCells } from '../function-values/cells/registry.js';
import { forgetRequests } from '../function-values/cells/requests.js';
import { forgetOptionalHelpers } from '../optional/helpers.js';
import type { SourceUnit } from '../program/compile-unit.js';
import { withTypeQueries } from '../type-map/type-queries.js';
import { inTypeNameRun } from '../type-names/run-table.js';
import type { ProgramOptions } from './program-types.js';
import { forgetRunState } from './run-state.js';

export function beginSourceRun(sourceFile: SourceFile, options: ProgramOptions): void {
  forgetRunState(sourceFile);
  forgetCells();
  forgetRequests();
  forgetOptionalHelpers();
  const projection = options.projection;
  markProjectedAnnotations(sourceFile, projection?.starts, projection?.lengths);
  markExportedConstants(sourceFile, options.exportedConstants ?? new Set());
}

export const inUnitRun = <T>(unit: SourceUnit, compile: () => T): T =>
  inTypeNameRun(() => withTypeQueries(unit, compile));

const lastRuns = new WeakMap<SourceFile, object>();

export function endSourceRun(sourceFile: SourceFile, result: object): void {
  lastRuns.set(sourceFile, result);
}

export const lastRunOf = (sourceFile: SourceFile): object | undefined => lastRuns.get(sourceFile);
