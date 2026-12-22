import type { Decorator, Node } from 'typescript/ast';
import {
  isClassElement,
  isClassLikeDeclaration,
  isDecorator,
  isParameterDeclaration,
} from 'typescript/ast/is';
import { parseSource } from './parse-source.js';

function isClassPart(node: Node): boolean {
  return (
    isClassLikeDeclaration(node) || (isClassElement(node) && isClassLikeDeclaration(node.parent))
  );
}

function stockPrettierPrints(decorator: Decorator): boolean {
  const owner = decorator.parent;
  return isClassPart(owner) || (isParameterDeclaration(owner) && isClassPart(owner.parent));
}

export function takenDecorators(text: string): Decorator[] {
  const sourceFile = parseSource('file.shade.ts', text);
  const taken: Decorator[] = [];
  const visit = (node: Node): void => {
    if (isDecorator(node) && !stockPrettierPrints(node)) taken.push(node);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return taken;
}

export function blankOut(text: string, start: number, end: number): string {
  return text.slice(0, start) + text.slice(start, end).replace(/[^\r\n]/g, ' ') + text.slice(end);
}

export function blankDecorators(text: string, decorators: readonly Decorator[]): string {
  return decorators.reduce((blanked, d) => blankOut(blanked, d.getStart(), d.end), text);
}
