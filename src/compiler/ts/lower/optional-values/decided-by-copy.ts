// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Expression, Node, SourceFile, TypeNode } from 'typescript/ast';
import { isIdentifier, isParameterDeclaration, isVariableDeclaration } from 'typescript/ast/is';
import { Reader } from '../../source-types.js';
import { typeParametersAround } from '../local-functions/type-growth.js';
import { skipParens } from './bindings.js';

const namesOneOf = (type: Node, names: ReadonlySet<string>): boolean =>
  (isIdentifier(type) && names.has(type.text)) ||
  type.forEachChild((c) => namesOneOf(c, names) || undefined) === true;

export function isTypedByTheCopy(node: Expression, sourceFile: SourceFile): boolean {
  const name = skipParens(node);
  if (!isIdentifier(name)) return false;
  const parameters = typeParametersAround(name);
  if (parameters.size === 0) return false;
  const declared = new Reader(sourceFile).declOf(name.text, name);
  if (declared === undefined) return false;
  if (!isVariableDeclaration(declared) && !isParameterDeclaration(declared)) return false;
  const type: TypeNode | undefined = declared.type;
  if (type !== undefined) return namesOneOf(type, parameters);
  return isVariableDeclaration(declared);
}
