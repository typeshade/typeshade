import type { Node, Statement } from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';

function holdsAValue(statement: Statement): boolean {
  if (isInterfaceDeclaration(statement) || isTypeAliasDeclaration(statement)) return false;
  if (!isModuleDeclaration(statement)) return true;
  const { body } = statement;
  if (body === undefined) return false;
  if (isModuleBlock(body)) return body.statements.some(holdsAValue);
  return !isModuleDeclaration(body) || holdsAValue(body);
}

function mergesIntoAFunction(declared: Node, name: string): boolean {
  const home = declared.parent;
  return (
    (isSourceFile(home) || isModuleBlock(home)) &&
    home.statements.some((st) => isFunctionDeclaration(st) && st.name?.text === name)
  );
}

export function declaresNoFunction(declared: Node | undefined, name: string): boolean {
  if (declared === undefined) return false;
  if (isModuleDeclaration(declared))
    return holdsAValue(declared) && !mergesIntoAFunction(declared, name);
  return (
    isFunctionExpression(declared) || isClassDeclaration(declared) || isEnumDeclaration(declared)
  );
}
