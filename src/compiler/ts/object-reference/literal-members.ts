import type {
  GetAccessorDeclaration,
  MethodDeclaration,
  Node,
  SetAccessorDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isSetAccessorDeclaration,
  isShorthandPropertyAssignment,
  isSpreadAssignment,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';

type Running = MethodDeclaration | GetAccessorDeclaration | SetAccessorDeclaration;

interface Members {
  readonly running: ReadonlyMap<string, readonly Running[]>;
  readonly fields: ReadonlySet<string>;
}

const MEMBERS = fileRunTable<Members>();

export const literalMembersNamed = (name: string, sourceFile: SourceFile): readonly Running[] =>
  membersIn(sourceFile).running.get(name) ?? [];

export const isFieldOfALiteral = (name: string, sourceFile: SourceFile): boolean =>
  membersIn(sourceFile).fields.has(name);

function membersIn(sourceFile: SourceFile): Members {
  const known = MEMBERS.get(sourceFile);
  if (known !== undefined) return known;
  const running = new Map<string, readonly Running[]>();
  const fields = new Set<string>();
  const visit = (n: Node): void => {
    for (const m of isObjectLiteralExpression(n) ? n.properties : []) {
      if (isSpreadAssignment(m) || !isIdentifier(m.name)) continue;
      const { text } = m.name;
      if (isPropertyAssignment(m) || isShorthandPropertyAssignment(m)) fields.add(text);
      if (isMethodDeclaration(m) || isGetAccessorDeclaration(m) || isSetAccessorDeclaration(m))
        running.set(text, [...(running.get(text) ?? []), m]);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  const members = { running, fields };
  MEMBERS.set(sourceFile, members);
  return members;
}
