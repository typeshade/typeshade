import type { Declaration, Node, SourceFile } from 'typescript/ast';
import { getTouchingPropertyName, SyntaxKind } from 'typescript/ast';
import { getNameOfDeclaration } from 'typescript/ast/utils';
import { isIdentifier, isNewExpression, isPrivateIdentifier } from 'typescript/ast/is';
import { isRemoteNode, SymbolFlags, type Symbol } from 'typescript/sync';
import {
  documentationOfDeclaration,
  documentationText,
  tagsOfDeclaration,
  tagsOfInfos,
} from '../hover/tags-of.js';
import type { HoverTag } from '../hover/name-model.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeTextSpan } from '../types.js';
import { contextualPropertiesOf } from './contextual-property.js';
import { symbolAtToken } from './token-symbol.js';
import { effectiveFlagsOf } from './symbol-flags.js';
import { displayLine } from './display-line.js';
import { nameText, typeText } from './display-text.js';
import { meaningOf } from './meaning.js';
import type { Subject } from './subject.js';

export interface QuickInfo {
  readonly display: string;
  readonly documentation: string;
  readonly tags: readonly HoverTag[];
  readonly span: TypeshadeTextSpan;
  readonly property: boolean;
  readonly owner: string | undefined;
  readonly located: Symbol | undefined;
  readonly symbol: Symbol | undefined;
  readonly declarations: readonly Declaration[];
}

const OWNED_WORDS: readonly string[] = ['(property)', '(getter)', '(setter)'];

const sameNode = (a: Node, b: Node): boolean =>
  a.pos === b.pos && a.end === b.end && a.kind === b.kind;

function subjectOf(
  view: ProgramView,
  node: Node,
  symbol: Symbol,
  declarations: readonly Declaration[],
): Subject {
  const named = declarations.find((d) => {
    const name = getNameOfDeclaration(d);
    return name !== undefined && sameNode(name, node);
  });
  const at = isRemoteNode(node) ? node : node.parent;
  return {
    node: at,
    symbol,
    flags: effectiveFlagsOf(view, symbol, at),
    meaning: meaningOf(node),
    declaration: named ?? declarations[0],
    named: named !== undefined,
    aliasName: undefined,
  };
}

function documentationOf(
  view: ProgramView,
  subject: Subject,
  signatureOwner: Node | undefined,
): string {
  const own = documentationOfDeclaration(signatureOwner);
  if (own !== '') return own;
  const { checker } = view;
  const direct = checker.getDocumentationCommentOfSymbol(subject.symbol);
  if (direct !== '' || !(subject.symbol.flags & SymbolFlags.Alias))
    return documentationText(direct);
  return documentationText(
    checker.getDocumentationCommentOfSymbol(checker.getAliasedSymbol(subject.symbol)),
  );
}

function tagsOf(
  view: ProgramView,
  subject: Subject,
  signatureOwner: Node | undefined,
): readonly HoverTag[] {
  const own = tagsOfDeclaration(signatureOwner);
  return own.length > 0 || (signatureOwner !== undefined && subject.symbol.declarations.length > 1)
    ? own
    : tagsOfInfos(view.checker.getJsDocTagsOfSymbol(subject.symbol));
}

function ownerOf(view: ProgramView, subject: Subject): string | undefined {
  const qualified = nameText(view, subject.symbol, subject.node);
  const suffix = `.${subject.symbol.name}`;
  return qualified.endsWith(suffix) ? qualified.slice(0, -suffix.length) : undefined;
}

function nodeForQuickInfo(node: Node): Node {
  const parent = node.parent;
  return parent !== undefined && isNewExpression(parent) && node.pos === parent.pos
    ? parent.expression
    : node;
}

function spanOf(node: Node, sourceFile: SourceFile): TypeshadeTextSpan {
  const start = node.getStart(sourceFile);
  return { start, length: node.getEnd() - start };
}

function typeOnlyInfo(view: ProgramView, node: Node, sourceFile: SourceFile): QuickInfo {
  const type = view.checker.getTypeAtLocation(node);
  const symbol = type.getSymbol();
  return {
    display:
      node.kind === SyntaxKind.ThisKeyword
        ? `this: ${typeText(view, type, node)}`
        : typeText(view, type, node),
    documentation:
      symbol === undefined
        ? ''
        : documentationText(view.checker.getDocumentationCommentOfSymbol(symbol)),
    tags: [],
    span: spanOf(node, sourceFile),
    property: false,
    owner: undefined,
    located: undefined,
    symbol: undefined,
    declarations: [],
  };
}

export function quickInfoAt(
  view: ProgramView,
  sourceFile: SourceFile,
  offset: number,
): QuickInfo | undefined {
  const node = nodeForQuickInfo(getTouchingPropertyName(sourceFile, offset));
  if (node.kind === SyntaxKind.SourceFile) return undefined;
  if (node.kind === SyntaxKind.ThisKeyword) return typeOnlyInfo(view, node, sourceFile);
  const contextual = contextualPropertiesOf(view, node);
  const located = contextual?.length === 1 ? undefined : symbolAtToken(view, node);
  const symbol = located ?? contextual?.[0];
  if (symbol === undefined || view.checker.isUnknownSymbol(symbol)) {
    return isIdentifier(node) || isPrivateIdentifier(node)
      ? typeOnlyInfo(view, node, sourceFile)
      : undefined;
  }
  const declarations = symbol.declarations.flatMap((h) => h.resolve(view.project) ?? []);
  const subject = subjectOf(view, node, symbol, declarations);
  const line = displayLine(view, subject);
  if (line === undefined) return typeOnlyInfo(view, node, sourceFile);
  const signatureOwner = line.signature?.declaration?.resolve(view.project);
  return {
    display: line.text,
    documentation: documentationOf(view, subject, signatureOwner),
    tags: line.word === '(parameter)' ? [] : tagsOf(view, subject, signatureOwner),
    span: spanOf(node, sourceFile),
    property: line.word === '(property)',
    owner: OWNED_WORDS.includes(line.word) ? ownerOf(view, subject) : undefined,
    located,
    symbol,
    declarations,
  };
}
