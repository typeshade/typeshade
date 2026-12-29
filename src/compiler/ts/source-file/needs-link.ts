import type { SourceFile } from 'typescript/ast';
import { apartMembers } from '../link/apart/apart-members.js';
import { hasModuleReference } from '../link/module-syntax.js';
import { hidingDeclarations } from '../type-map/hiding-declarations.js';
import { hasPatternToExpand } from '../patterns/expanded-text.js';
import { isLinkedSource } from '../written-context.js';
import type { ProgramOptions } from './program-types.js';

export const needsLink = (sourceFile: SourceFile, options: ProgramOptions): boolean =>
  hasModuleReference(sourceFile) ||
  (options.roots?.length ?? 0) > 0 ||
  (options.byParts?.size ?? 0) > 0 ||
  (!isLinkedSource(sourceFile) &&
    (hidingDeclarations(sourceFile).length > 0 ||
      apartMembers(sourceFile).members.length > 0 ||
      hasPatternToExpand(sourceFile)));
