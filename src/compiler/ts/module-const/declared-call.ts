import type {
  CallExpression,
  NewExpression,
  PropertyDeclaration,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import { isIdentifier, isNewExpression, isPropertyDeclaration } from 'typescript/ast/is';
import { sameFile, writtenText } from '../context.js';
import { declarationOf, importsName } from '../lower/closures.js';
import { callsHostDeclaration } from '../host-functions/declaration.js';
import { writtenModuleName } from '../module-names.js';

export const constantShown = (
  decl: VariableDeclaration | PropertyDeclaration,
  sourceFile: SourceFile,
): string =>
  `${isPropertyDeclaration(decl) ? 'Static field' : 'Module const'} ` +
  `"${writtenModuleName(decl, sourceFile)}"`;

export function declaredCallMessage(
  decl: VariableDeclaration | PropertyDeclaration,
  call: CallExpression | NewExpression,
  sourceFile: SourceFile,
): string {
  const root = call.expression;
  const declared = isIdentifier(root) ? declarationOf(root) : undefined;
  const imported =
    isIdentifier(root) &&
    (declared === undefined ? importsName(sourceFile, root.text) : !sameFile(declared, decl));
  const text = writtenText(call);
  if (callsHostDeclaration(call)) {
    return (
      `${constantShown(decl, sourceFile)} must be constant, and "${text}" calls a function the ` +
      `host supplies. No host function runs at compile time, so call it inside a function.`
    );
  }
  const what = `${isNewExpression(call) ? 'builds a class' : 'calls a function'} this file ${
    imported ? 'imports' : 'declares'
  }`;
  const kind = isPropertyDeclaration(decl)
    ? 'A static field no code writes is a module constant, folded'
    : 'A module constant is folded';
  return (
    `${constantShown(decl, sourceFile)} must be constant, and "${text}" ${what}. ${kind} ` +
    `before any function exists, so build the value inside the function that reads it.`
  );
}
