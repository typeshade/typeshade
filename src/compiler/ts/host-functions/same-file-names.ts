import type { Identifier, SourceFile, Statement } from 'typescript/ast';
import { isFunctionDeclaration } from 'typescript/ast/is';
import { declaredNames, fixedNameOf } from '../link/statements.js';
import { hostSpelling } from '../../../core/host-spelling.js';
import { isHostDeclaration } from './declaration.js';
import { isHostGlobalDeclaration } from './global-declaration.js';

export interface Declaration {
  readonly name: Identifier;
  readonly statement: Statement;
  readonly fixed: boolean;
}

export function otherDeclarations(sourceFile: SourceFile): readonly Declaration[] {
  return sourceFile.statements.flatMap((statement) => {
    const fixed = fixedNameOf(statement) !== undefined;
    if (isFunctionDeclaration(statement) && (!fixed || isHostDeclaration(statement))) return [];
    return declaredNames(statement)
      .filter((name) => !isHostGlobalDeclaration(name.parent))
      .map((name) => ({ name, statement, fixed }));
  });
}

export const takesHostSpelling = (name: string, host: string): boolean =>
  name !== host && hostSpelling({ name: host }, 'wgsl') === name;
