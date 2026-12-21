import type { Node } from 'typescript/ast';
import { getNameOfDeclaration } from 'typescript/ast/utils';

export interface DefinitionSite {
  readonly path: string;
  readonly start: number;
  readonly length: number;
  readonly declaration: Node;
}

export function siteOfDeclaration(declaration: Node): DefinitionSite {
  const sourceFile = declaration.getSourceFile();
  const name = getNameOfDeclaration(declaration as Parameters<typeof getNameOfDeclaration>[0]);
  const target = name ?? declaration;
  const start = target.getStart(sourceFile);
  return { path: sourceFile.fileName, start, length: target.getEnd() - start, declaration };
}
