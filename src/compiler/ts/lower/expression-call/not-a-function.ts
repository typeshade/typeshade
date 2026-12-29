import type { Identifier, ModuleDeclaration, Node } from 'typescript/ast';
import {
  isBindingElement,
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionExpression,
  isModuleDeclaration,
  isParameterDeclaration,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { LoweringScope } from '../../context.js';
import { functionBeside, holdsValues } from '../../declared-name.js';
import { isModule } from '../../type-map/builtin-declarations.js';
import { functionAround, variableRead } from '../closures.js';
import { declaresFunction } from '../local-functions/declares-function.js';
import { joinsFiles } from '../../written-context.js';

function canMergeIntoALibraryFunction(namespace: ModuleDeclaration): boolean {
  const home = namespace.parent;
  return isSourceFile(home) && !isModule(home) && !joinsFiles(home);
}

function declaresNoFunction(declared: Node): boolean {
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

export function holdsAValue(declared: Node): boolean {
  return (
    (isVariableDeclaration(declared) ||
      isParameterDeclaration(declared) ||
      isBindingElement(declared)) &&
    !declaresFunction(declared)
  );
}

export function namesNoFunction(callee: Identifier, scope: LoweringScope): boolean {
  const declared = variableRead(callee);
  if (declared === undefined) return false;
  if (functionAround(declared) !== undefined && declaresFunction(declared)) return true;
  if (!holdsAValue(declared)) return declaresNoFunction(declared);
  return (
    functionAround(declared) !== undefined ||
    (!scope.isFileGenericFunction(callee.text) &&
      scope.resolveFileCallee(callee.text) === undefined)
  );
}
