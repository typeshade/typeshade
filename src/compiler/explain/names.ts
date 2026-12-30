import type { ClassLikeDeclaration, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isModuleDeclaration,
  isParenthesizedExpression,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { parseSourceFile } from '../ts/program/source-file.js';
import type { FuncDecl, SourceSpan } from '../../core/ir/index.js';
import { branchAt, type WrittenBranch } from './branches.js';

export type NameOf = (f: FuncDecl) => string;

export interface SourceFacts {
  readonly nameOf: NameOf;
  readonly branchAt: (span: SourceSpan) => WrittenBranch | undefined;
}

function declarationAt(sourceFile: SourceFile, span: SourceSpan): Node | undefined {
  const end = span.start + span.length;
  const find = (n: Node): Node | undefined => {
    if (n.end < end || n.pos > span.start) return undefined;
    const inside = n.forEachChild(find);
    if (inside !== undefined) return inside;
    const own = n.getStart(sourceFile) <= span.start && n.end === end;
    return own && (isFunctionLike(n) || isClassLikeDeclaration(n) || isPropertyDeclaration(n))
      ? n
      : undefined;
  };
  return find(sourceFile);
}

function holderOf(n: Node): Node | undefined {
  let at = n.parent;
  while (at !== undefined && isParenthesizedExpression(at)) at = at.parent;
  return at;
}

function inNamespaces(n: Node, name: string): string {
  const parts = [name];
  for (let at = n.parent; at !== undefined; at = at.parent)
    if (isModuleDeclaration(at) && isIdentifier(at.name)) parts.unshift(at.name.text);
  return parts.join('.');
}

function writtenName(n: Node, sourceFile: SourceFile): string | undefined {
  const name = (n as { readonly name?: Node }).name;
  if (name !== undefined) return name.getText(sourceFile);
  const holder = holderOf(n);
  return holder !== undefined && (isVariableDeclaration(holder) || isPropertyDeclaration(holder))
    ? holder.name.getText(sourceFile)
    : undefined;
}

function className(c: ClassLikeDeclaration, sourceFile: SourceFile): string {
  const line = sourceFile.getLineAndCharacterOfPosition(c.getStart(sourceFile)).line + 1;
  const own = writtenName(c, sourceFile);
  return own === undefined ? `(class, line ${String(line)})` : inNamespaces(c, own);
}

function describe(n: Node, sourceFile: SourceFile): string {
  if (isClassLikeDeclaration(n)) return `new ${className(n, sourceFile)}`;
  const own = writtenName(n, sourceFile);
  const holder = holderOf(n);
  const member = holder !== undefined && isPropertyDeclaration(holder) ? holder.parent : n.parent;
  if (member !== undefined && isClassLikeDeclaration(member)) {
    const owner = className(member, sourceFile);
    if (isConstructorDeclaration(n)) return `new ${owner}`;
    if (own !== undefined) {
      const half = isGetAccessorDeclaration(n) ? 'get ' : isSetAccessorDeclaration(n) ? 'set ' : '';
      return `${half}${owner}.${own}`;
    }
  }
  if (own !== undefined) return inNamespaces(n, own);
  const line = sourceFile.getLineAndCharacterOfPosition(n.getStart(sourceFile)).line + 1;
  return `(${isArrowFunction(n) ? 'arrow function' : 'function'}, line ${String(line)})`;
}

export const declarations = { at: declarationAt, describe };

export const namesFrom = (readFile: (path: string) => string | undefined): NameOf =>
  factsFrom(readFile).nameOf;

export function factsFrom(readFile: (path: string) => string | undefined): SourceFacts {
  const parsed = new Map<string, SourceFile | undefined>();
  const sourceOf = (file: string): SourceFile | undefined => {
    if (!parsed.has(file)) {
      const text = readFile(file);
      parsed.set(file, text === undefined ? undefined : parseSourceFile(file, text));
    }
    return parsed.get(file);
  };
  const nameOf: NameOf = (f) => {
    const span = f.span!;
    const sourceFile = sourceOf(span.file);
    const at = sourceFile === undefined ? undefined : declarationAt(sourceFile, span);
    return at === undefined
      ? `(function, line ${String((f.nameSpan ?? span).line + 1)})`
      : describe(at, sourceFile!);
  };
  return {
    nameOf,
    branchAt: (span) => {
      const sourceFile = sourceOf(span.file);
      return sourceFile && branchAt(sourceFile, span);
    },
  };
}
