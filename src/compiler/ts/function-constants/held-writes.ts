import type { ClassDeclaration, Node, PropertyDeclaration, SourceFile } from 'typescript/ast';
import {
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { emittedMemberName, writtenMemberName } from '../class-names/member-names.js';
import { TS_CODES } from '../codes.js';
import { refuseModuleName, refusedDeclarationsOf, type LoweringScope } from '../context.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { declarationOf } from '../lower/closures.js';
import { constantNameOf } from '../joined-names/constants.js';
import { staticName } from '../class-names/static-fields.js';
import { isFunctionConstant } from './reference.js';

export function writesHeldConstant(
  target: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  let root = target;
  while (isPropertyAccessExpression(root) || isElementAccessExpression(root)) {
    root = root.expression;
  }
  if (!isIdentifier(root)) return false;
  const decl = declarationOf(root);
  if (decl === undefined || !isVariableDeclaration(decl) || !isFunctionConstant(decl)) {
    return false;
  }
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      target,
      `Cannot assign to "${root.text}" — it is a module const.`,
      TS_CODES.CONST_ASSIGN,
    ),
  );
  return true;
}

export const writtenHolderSentence = (field: string): string =>
  `Static field "${field}" holds a function and the program writes it, so it is a variable of ` +
  `the module, and a module variable that holds a function is not supported yet.`;

export function callsRefusedHolder(callee: Node, scope: LoweringScope): boolean {
  let at = callee;
  while (isElementAccessExpression(at) || isParenthesizedExpression(at)) at = at.expression;
  if (at !== callee && isIdentifier(at)) {
    return scope.resolve(at.text) === undefined && scope.declarationRefused(at.text);
  }
  if (!isPropertyAccessExpression(at) || !isIdentifier(at.expression)) return false;
  const owner = scope.declaredName(at.expression.text) ?? at.expression.text;
  return scope.declarationRefused(staticName(owner, at.name.text, callee.getSourceFile()));
}

export function refusedWrittenHolder(
  field: PropertyDeclaration,
  cls: ClassDeclaration,
  owner: string,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const name = writtenMemberName(field.name);
  if (name === undefined || !isFunctionConstant(field)) return false;
  const sourceFile = field.getSourceFile();
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      field,
      writtenHolderSentence(`${owner}.${name}`),
      TS_CODES.CLASS_MEMBER,
    ),
  );
  const emitted = constantNameOf(cls, emittedMemberName(name));
  refusedDeclarationsOf(scope.calleeTable()).add(emitted);
  refuseModuleName(sourceFile, emitted);
  return true;
}
