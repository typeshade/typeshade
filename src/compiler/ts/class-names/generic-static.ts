// Implements: Rule 8.13 (docs/language-design.md; traced in reqs/).
import type { PropertyAccessExpression } from 'typescript/ast';
import { isClassDeclaration, isIdentifier } from 'typescript/ast/is';
import { declarationOf } from '../lower/closures.js';
import { staticBodies } from './static-chain.js';
import { nearestIn } from './static-member.js';

export function genericStaticSentence(access: PropertyAccessExpression): string | undefined {
  const { expression: on, name } = access;
  const cls = isIdentifier(on) ? declarationOf(on) : undefined;
  if (cls === undefined || !isClassDeclaration(cls) || cls.typeParameters === undefined) {
    return undefined;
  }
  if (nearestIn(staticBodies(cls), name.text) === undefined) return undefined;
  return (
    `"${access.getText()}" is a static of a class with type parameters, and reading it through ` +
    `"${on.getText()}" is not supported yet here. Declare "${name.text}" in a class with no type ` +
    `parameters, and read it there.`
  );
}
