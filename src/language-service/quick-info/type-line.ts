import { TypeFormatFlags } from 'typescript/sync';
import { isEnumMember, isFunctionLike, isTypeParameterDeclaration } from 'typescript/ast/is';
import type { Declaration, Node } from 'typescript/ast';
import type { ProgramView } from '../session/program-view.js';
import { nameText, signatureText, typeParametersText, typeText } from './display-text.js';
import type { Subject } from './subject.js';
import { writtenAliasLine } from './written-alias.js';

function shownName(view: ProgramView, subject: Subject): string {
  return subject.aliasName ?? nameText(view, subject.symbol, subject.node);
}

export function classLine(view: ProgramView, subject: Subject, word: string): string {
  const { symbol } = subject;
  return `${word} ${shownName(view, subject)}${typeParametersText(view, symbol, subject.node)}`;
}

export function typeAliasLine(view: ProgramView, subject: Subject, word: string): string {
  const { node, symbol, declaration } = subject;
  const written = writtenAliasLine(view, `${word} ${shownName(view, subject)}`, declaration);
  if (written !== undefined) return written;
  const declared = view.checker.getDeclaredTypeOfSymbol(symbol);
  const head = classLine(view, subject, word);
  return `${head} = ${typeText(view, declared, node, TypeFormatFlags.InTypeAlias | TypeFormatFlags.NoTruncation)}`;
}

export function enumMemberLine(view: ProgramView, subject: Subject, word: string): string {
  const { declaration } = subject;
  const head = `${word} ${shownName(view, subject)}`;
  const value =
    declaration !== undefined && isEnumMember(declaration)
      ? view.checker.getConstantValue(declaration)
      : undefined;
  return value === undefined ? head : `${head} = ${JSON.stringify(value)}`;
}

function ownerText(view: ProgramView, owner: Declaration, at: Node): string {
  const symbol = view.checker.getSymbolOfDeclaration(owner);
  const name = nameText(view, symbol, at);
  if (isFunctionLike(owner)) {
    const signature = view.checker.getSignatureFromDeclaration(owner);
    return signature === undefined ? name : `${name}${signatureText(view, signature, at)}`;
  }
  return `${name}${typeParametersText(view, symbol, at)}`;
}

export function typeParameterLine(view: ProgramView, subject: Subject, word: string): string {
  const { declaration, node } = subject;
  const head = `${word} ${shownName(view, subject)}`;
  if (declaration === undefined || !isTypeParameterDeclaration(declaration)) return head;
  const owner = declaration.parent as Declaration;
  return `${head} in ${ownerText(view, owner, node)}`;
}
