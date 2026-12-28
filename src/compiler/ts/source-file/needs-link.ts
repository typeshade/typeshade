import type { SourceFile } from 'typescript/ast';
import { hasModuleReference } from '../link/module-syntax.js';
import { readHidingDeclarations } from '../type-map/hiding-declarations.js';
import { isLinkedSource } from '../written-context.js';
import type { ProgramOptions } from './program-types.js';

export const needsLink = (sourceFile: SourceFile, options: ProgramOptions): boolean =>
  hasModuleReference(sourceFile) ||
  (options.roots?.length ?? 0) > 0 ||
  (!isLinkedSource(sourceFile) && readHidingDeclarations(sourceFile).length > 0);
