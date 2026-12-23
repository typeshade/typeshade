import { forgetFunctionValueSlots } from '../function-values/registry.js';
import type { SourceFile } from 'typescript/ast';
import { markProjectedAnnotations } from '../abstract-const.js';
import { markExportedConstants } from '../abstract-const/exported.js';
import { forgetCells } from '../function-values/cells/registry.js';
import { forgetRequests } from '../function-values/cells/requests.js';
import type { ProgramOptions } from './program-types.js';
import { forgetRunState } from './run-state.js';

export function beginSourceRun(sourceFile: SourceFile, options: ProgramOptions): void {
  forgetRunState(sourceFile);
  forgetCells();
  forgetRequests();
  forgetFunctionValueSlots();
  const projection = options.projection;
  markProjectedAnnotations(sourceFile, projection?.starts, projection?.lengths);
  markExportedConstants(sourceFile, options.exportedConstants ?? new Set());
}

const lastRuns = new WeakMap<SourceFile, object>();

export function endSourceRun(sourceFile: SourceFile, result: object): void {
  lastRuns.set(sourceFile, result);
}

export const lastRunOf = (sourceFile: SourceFile): object | undefined => lastRuns.get(sourceFile);
