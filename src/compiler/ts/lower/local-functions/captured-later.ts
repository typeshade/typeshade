import type { Node } from 'typescript/ast';
import { isObjectLiteralExpression } from 'typescript/ast/is';
import { functionAround } from '../closures.js';

export const capturedLaterSentence = (written: string, name: string): string =>
  `"${written}" reads "${name}", which is not declared yet where "${written}" is called: ` +
  `a let or a const is not there before its declaration, and TypeScript throws. Call ` +
  `"${written}" after "${name}" is declared.`;

export const ofAnotherFunction = (decl: Node, site: Node): boolean => {
  const owner = functionAround(decl);
  let at = functionAround(site);
  while (at !== undefined && at !== owner && !isObjectLiteralExpression(at.parent))
    at = functionAround(at);
  return at !== owner;
};

export const unheldCaptureSentence = (written: string, name: string): string =>
  `${written} reads "${name}", a variable of another function that the code here does not hold, ` +
  `which is not supported yet: keep "${name}" in a module variable, or make this call outside the ` +
  `object literal.`;

export const unboundCaptureSentence = (
  written: string,
  name: string,
  decl: Node | undefined,
  site: Node,
): string =>
  decl !== undefined && ofAnotherFunction(decl, site)
    ? unheldCaptureSentence(`"${written}"`, name)
    : capturedLaterSentence(written, name);
