// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Node, PropertyDeclaration, SourceFile } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isClassDeclaration,
  isIdentifier,
  isModuleDeclaration,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyDeclaration,
} from 'typescript/ast/is';
import { classNamed, staticBodies } from '../class-names/static-chain.js';
import { nearestIn } from '../class-names/static-member.js';
import { namespaceMemberOf } from '../file-function.js';
import { isUse } from '../link/identifiers.js';
import { declarationOf } from '../lower/closures.js';
import type { ConstantSite } from './reference.js';

function readsStatic(at: Node, field: PropertyDeclaration, name: string): boolean {
  if (!isPropertyAccessExpression(at) || at.name.text !== name) return false;
  const on = at.expression;
  if (on.kind === SyntaxKind.ThisKeyword || on.kind === SyntaxKind.SuperKeyword) return true;
  const cls = classNamed(on);
  if (cls === undefined || !isClassDeclaration(cls)) return false;
  return nearestIn(staticBodies(cls), name)?.declared.includes(field) === true;
}

export function isReadIn(sourceFile: SourceFile, decl: ConstantSite): boolean {
  const { name } = decl;
  if (!isIdentifier(name) && !isPrivateIdentifier(name)) return true;
  const reads = (at: Node): boolean => {
    if (isPropertyDeclaration(decl)) return readsStatic(at, decl, name.text);
    if (isPropertyAccessExpression(at)) {
      return at.name.text === name.text && namespaceMemberOf(at) === decl;
    }
    return isIdentifier(at) && at.text === name.text && isUse(at) && declarationOf(at) === decl;
  };
  const walk = (at: Node): true | undefined => (reads(at) ? true : at.forEachChild(walk));
  return walk(sourceFile) === true;
}

function writtenNameOf(decl: ConstantSite, holder: Node, sourceFile: SourceFile): string {
  const parts = [decl.name.getText(sourceFile)];
  for (let at: Node | undefined = holder; at !== undefined; at = at.parent) {
    if ((isModuleDeclaration(at) || isClassDeclaration(at)) && at.name !== undefined) {
      parts.unshift(at.name.text);
    }
  }
  return parts.join('.');
}

export const sharedConstantSentence = (
  emitted: string,
  decl: ConstantSite,
  holder: Node,
  sourceFile: SourceFile,
): string =>
  `"${emitted}" is the emitted name of "${writtenNameOf(decl, holder, sourceFile)}" and of another ` +
  `declaration; rename one of them.`;
