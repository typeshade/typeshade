import type { ModuleDeclaration, Node } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionExpression,
  isModuleDeclaration,
  isSourceFile,
} from 'typescript/ast/is';
import { functionBeside, holdsValues } from '../../declared-name.js';
import { isModule } from '../../type-map/builtin-declarations.js';
import { joinsFiles } from '../../written-context.js';

function canMergeIntoALibraryFunction(namespace: ModuleDeclaration): boolean {
  const home = namespace.parent;
  return isSourceFile(home) && !isModule(home) && !joinsFiles(home);
}

export function declaresNoFunction(declared: Node | undefined): boolean {
  if (declared === undefined) return false;
  if (isModuleDeclaration(declared)) {
    return (
      holdsValues(declared) &&
      !canMergeIntoALibraryFunction(declared) &&
      functionBeside(declared) === undefined
    );
  }
  return (
    isFunctionExpression(declared) || isClassDeclaration(declared) || isEnumDeclaration(declared)
  );
}
