// Implements: Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Identifier, Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import {
  isFunctionLike,
  isIdentifier,
  isParenthesizedExpression,
  isSatisfiesExpression,
  isTypeNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { unknownIdentifierSentence } from '../../unknown-sentences.js';
import { functionAround, isValueRead, variableRead } from '../closures.js';
import { refuseUnboundCapture } from '../function/argument-captures.js';
import { capturedLaterSentence } from './captured-later.js';
import { declaresFunction } from './declares-function.js';
import { namesAGeneric } from './generic-alias.js';
import { localFunctionOf, push } from './model.js';
import { functionsReached } from './reached-captures.js';

function placeOf(value: Node): Node {
  let at = value.parent;
  while (isParenthesizedExpression(at) || isSatisfiesExpression(at)) at = at.parent;
  return at;
}

const aliasHolding = (read: Node): boolean => {
  const place = placeOf(read);
  return isVariableDeclaration(place) && namesAGeneric(place);
};

const isRefusedAt = (
  read: Identifier,
  sourceFile: SourceFile,
  diagnostics: readonly TsCompilerDiagnostic[],
): boolean => {
  const start = read.getStart(sourceFile);
  return diagnostics.some((d) => d.start === start && d.category === 'error');
};

function earlyIn(around: Node, before: VariableDeclaration, visit: (at: Node) => void): void {
  const walk = (at: Node): void => {
    if (at.pos >= before.end || isTypeNode(at)) return;
    if (isFunctionLike(at)) visit(at);
    else if (isIdentifier(at) && isValueRead(at)) visit(at);
    else at.forEachChild(walk);
  };
  around.forEachChild(walk);
}

export function checkEarlyReads(
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const around = functionAround(decl);
  if (around === undefined || !isIdentifier(decl.name)) return;
  const name = decl.name.text;
  const isAlias = namesAGeneric(decl);
  if (!isAlias && localFunctionOf(decl)?.typeParameters === undefined) return;
  const reaches = (at: Node): boolean => isAlias && functionsReached(at).has(decl);
  earlyIn(around, decl, (at) => {
    if (!isIdentifier(at)) {
      const place = placeOf(at);
      const isDeclared = place === decl || declaresFunction(place) || declaresFunction(at);
      if (!isDeclared && reaches(at)) refuseUnboundCapture(name, at, sourceFile, diagnostics);
      return;
    }
    const read = variableRead(at);
    if (read === decl) {
      if (!isAlias && !aliasHolding(at)) return;
      if (isRefusedAt(at, sourceFile, diagnostics)) return;
      push(diagnostics, sourceFile, at, unknownIdentifierSentence(at, name), TS_CODES.UNKNOWN_NAME);
    } else if (read !== undefined && declaresFunction(read) && !aliasHolding(at) && reaches(read)) {
      push(
        diagnostics,
        sourceFile,
        at,
        capturedLaterSentence(at.text, name),
        TS_CODES.UNKNOWN_NAME,
      );
    }
  });
}
