import type { SourceFile } from 'typescript/ast';
import { markProjectedAnnotations } from '../abstract-const.js';
import { forgetRefusals } from '../semantic/refused-nodes.js';
import type { ProjectedAnnotations } from './program-types.js';

export function beginSourceRun(
  sourceFile: SourceFile,
  projection: ProjectedAnnotations | undefined,
): void {
  forgetRefusals(sourceFile);
  if (projection !== undefined)
    markProjectedAnnotations(sourceFile, projection.starts, projection.lengths);
}
