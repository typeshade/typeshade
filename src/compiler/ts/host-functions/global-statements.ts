import type { Identifier, SourceFile, Statement, VariableDeclaration } from 'typescript/ast';
import {
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { isHostGlobalDeclaration } from './global-declaration.js';

export interface GlobalSite {
  readonly node: VariableDeclaration & { readonly name: Identifier };
  readonly prefix: string;
}

export function hostGlobalSites(sourceFile: SourceFile): readonly GlobalSite[] {
  const out: GlobalSite[] = [];
  const walk = (statements: readonly Statement[], prefix: string): void => {
    for (const s of statements) {
      if (isModuleDeclaration(s) && s.body !== undefined && isModuleBlock(s.body)) {
        const name = isIdentifier(s.name) ? s.name.text : '';
        walk(s.body.statements, prefix === '' ? name : `${prefix}_${name}`);
      } else if (isVariableStatement(s)) {
        for (const node of s.declarationList.declarations)
          if (isHostGlobalDeclaration(node) && isIdentifier(node.name))
            out.push({ node: node as GlobalSite['node'], prefix });
      }
    }
  };
  walk(sourceFile.statements, '');
  return out;
}
