// Implements: Rule 4.2 (docs/language-design.md; traced in reqs/).

import type { Node } from 'typescript/ast';
import { isClassDeclaration, isInterfaceDeclaration } from 'typescript/ast/is';
import type { TypeNames } from './builtin-declarations.js';
import {
  additionVerdict,
  EMPTY_LIBRARY_INTERFACES,
  isDeclaredByLibrary,
  VECTOR_NAME,
} from './library-addition.js';

export const libraryCollisionStart = (name: string): string =>
  `"${name}" is a type of the library, and a file with no "import" or "export" `;

const MODULE_EDIT = 'write "export {};" to make this file a module of its own.';

export const redeclaredLibraryTypeSentence = (name: string): string =>
  `${libraryCollisionStart(name)}shares its names. Give this declaration another name, or ${MODULE_EDIT}`;

export const addedLibraryTypeSentence = (name: string, reason: string): string =>
  `${libraryCollisionStart(name)}adds this interface to it. ${reason} Give the interface another ` +
  `name, or ${MODULE_EDIT}`;

export const mergedLibraryClassSentence = (name: string): string =>
  `${libraryCollisionStart(name)}merges this class into it. The library's "${name}" is not a ` +
  `struct. Give the class another name, or ${MODULE_EDIT}`;

const HAS_MEMBERS: ReadonlySet<string> = new Set(['Console', 'MathObject', 'SymbolConstructor']);

export function scriptRefusalOf(
  declaration: Node,
  name: string,
  names: TypeNames,
): string | undefined {
  if (!isDeclaredByLibrary(name)) return undefined;
  const empty = EMPTY_LIBRARY_INTERFACES.has(name);
  if (isClassDeclaration(declaration)) {
    if (empty && declaration.typeParameters === undefined) return undefined;
    if (HAS_MEMBERS.has(name)) return mergedLibraryClassSentence(name);
  }
  if (!isInterfaceDeclaration(declaration)) return redeclaredLibraryTypeSentence(name);
  if (!empty && !VECTOR_NAME.test(name) && !HAS_MEMBERS.has(name))
    return redeclaredLibraryTypeSentence(name);
  if ((declaration.typeParameters?.length ?? 0) > 0)
    return addedLibraryTypeSentence(name, `"${name}" takes no type parameter.`);
  if (empty) return undefined;
  const { reason } = additionVerdict(name, declaration, names);
  return reason === undefined ? undefined : addedLibraryTypeSentence(name, reason);
}
